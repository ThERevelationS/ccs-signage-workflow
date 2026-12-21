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
await page.waitForTimeout(9000);
// what mode controls exist
const modeBtns = await page.getByRole('button', { name: /Guided|Pro/ }).count();
const guidedText = await page.getByText('Guided').count();
console.log('mode buttons:', modeBtns, 'guided text hits:', guidedText);
// product rows
const rows = await page.locator('button[aria-expanded]').count();
const texts = await page.locator('button[aria-expanded]').evaluateAll(els => els.slice(0, 12).map(e => e.textContent.trim().slice(0, 60)));
console.log('expandable rows:', rows, JSON.stringify(texts));
// look for edit affordances
const editLinks = await page.getByRole('button', { name: /edit|open/i }).evaluateAll(els => els.slice(0, 10).map(e => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40)));
console.log('edit affordances:', JSON.stringify(editLinks));
await page.screenshot({ path: '.audit-work/x56-est17-products.png' });
await browser.close();
