import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const PART_NAME = 'ZZ X7 UI Validation Bracket';
const log = [];
const rec = (k, v) => { log.push([k, v]); console.log(k.padEnd(28), typeof v === 'string' ? v.slice(0, 110) : JSON.stringify(v).slice(0, 110)); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);

// ---- STEP 1: Parts page — open the standalone request dialog
await page.goto(`${BASE}/EstimatorParts`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(9000);
rec('parts h1', await page.locator('h1').first().textContent().catch(() => '?'));
const reqBtn = page.getByRole('button', { name: /Request.*inventory part|New request/i });
rec('standalone btn count', await reqBtn.count());
// fallback: look for any button with 'request'
if (!(await reqBtn.count())) {
  const allBtns = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map(b => (b.textContent || '').trim()).filter(t => /request/i.test(t)));
  rec('request-ish buttons', allBtns.slice(0, 6));
}
writeFileSync('.audit-work/x7-ui-step1.json', JSON.stringify({ log, errors }, null, 1));
await page.screenshot({ path: '.audit-work/x7-ui-parts.png' });
await browser.close();
