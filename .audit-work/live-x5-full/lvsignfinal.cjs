// FINAL LIVE WRITE VERIFICATION: sign money end-to-end with the CORRECT save.
// The module save control is the small toolbar "Save" beside the Auto-save
// toggle (disabled unless dirty) — NOT the estimate-level Save the first pass
// wrongly clicked. Authors pole+sign, saves through the module path, verifies
// the Cost Summary partition, then reopens fresh to prove persistence.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const SIGN_COST = 250;
const out = { signCost: SIGN_COST };
const finish = (browser, o) => {
  fs.writeFileSync('.audit-work/live-x5-full/lvsignfinal-out.json', JSON.stringify(o, null, 2));
  return browser.close();
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
const openEditor = async (page) => {
  await page.getByPlaceholder('Search products...').fill('Concrete');
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Edit Product' }).first().click();
  await page.waitForTimeout(12000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
};
const moduleSave = async (page) => {
  // the toolbar save: the button sibling of the Auto-save label — enabled only when dirty
  const btn = page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::button[normalize-space(text())="Save"]').first();
  return btn;
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    await openEditor(page);
    // Walls & Poles tab
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    // add pole + sign (proven selectors)
    await page.locator('button:has-text("Pole"):not([role="tab"])').first().click();
    await page.waitForTimeout(1500);
    const addSign = page.locator('button:has-text("+ Sign")').first();
    if (!(await addSign.count())) { out.fail = 'no +sign after pole add'; return finish(browser, out); }
    await addSign.click();
    await page.waitForTimeout(1200);
    const costInput = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    if (!(await costInput.count())) { out.fail = 'no cost input'; return finish(browser, out); }
    await costInput.fill(String(SIGN_COST));
    await costInput.blur();
    await page.waitForTimeout(1000);
    // the module save button must now be enabled (dirty)
    const saveBtn = await moduleSave(page);
    out.moduleSaveFound = (await saveBtn.count()) > 0;
    out.moduleSaveEnabled = out.moduleSaveFound ? await saveBtn.isEnabled().catch(() => null) : null;
    if (!out.moduleSaveFound || !out.moduleSaveEnabled) {
      out.fail = 'module save not enabled';
      await lib.shot(page, 'lvf-nosave');
      return finish(browser, out);
    }
    await saveBtn.click();
    // wait for the dirty flag to clear — "All changes saved" status text
    let savedOk = false;
    for (let i = 0; i < 25; i++) {
      const t = await page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::span[1]').innerText().catch(() => '');
      if (/All changes saved/i.test(t)) { savedOk = true; break; }
      await page.waitForTimeout(800);
    }
    out.savedIndicator = savedOk;
    await page.waitForTimeout(1500);
    // Cost Summary in-session
    await page.getByRole('tab', { name: /Cost Summary/ }).first().click();
    await page.waitForTimeout(2000);
    const inSession = await page.locator('body').innerText();
    out.inSession = {
      signs: grabRow(inSession, 'Signs'),
      poles: grabRow(inSession, 'Poles'),
      total: grabRow(inSession, 'Total'),
    };
    await lib.shot(page, 'lvf-insession-summary');
    // back out to the estimate and REOPEN FRESH — persistence proof
    await page.getByRole('button', { name: /Done — back to estimate|Done - back to estimate/ }).first().click().catch(() => {});
    await page.waitForTimeout(4000);
    // if the done button didn't match, try the editor back control
    if ((await page.getByRole('button', { name: 'Edit Product' }).count()) === 0) {
      const back = page.locator('button:has-text("Back")').first();
      if (await back.count()) { await back.click(); await page.waitForTimeout(4000); }
    }
    await openEditor(page);
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    out.reopenPoleRows = await page.locator('button[aria-label*="Remove pole" i]').count();
    out.reopenSignInputs = await page.locator('input[aria-label*="unit cost" i]').count();
    await page.getByRole('tab', { name: /Cost Summary/ }).first().click();
    await page.waitForTimeout(2000);
    const reopened = await page.locator('body').innerText();
    out.reopened = {
      signs: grabRow(reopened, 'Signs'),
      poles: grabRow(reopened, 'Poles'),
      total: grabRow(reopened, 'Total'),
    };
    await lib.shot(page, 'lvf-reopened-summary');
    const expect = '$' + SIGN_COST.toFixed(2);
    out.expect = expect;
    out.verdict = {
      saveAcknowledged: savedOk,
      inSessionSignsExact: out.inSession.signs === expect,
      persistedPoleVisible: out.reopenPoleRows > 0,
      reopenedSignsExact: out.reopened.signs === expect,
      fullRoundTrip: savedOk && out.reopenPoleRows > 0 && out.reopened.signs === expect,
    };
    out.errors = errors.slice(0, 5);
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvf-fatal').catch(() => {});
  }
  await finish(browser, out);
})();
