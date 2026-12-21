import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 90)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0&step=products', { waitUntil: 'domcontentloaded', timeout: 45000 });
try { await page.waitForSelector('text=/ZZ X4-05|stale browser/', { timeout: 40000 }); } catch {}
await page.waitForTimeout(3000);
const h1 = await page.evaluate(() => (document.querySelector('h1,h2')?.textContent || '').slice(0, 60));
console.log('workspace h1:', h1);
const out = { h1, builders: [] };

// enumerate Edit Product buttons
const editButtons = page.getByRole('button', { name: /Edit Product/ });
const count = await editButtons.count();
console.log('edit-product buttons:', count);
for (let i = 0; i < count && i < 12; i++) {
  const rec = { index: i };
  try {
    const btn = editButtons.nth(i);
    // capture product identity from the row context
    rec.rowText = (await btn.evaluate(el => el.closest('[class*="row"],li,tr,div')?.textContent?.slice(0, 90) || '')).replace(/\s+/g, ' ');
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(4500);
    // look for Explain this number inside the open editor
    const expl = page.getByText('Explain this number', { exact: true });
    rec.explainVisible = await expl.count() > 0;
    if (rec.explainVisible) {
      await expl.first().click();
      await page.waitForTimeout(1200);
      // capture the breakdown rows — dt/dd pairs
      rec.rows = await page.evaluate(() => {
        const dls = Array.from(document.querySelectorAll('dl'));
        const best = dls.map(dl => {
          const pairs = Array.from(dl.querySelectorAll('div')).map(d => {
            const dt = d.querySelector('dt')?.textContent?.trim();
            const dd = d.querySelector('dd')?.textContent?.trim();
            return dt && dd ? { label: dt.slice(0, 50), amount: dd } : null;
          }).filter(Boolean);
          return pairs.length >= 2 ? pairs : null;
        }).filter(Boolean).sort((a, b) => b.length - a.length)[0];
        return best || [];
      });
      // parse amounts and check reconciliation
      const parse = s => { const m = String(s).replace(/[$,]/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
      const amounts = rec.rows.map(r => parse(r.amount));
      const totalRow = rec.rows[rec.rows.length - 1];
      const total = parse(totalRow?.amount);
      const partSum = amounts.slice(0, -1).filter(v => v != null).reduce((a, b) => a + b, 0);
      rec.reconciles = total != null && Math.abs(partSum - total) < 0.02;
      rec.totalLabel = totalRow?.label;
      rec.rowCount = rec.rows.length;
      rec.total = total;
      rec.partSum = Math.round(partSum * 100) / 100;
    }
    // close the editor — look for a close/back/cancel affordance
    const closer = page.getByRole('button', { name: /^Back|Close|Cancel|Done|×/ }).first();
    if (await closer.count()) { await closer.click().catch(() => {}); await page.waitForTimeout(1500); }
    else { await page.keyboard.press('Escape'); await page.waitForTimeout(1200); }
  } catch (e) {
    rec.error = String(e.message || e).slice(0, 110);
  }
  out.builders.push(rec);
  console.log('BUILDER', i, JSON.stringify({ row: (rec.rowText || '').slice(0, 42), visible: rec.explainVisible, rows: rec.rowCount, reconciles: rec.reconciles, err: rec.error?.slice(0, 60) }));
}
out.errors = errors.slice(0, 4);
writeFileSync('.audit-work/x56-validation.json', JSON.stringify(out, null, 1));
console.log('ERRORS', JSON.stringify(errors.slice(0, 2)));
await browser.close();
