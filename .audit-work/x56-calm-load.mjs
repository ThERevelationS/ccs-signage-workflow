import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const bad = [];
page.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) bad.push(`${r.status()} ${(r.url().split('/functions/')[1] || r.url()).slice(0, 42)}`); });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 45000 });
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(5000);
  const state = await page.evaluate(() => ({
    h2: (document.querySelector('h2')?.textContent || '').slice(0, 50),
    skeletons: document.querySelectorAll('[class*="skeleton" i], .animate-pulse').length,
  }));
  console.log(`t+${(i + 1) * 5}s`, JSON.stringify(state), 'bad:', bad.length);
  if (state.h2 && !state.skeletons) break;
}
console.log('bad responses:', JSON.stringify([...new Set(bad)].slice(0, 6)));
await browser.close();
