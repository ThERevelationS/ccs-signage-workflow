// Definitive record-state probe v2: intercept staffDataRead responses as the
// editor loads — correct shapes this time (items for single reads, entities
// for batch reads). Settles whether the sign-money save persisted.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = { found: [], rawShapes: [] };
const extract = (body) => {
  const rows = [];
  if (body?.item && typeof body.item === 'object') rows.push(body.item);
  if (body?.data?.item && typeof body.data.item === 'object') rows.push(body.data.item);
  if (Array.isArray(body?.items)) rows.push(...body.items);
  if (body?.entities && typeof body.entities === 'object') {
    for (const v of Object.values(body.entities)) {
      if (Array.isArray(v)) rows.push(...v);
      else if (Array.isArray(v?.items)) rows.push(...v.items);
    }
  }
  if (body?.data && Array.isArray(body.data.items)) rows.push(...body.data.items);
  if (body?.data?.entities && typeof body.data.entities === 'object') {
    for (const v of Object.values(body.data.entities)) {
      if (Array.isArray(v)) rows.push(...v);
      else if (Array.isArray(v?.items)) rows.push(...v.items);
    }
  }
  return rows;
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  page.on('response', async (res) => {
    if (!res.url().includes('staffDataRead')) return;
    try {
      const body = await res.json().catch(() => null);
      if (!body) return;
      if (out.rawShapes.length < 3) out.rawShapes.push(Object.keys(body.data || body).slice(0, 8));
      for (const r of extract(body)) {
        if (r && Array.isArray(r.items) && r.id && typeof r.id === 'string' && !out.found.find(p => p.id === r.id)) {
          out.found.push({
            id: r.id,
            items: r.items.length,
            poles: Array.isArray(r.poles) ? r.poles.length : 'absent',
            poleDetail: Array.isArray(r.poles) ? r.poles.map(p => ({
              pole_id: p.pole_id, signs: (p.signs || []).length,
              signCosts: (p.signs || []).map(s => s.unit_cost),
            })) : null,
            total_sign_cost: r.total_sign_cost,
            grand_total: r.grand_total,
            updated_date: r.updated_date,
          });
        }
      }
    } catch {}
  });
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(14000);
    // force the walls/poles tab open so any lazy reads fire
    const wpTab = page.getByRole('tab', { name: /Walls & Poles/ }).first();
    if (await wpTab.count()) { await wpTab.click(); await page.waitForTimeout(3000); }
    // does the UI render a pole? (independent check)
    out.removePoleButtons = await page.locator('button[aria-label*="Remove pole" i]').count();
    out.signInputs = await page.locator('input[aria-label*="unit cost" i]').count();
  } catch (e) { out.fatal = e.message.slice(0, 250); }
  fs.writeFileSync('.audit-work/live-x5-full/lvrecprobe2-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
