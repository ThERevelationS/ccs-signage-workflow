import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 100)));
const badResponses = [];
page.on('response', r => { if (r.status() >= 500) badResponses.push(`${r.status()} ${r.url().slice(0, 90)}`); });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const surfaces = [
  ['SalesHome', '/', /My work|Estimates/i],
  ['Estimates', '/Estimates', /estimate/i],
  ['Parts', '/Parts', /part|inventory/i],
  ['MasterInventory', '/MasterInventory', /inventory/i],
  ['Customer360', '/Customers', /customer/i],
  ['TimeClock', '/TimeClock', /clock|time/i],
  ['JobCosting', '/JobCosting', /job|cost/i],
  ['ProductionSchedule', '/ProductionSchedule', /production|schedule/i],
];
const out = {};
for (const [name, path, marker] of surfaces) {
  const rec = {};
  try {
    await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 40000 });
    // condition-based wait: marker text or 12s cap
    const t0 = Date.now();
    let found = false;
    while (Date.now() - t0 < 12000) {
      found = await page.evaluate(() => document.body.innerText.length > 400);
      if (found) break;
      await page.waitForTimeout(800);
    }
    rec.rendered = found;
    rec.textLen = await page.evaluate(() => document.body.innerText.length);
    rec.hasContent = rec.textLen > 400;
  } catch (e) { rec.error = String(e).slice(0, 80); }
  out[name] = rec;
  console.log(`${name.padEnd(20)} rendered=${rec.rendered} textLen=${rec.textLen || 0} ${rec.error || ''}`);
}
console.log('page errors:', errors.length, '| 5xx:', badResponses.length);
for (const e of errors.slice(0, 4)) console.log('  err:', e);
for (const b of badResponses.slice(0, 4)) console.log('  5xx:', b);
writeFileSync('.audit-work/postpublish-sweep.json', JSON.stringify({ at: new Date().toISOString(), out, errors, badResponses }, null, 1));
await browser.close();
