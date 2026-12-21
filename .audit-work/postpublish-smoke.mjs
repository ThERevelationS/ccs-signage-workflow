import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 100)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/SIPs', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(9000);
const rows = await page.locator('text=/WO-|EST-|#\d{4}/').count();
const bodyLen = await page.evaluate(() => document.body.innerHTML.length);
// notifications bell check — the fixed function's consumer surface
const bell = await page.locator('[aria-label*="otification" i], [class*="bell" i]').count();
console.log(JSON.stringify({ surface: 'SIPs post-publish', bodyLen, woRows: rows, bellFound: bell, errors: errors.slice(0, 3) }));
await browser.close();
