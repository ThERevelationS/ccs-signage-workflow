// LIVE WRITE VERIFICATION: sign money end-to-end in production.
// Authors a pole + sign with a distinctive cost through the real editor UI,
// saves, and verifies the Cost Summary "Signs" partition row carries exactly
// that money — the O-022h chain proven in the production runtime.
// ZZ QA record only; autosave is OFF so edits are explicit-save.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const SIGN_COST = 250;
const out = { signCost: SIGN_COST };
const finish = (browser, o) => {
  fs.writeFileSync('.audit-work/live-x5-full/lvsign-out.json', JSON.stringify(o, null, 2));
  return browser.close();
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
(async () => {
  const { browser, page, log } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    // dismiss the recurring field-conflict toast
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    // Walls & Poles tab
    const wpTab = page.getByRole('tab', { name: /Walls & Poles/ }).first();
    await wpTab.click();
    await page.waitForTimeout(1500);
    // add a pole — defaults: first catalog option, 120in height, 42in embedment
    // shadcn tab triggers are <button> elements too — exclude them by role
    const headerAdd = page.locator('button:has-text("Pole"):not([role="tab"])').first();
    out.addPoleFound = (await headerAdd.count()) > 0;
    if (!out.addPoleFound) { out.fail = 'no add-pole button'; return finish(browser, out); }
    await headerAdd.click();
    await page.waitForTimeout(1500);
    await lib.shot(page, 'lvsm-pole-added');
    out.poleRowVisible = (await page.locator('text=/Pole material|pole material/').count()) > 0;
    // the + Sign button on the pole row
    const addSign = page.locator('button:has-text("+ Sign")').first();
    out.addSignFound = (await addSign.count()) > 0;
    if (!out.addSignFound) { out.fail = 'no +sign button'; return finish(browser, out); }
    await addSign.click();
    await page.waitForTimeout(1200);
    // fill the sign unit cost — the money input
    const costInput = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    out.costInputFound = (await costInput.count()) > 0;
    if (!out.costInputFound) { out.fail = 'no cost input'; return finish(browser, out); }
    await costInput.fill(String(SIGN_COST));
    await page.waitForTimeout(800);
    await lib.shot(page, 'lvsm-sign-filled');
    // capture pre-save Cost Summary — live calc should already carry the money
    const sumTab = page.getByRole('tab', { name: /Cost Summary/ }).first();
    await sumTab.click();
    await page.waitForTimeout(2000);
    const preSaveText = await page.locator('body').innerText();
    out.preSave = {
      signs: grabRow(preSaveText, 'Signs'),
      poles: grabRow(preSaveText, 'Poles'),
      total: grabRow(preSaveText, 'Total'),
    };
    await lib.shot(page, 'lvsm-presave-summary');
    // explicit save round-trip
    const saveBtn = page.getByRole('button', { name: /^Save$/ }).first();
    out.saveFound = (await saveBtn.count()) > 0;
    if (out.saveFound) {
      await saveBtn.click();
      for (let i = 0; i < 20; i++) {
        const saving = await page.getByText(/Saving/i).count();
        if (!saving) break;
        await page.waitForTimeout(700);
      }
      await page.waitForTimeout(1500);
    }
    // post-save Cost Summary
    const postText = await page.locator('body').innerText();
    out.postSave = {
      signs: grabRow(postText, 'Signs'),
      poles: grabRow(postText, 'Poles'),
      total: grabRow(postText, 'Total'),
    };
    await lib.shot(page, 'lvsm-postsave-summary');
    fs.writeFileSync('.audit-work/live-x5-full/lvsm-body.txt', postText);
    const expect = '$' + SIGN_COST.toFixed(2);
    out.expect = expect;
    out.verdict = {
      preSaveSignsExact: out.preSave.signs === expect,
      postSaveSignsExact: out.postSave.signs === expect,
      signsNonzero: out.postSave.signs !== null && out.postSave.signs !== '$0.00',
    };
    out.errors = errors.slice(0, 5);
    out.stats = page.stats();
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvsm-fatal').catch(() => {});
  }
  await finish(browser, out);
})();
