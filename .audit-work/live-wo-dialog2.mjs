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
// click the first clickable card-like element with a WO-ish label
const card = page.locator('[class*="card" i], [data-testid]').filter({ hasText: /WO|EST-|#/i }).first();
const n = await card.count();
let clicked = false, dialogText = '';
if (n) {
  await card.click().catch(() => {});
  clicked = true;
  await page.waitForTimeout(3500);
  const dlg = page.getByRole('dialog').first();
  if (await dlg.count()) dialogText = ((await dlg.textContent()) || '').slice(0, 160);
}
// fallback: list any visible WO-ish links
if (!dialogText) {
  const anyWo = await page.getByText(/WO-?\d|work order/i).count();
  console.log(JSON.stringify({ fallback: true, anyWoText: anyWo, clicked, errors: errors.slice(0,3) }));
} else {
  console.log(JSON.stringify({ clicked, dialogOpen: true, dialogText, errors: errors.slice(0,3) }));
}
await browser.close();
