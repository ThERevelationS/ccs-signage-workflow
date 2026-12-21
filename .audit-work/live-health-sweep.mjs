import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);

const surfaces = [
  { name: 'SalesHome', url: '/SalesHome', wait: 7000, markers: [] },
  { name: 'EstimateDetail-EST00010', url: '/EstimateDetail?id=6b000e908208c67161e040af', wait: 9000, markers: [] },
  { name: 'Invoices', url: '/Invoices', wait: 7000, markers: [] },
  { name: 'MasterInventory', url: '/MasterInventory', wait: 7000, markers: [] },
  { name: 'EstimatorProducts', url: '/EstimatorProducts', wait: 7000, markers: [] },
  { name: 'EstimatorParts', url: '/EstimatorParts', wait: 7000, markers: [] },
];
const report = [];
for (const s of surfaces) {
  const errors = [];
  const failed = [];
  const onErr = e => errors.push(String(e.message || e).slice(0, 160));
  const onResp = r => { if (r.status() >= 500) failed.push(`${r.status()} ${r.url().split('/functions/')[1]?.slice(0,50) || r.url().slice(-60)}`); };
  page.on('pageerror', onErr);
  page.on('response', onResp);
  try {
    await page.goto(BASE + s.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(s.wait);
    const state = await page.evaluate(() => ({
      title: document.title.slice(0, 60),
      h1: Array.from(document.querySelectorAll('h1,h2')).slice(0,3).map(h => h.textContent.trim().slice(0,55)),
      bodyLen: document.body.innerHTML.length,
      alerts: Array.from(document.querySelectorAll('[role="alert"]')).slice(0,3).map(e => e.textContent.trim().slice(0,110)),
      spinners: document.querySelectorAll('.animate-spin').length,
    }));
    report.push({ surface: s.name, ok: errors.length === 0, ...state, errors: errors.slice(0,4), serverFails: [...new Set(failed)].slice(0,5) });
  } catch (e) {
    report.push({ surface: s.name, ok: false, navError: String(e.message || e).slice(0,140) });
  }
  page.removeListener('pageerror', onErr);
  page.removeListener('response', onResp);
}
console.log(JSON.stringify(report, null, 1));
writeFileSync('.audit-work/live-health-sweep.json', JSON.stringify({ at: new Date().toISOString(), report }, null, 1));
await browser.close();
