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
  { name: 'TimeClock', url: '/TimeClock', wait: 6500 },
  { name: 'JobCosting', url: '/JobCosting', wait: 7000 },
  { name: 'Customer360', url: '/Customer360', wait: 7000 },
  { name: 'ProductionSchedule', url: '/ProductionSchedule', wait: 7000 },
  { name: 'SalesPipeline', url: '/SalesPipeline', wait: 7000 },
  { name: 'SIPs', url: '/SIPs', wait: 8000 },
  { name: 'MasterInventory', url: '/MasterInventory', wait: 9000 },
];
const report = [];
for (const s of surfaces) {
  const errors = [];
  const failed = [];
  const onErr = e => errors.push(String(e.message || e).slice(0, 150));
  const onResp = r => { if (r.status() >= 500) failed.push(`${r.status()} ${(r.url().split('/functions/')[1] || r.url()).slice(0, 45)}`); };
  page.on('pageerror', onErr);
  page.on('response', onResp);
  try {
    await page.goto(BASE + s.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(s.wait);
    const state = await page.evaluate(() => ({
      title: document.title.slice(0, 55),
      h1: Array.from(document.querySelectorAll('h1,h2')).slice(0,2).map(h => h.textContent.trim().slice(0,50)),
      bodyLen: document.body.innerHTML.length,
      alerts: Array.from(document.querySelectorAll('[role="alert"]')).slice(0,2).map(e => e.textContent.trim().slice(0,100)),
      spinners: document.querySelectorAll('.animate-spin').length,
    }));
    report.push({ surface: s.name, ok: errors.length === 0 && !state.spinners, ...state, errors: errors.slice(0,3), serverFails: [...new Set(failed)].slice(0,4) });
  } catch (e) {
    report.push({ surface: s.name, ok: false, navError: String(e.message || e).slice(0,130) });
  }
  page.removeListener('pageerror', onErr);
  page.removeListener('response', onResp);
}
console.log(JSON.stringify(report, null, 1));
writeFileSync('.audit-work/live-health-sweep2.json', JSON.stringify({ at: new Date().toISOString(), report }, null, 1));
await browser.close();
