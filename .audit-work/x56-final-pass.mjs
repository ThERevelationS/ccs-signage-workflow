import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const map = JSON.parse(readFileSync('.audit-work/x56-project-map.json', 'utf8'));
const EST = '6b1915b53b1155b450cda9d0';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const WANT = ['foundation', 'cnc', 'metal', 'maintenance', 'vinyl', 'channel_letters', 'custom_items'];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => console.log('PAGEERR', String(e.message).slice(0, 70)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const parse = s => { const m = String(s).replace(/[$,]/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
const out = {};
async function attempt(mod, project_id, tryNo) {
  await page.goto(`${BASE}/EstimateDetail?id=${EST}&open=${project_id}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('text=Explain this number', { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const expl = page.getByText('Explain this number', { exact: true });
  if (!(await expl.count())) return { visible: false, tryNo };
  await expl.first().scrollIntoViewIfNeeded().catch(() => {});
  await expl.first().click();
  await page.waitForTimeout(1300);
  const rows = await page.evaluate(() => {
    const panel = Array.from(document.querySelectorAll('details')).find(d => d.open && /Explain this number/.test(d.textContent));
    if (!panel) return [];
    return Array.from(panel.querySelectorAll('dl > div')).map(div => ({
      label: (div.querySelector('dt')?.textContent || '').trim().slice(0, 55),
      amount: (div.querySelector('dd')?.textContent || '').trim(),
    })).filter(r => r.label && r.amount);
  });
  const amounts = rows.map(r => parse(r.amount));
  const total = parse(rows[rows.length - 1]?.amount);
  const partSum = amounts.slice(0, -1).filter(v => v != null).reduce((a, b) => a + b, 0);
  return {
    visible: true, tryNo, rowCount: rows.length, total,
    partSum: Math.round(partSum * 100) / 100,
    reconciles: total != null && Math.abs(partSum - total) < 0.02,
    totalLabel: rows[rows.length - 1]?.label,
    hasAiButton: await page.getByRole('button', { name: 'Explain with AI' }).count() > 0,
    rows: rows.slice(0, 12),
  };
}
for (const mod of WANT) {
  const { project_id } = map[mod];
  let rec = null;
  for (let t = 1; t <= 2 && !(rec && rec.visible); t++) {
    try { rec = await attempt(mod, project_id, t); } catch (e) { rec = { visible: false, error: String(e.message).slice(0, 80), tryNo: t }; }
  }
  out[mod] = rec;
  console.log(mod.padEnd(16), JSON.stringify({ visible: rec.visible, rows: rec.rowCount, total: rec.total, partSum: rec.partSum, reconciles: rec.reconciles, tries: rec.tryNo }));
}
writeFileSync('.audit-work/x56-final-validation.json', JSON.stringify({ at: new Date().toISOString(), out }, null, 1));
await browser.close();
