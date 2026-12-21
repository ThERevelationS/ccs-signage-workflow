import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => console.log('PAGEERR', String(e.message).slice(0, 90)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
// control: EST-00019 which loaded fine before
await page.goto(BASE + '/EstimateDetail?id=6b2957129e4ee9f82fbf773a', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(11000);
const h1a = await page.evaluate(() => Array.from(document.querySelectorAll('h1,h2')).slice(0, 2).map(h => h.textContent.trim().slice(0, 55)));
console.log('EST-00019 h1:', JSON.stringify(h1a));
// now EST-00017 without step param
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(11000);
const h1b = await page.evaluate(() => Array.from(document.querySelectorAll('h1,h2')).slice(0, 2).map(h => h.textContent.trim().slice(0, 55)));
const spinners = await page.locator('.animate-spin').count();
console.log('EST-00017 h1:', JSON.stringify(h1b), 'spinners:', spinners);
await page.screenshot({ path: '.audit-work/x56-est17-c.png' });
await browser.close();
