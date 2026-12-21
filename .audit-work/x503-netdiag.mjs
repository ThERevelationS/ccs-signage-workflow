// network diagnostic: capture the search_inventory invoke request+response
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const EST = '6b1915b53b1155b450cda9d0';
const PROJECT = '6b1ffe837116ecf5a1a13ca1';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 1100 } })).newPage();
const captures = [];
page.on('response', async (res) => {
  if (!res.url().includes('estimatorPriceEvidenceAction')) return;
  let body = '';
  try { body = (await res.text()).slice(0, 300); } catch {}
  captures.push({ direction: 'response', url: res.url().slice(0, 120), status: res.status(), body });
});
page.on('request', (req) => {
  if (!req.url().includes('estimatorPriceEvidenceAction')) return;
  captures.push({ direction: 'request', url: req.url().slice(0, 120), postData: (req.postData() || '').slice(0, 300) });
});
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(`${BASE}/EstimateDetail?id=${EST}&open=${PROJECT}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('text=Check price evidence', { timeout: 55000 });
await page.waitForTimeout(3000);
// what token does the page actually hold?
const held = await page.evaluate(() => (localStorage.getItem('sss_session_token') || '').slice(0, 12) + '...len' + (localStorage.getItem('sss_session_token') || '').length);
console.log('token-held:', held, 'expected-len:', token.length);
const details = page.locator('details', { hasText: 'Check price evidence' }).first();
await details.locator('summary').click();
await page.waitForTimeout(500);
await details.getByRole('button', { name: 'Search inventory' }).click();
await page.waitForTimeout(25000);
console.log('CAPTURES', JSON.stringify(captures, null, 1).slice(0, 1500));
writeFileSync('.audit-work/x503-netdiag.json', JSON.stringify(captures, null, 1));
await browser.close();
