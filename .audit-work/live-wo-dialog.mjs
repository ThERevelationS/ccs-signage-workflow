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
const cards = await page.locator('[data-testid*="work-order"], [class*="card"]').count();
// click first text that looks like a WO title — use the known QA WO
const woText = page.getByText('00009', { exact: false }).first();
const found = await woText.count();
if (found) {
  await woText.click().catch(() => {});
  await page.waitForTimeout(3000);
}
const dialog = await page.getByRole('dialog').count();
const dlgText = dialog ? (await page.getByRole('dialog').first().textContent() || '').slice(0, 200) : '';
console.log(JSON.stringify({ cards, foundWoText: found, dialogOpen: dialog, dlgSnippet: dlgText, errors: errors.slice(0,3) }, null, 1));
await browser.close();
