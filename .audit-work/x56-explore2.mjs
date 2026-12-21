import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => console.log('PAGEERR', String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0&step=products', { waitUntil: 'domcontentloaded', timeout: 45000 });
// wait for the estimate title or products content
try {
  await page.waitForSelector('text=/ZZ X4-05|EST-00017/', { timeout: 30000 });
  console.log('title appeared');
} catch { console.log('title never appeared'); }
await page.waitForTimeout(4000);
const h1 = await page.evaluate(() => Array.from(document.querySelectorAll('h1,h2')).slice(0, 3).map(h => h.textContent.trim().slice(0, 60)));
console.log('h1s:', JSON.stringify(h1));
const rows = await page.locator('button[aria-expanded]').evaluateAll(els => els.slice(0, 14).map(e => (e.textContent || '').trim().slice(0, 55)));
console.log('rows:', JSON.stringify(rows));
const expl = await page.getByText('Explain this number').count();
console.log('explain-visible-now:', expl);
await page.screenshot({ path: '.audit-work/x56-est17-b.png' });
await browser.close();
