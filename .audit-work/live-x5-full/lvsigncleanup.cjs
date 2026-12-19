// CLEANUP + RETRACTION VERIFICATION: remove the verification pole, save,
// and confirm the Signs row returns to zero — no sticky-money artifact in
// the partition display. Restores the ZZ QA record to its prior state.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
const finish = (browser, o) => {
  fs.writeFileSync('.audit-work/live-x5-full/lvclean-out.json', JSON.stringify(o, null, 2));
  return browser.close();
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  page.on('dialog', (d) => d.accept().catch(() => {}));
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    const wpTab = page.getByRole('tab', { name: /Walls & Poles/ }).first();
    await wpTab.click();
    await page.waitForTimeout(1500);
    // the verification pole should be present — remove it
    const removeBtn = page.locator('button[aria-label*="Remove pole" i]').first();
    out.removeFound = (await removeBtn.count()) > 0;
    if (!out.removeFound) { out.note = 'no pole present — nothing to clean'; }
    else {
      await removeBtn.click();
      await page.waitForTimeout(1200);
      out.poleRemovedUi = (await page.locator('button[aria-label*="Remove pole" i]').count()) === 0;
      // save
      const saveBtn = page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::button[normalize-space(text())="Save"]').first();
      if ((await saveBtn.count()) && await saveBtn.isEnabled().catch(() => false)) {
        await saveBtn.click();
        for (let i = 0; i < 25; i++) {
          const t = await page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::span[1]').innerText().catch(() => '');
          if (/All changes saved/i.test(t)) break;
          await page.waitForTimeout(800);
        }
        await page.waitForTimeout(1500);
        out.saveAcknowledged = true;
      } else {
        out.saveSkipped = 'module save not enabled — dirty state may not have engaged';
      }
    }
    // verify the partition display retracts to zero
    const sumTab = page.getByRole('tab', { name: /Cost Summary/ }).first();
    await sumTab.click();
    await page.waitForTimeout(2000);
    const text = await page.locator('body').innerText();
    out.postCleanup = {
      signs: grabRow(text, 'Signs'),
      poles: grabRow(text, 'Poles'),
      total: grabRow(text, 'Total'),
    };
    await lib.shot(page, 'lvcl-summary');
    out.verdict = {
      signsRetractedToZero: out.postCleanup.signs === '$0.00',
      polesRetractedToZero: out.postCleanup.poles === '$0.00',
    };
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvcl-fatal').catch(() => {});
  }
  await finish(browser, out);
})();
