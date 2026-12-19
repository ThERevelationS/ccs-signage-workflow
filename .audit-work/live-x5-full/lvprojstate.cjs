// Capture the live project state: what does the test estimate's foundation
// project carry? Intercepts staffDataRead responses in the browser.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = { projects: [], inventories: {} };
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  // intercept read responses carrying FoundationProject or inventory entities
  page.on('response', async (res) => {
    if (!res.url().includes('/functions/staffDataRead')) return;
    try {
      const body = await res.json().catch(() => null);
      if (!body) return;
      const rows = body.rows || body.data || body;
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (r && r.items && r.id && !out.projects.find(p => p.id === r.id)) {
            out.projects.push({
              id: r.id, items: (r.items || []).length,
              poles: (r.poles || []).length, walls: (r.walls || []).length,
              signs: (r.poles || []).reduce((n, p) => n + ((p.signs || []).length), 0),
              keys: Object.keys(r).filter(k => /^total_/.test(k)),
            });
          }
        }
      }
    } catch {}
  });
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    // navigate to Walls & Poles to force any lazy reads
    const wpTab = page.getByRole('tab', { name: /Walls & Poles|Walls/ }).first();
    if (await wpTab.count()) { await wpTab.click(); await page.waitForTimeout(2500); }
    const bodyText = await page.locator('body').innerText();
    out.polesTabExcerpt = bodyText.slice(bodyText.indexOf('Poles'), bodyText.indexOf('Poles') + 500).replace(/\s+/g, ' ');
    out.addPoleVisible = /Pole/.test(bodyText);
    await lib.shot(page, 'lvp-wallspoles');
  } catch (e) { out.fatal = e.message.slice(0, 250); }
  fs.writeFileSync('.audit-work/live-x5-full/lvproj-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
