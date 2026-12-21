import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const map = JSON.parse(readFileSync('.audit-work/x56-project-map.json', 'utf8'));
const EST = '6b1915b53b1155b450cda9d0';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const parse = s => { const m = String(s).replace(/[$,]/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
const out = {};
const modules = Object.keys(map).filter(k => k !== 'permitting');
for (const mod of modules) {
  const { project_id } = map[mod];
  const rec = {};
  try {
    await page.goto(`${BASE}/EstimateDetail?id=${EST}&open=${project_id}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    // the editor opens only after the workspace finishes loading — wait for the explain surface properly
    await page.waitForSelector('text=Explain this number', { timeout: 35000 }).catch(() => {});
    await page.waitForTimeout(2000);
    const expl = page.getByText('Explain this number', { exact: true });
    rec.editorOpened = await page.locator('text=/Builder cost|Explain this number/').count() > 0;
    rec.explainVisible = await expl.count() > 0;
    if (rec.explainVisible) {
      await expl.first().scrollIntoViewIfNeeded().catch(() => {});
      await expl.first().click();
      await page.waitForTimeout(1200);
      rec.rows = await page.evaluate(() => {
        const panel = Array.from(document.querySelectorAll('details')).find(d => d.open && /Explain this number/.test(d.textContent));
        if (!panel) return [];
        return Array.from(panel.querySelectorAll('dl > div')).map(div => ({
          label: (div.querySelector('dt')?.textContent || '').trim().slice(0, 55),
          amount: (div.querySelector('dd')?.textContent || '').trim(),
        })).filter(r => r.label && r.amount);
      });
      const amounts = rec.rows.map(r => parse(r.amount));
      const total = parse(rec.rows[rec.rows.length - 1]?.amount);
      const partSum = amounts.slice(0, -1).filter(v => v != null).reduce((a, b) => a + b, 0);
      rec.rowCount = rec.rows.length;
      rec.total = total;
      rec.partSum = Math.round(partSum * 100) / 100;
      rec.reconciles = total != null && Math.abs(partSum - total) < 0.02;
      rec.totalLabel = rec.rows[rec.rows.length - 1]?.label;
      rec.hasAiButton = await page.getByRole('button', { name: 'Explain with AI' }).count() > 0;
    }
  } catch (e) { rec.error = String(e.message || e).slice(0, 100); }
  out[mod] = rec;
  console.log(mod.padEnd(16), JSON.stringify({ visible: rec.explainVisible, rows: rec.rowCount, total: rec.total, partSum: rec.partSum, reconciles: rec.reconciles, aiBtn: rec.hasAiButton, err: rec.error?.slice(0, 50) }));
}
writeFileSync('.audit-work/x56-deeplink-validation.json', JSON.stringify({ at: new Date().toISOString(), out, errors: errors.slice(0, 4) }, null, 1));
console.log('pageerrors:', errors.length);
await browser.close();
