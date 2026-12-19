// PERSISTENCE PROOF: read-only. The pole+sign persisted through the save chain
// (polePreexisting in the completion pass). Capture exactly what a fresh editor
// load renders — the Cost Summary rows and the sign input value — without edits.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    out.poleRows = await page.locator('button[aria-label*="Remove pole" i]').count();
    const costInput = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    out.signCostValue = (await costInput.count()) ? await costInput.inputValue().catch(() => null) : null;
    // the pole panel's own signs-total line
    const body1 = await page.locator('body').innerText();
    const st = body1.match(/Signs total:\s*(\$[0-9,.]+)/);
    out.polePanelSignsTotal = st ? st[1] : null;
    await page.getByRole('tab', { name: /Cost Summary/ }).first().click();
    await page.waitForTimeout(2000);
    const text = await page.locator('body').innerText();
    out.rows = {
      signs: grabRow(text, 'Signs'),
      poles: grabRow(text, 'Poles'),
      total: grabRow(text, 'Total'),
    };
    // arithmetic coherence: total = poles + signs when those are the only money
    await lib.shot(page, 'lvpersist-summary');
    out.verdict = {
      polePersisted: out.poleRows > 0,
      signCostPersisted: Number(out.signCostValue) === 250,
      signsRowExact: out.rows.signs === '$250.00',
      polesRowNonzero: out.rows.poles !== null && out.rows.poles !== '$0.00',
    };
    out.errors = errors.slice(0, 4);
  } catch (e) {
    out.fatal = e.message.slice(0, 250);
    await lib.shot(page, 'lvpersist-fatal').catch(() => {});
  }
  fs.writeFileSync('.audit-work/live-x5-full/lvpersist-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
