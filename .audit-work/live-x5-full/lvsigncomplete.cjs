// COMPLETION PASS: the production recovery-aware save flow, end to end.
// The editor holds a stale unacknowledged builder-sync attempt (debris from a
// prior test session) — normal saves are guarded until it is reviewed. This
// pass follows the designed operator flow: Review-and-retry to settle the
// stale sync, then author pole+sign, save, and verify persistence on reopen.
// That exercises the production recovery machinery AND the partition display
// in one continuous verification.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const SIGN_COST = 250;
const out = { signCost: SIGN_COST };
const finish = (browser, o) => {
  fs.writeFileSync('.audit-work/live-x5-full/lvcomplete-out.json', JSON.stringify(o, null, 2));
  return browser.close();
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
const saveBtnLoc = (page) => page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::button[normalize-space(text())="Save"]').first();
const openEditor = async (page) => {
  await page.getByPlaceholder('Search products...').fill('Concrete');
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Edit Product' }).first().click();
  await page.waitForTimeout(12000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    await openEditor(page);
    // ── step 1: settle the stale unacknowledged sync through the retry path ──
    const retryBtn = page.locator('button:has-text("Review and retry Save")').first();
    out.retryBannerPresent = (await retryBtn.count()) > 0;
    if (out.retryBannerPresent) {
      await retryBtn.click();
      // wait for the banner to clear — the retry either completes or surfaces a conflict
      for (let i = 0; i < 25; i++) {
        if (!(await page.locator('button:has-text("Review and retry Save")').count())) break;
        await page.waitForTimeout(900);
      }
      out.retryBannerCleared = (await page.locator('button:has-text("Review and retry Save")').count()) === 0;
      // a conflict dialog may appear — handle it by keeping the saved project
      const keepSaved = page.locator('button:has-text("Keep the saved project")').first();
      if (await keepSaved.count()) {
        out.conflictDialogSeen = true;
        await keepSaved.click();
        await page.waitForTimeout(2000);
      }
      await lib.shot(page, 'lvc-after-retry');
    }
    // ── step 2: author pole + sign ──
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    // if a pole already exists from a prior pass, reuse it; else add one
    let removeCount = await page.locator('button[aria-label*="Remove pole" i]').count();
    out.polePreexisting = removeCount > 0;
    if (!removeCount) {
      await page.locator('button:has-text("Pole"):not([role="tab"])').first().click();
      await page.waitForTimeout(1500);
    }
    const signInputs = await page.locator('input[aria-label*="sign 1 unit cost" i]').count();
    if (!signInputs) {
      const addSign = page.locator('button:has-text("+ Sign")').first();
      if (!(await addSign.count())) { out.fail = 'no +sign'; return finish(browser, out); }
      await addSign.click();
      await page.waitForTimeout(1200);
    }
    const costInput = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    if (!(await costInput.count())) { out.fail = 'no cost input'; return finish(browser, out); }
    await costInput.fill(String(SIGN_COST));
    await costInput.blur();
    await page.waitForTimeout(1000);
    // ── step 3: module save ──
    const saveBtn = saveBtnLoc(page);
    out.saveEnabled = await saveBtn.isEnabled().catch(() => null);
    if (!out.saveEnabled) { out.fail = 'save not enabled after edits'; await lib.shot(page, 'lvc-nosave'); return finish(browser, out); }
    await saveBtn.click();
    let savedOk = false;
    for (let i = 0; i < 30; i++) {
      const t = await page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::span[1]').innerText().catch(() => '');
      if (/All changes saved/i.test(t)) { savedOk = true; break; }
      await page.waitForTimeout(800);
    }
    out.savedIndicator = savedOk;
    out.retryBannerAfterSave = (await page.locator('button:has-text("Review and retry Save")').count()) > 0;
    await lib.shot(page, 'lvc-after-save');
    // ── step 4: reload the page wholesale and reopen — true persistence proof ──
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(10000);
    await openEditor(page);
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    out.reopenPoleRows = await page.locator('button[aria-label*="Remove pole" i]').count();
    const reopenedCost = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    out.reopenSignCost = (await reopenedCost.count()) ? await reopenedCost.inputValue().catch(() => null) : null;
    await page.getByRole('tab', { name: /Cost Summary/ }).first().click();
    await page.waitForTimeout(2000);
    const reopened = await page.locator('body').innerText();
    out.reopened = {
      signs: grabRow(reopened, 'Signs'),
      poles: grabRow(reopened, 'Poles'),
      total: grabRow(reopened, 'Total'),
    };
    await lib.shot(page, 'lvc-reopened-summary');
    const expect = '$' + SIGN_COST.toFixed(2);
    out.expect = expect;
    out.verdict = {
      staleRecoverySettled: !out.retryBannerPresent || out.retryBannerCleared,
      saveAcknowledged: savedOk,
      persistedPoleVisible: out.reopenPoleRows > 0,
      persistedSignCostIntact: Number(out.reopenSignCost) === SIGN_COST,
      reopenedSignsExact: out.reopened.signs === expect,
      fullRoundTrip: savedOk && out.reopenPoleRows > 0 && out.reopened.signs === expect,
    };
    out.errors = errors.slice(0, 5);
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvc-fatal').catch(() => {});
  }
  await finish(browser, out);
})();
