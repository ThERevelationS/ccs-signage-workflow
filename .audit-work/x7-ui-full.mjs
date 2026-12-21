import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const PART_NAME = 'ZZ X7 UI Validation Bracket';
const out = { steps: {} };
const rec = (k, v) => { out.steps[k] = v; console.log(k.padEnd(30), typeof v === 'string' ? v.slice(0, 130) : JSON.stringify(v).slice(0, 130)); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);

// STEP 1 — open submit dialog, inspect form
await page.goto(`${BASE}/EstimatorParts`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
await page.getByRole('button', { name: 'Request a new inventory part' }).click();
await page.waitForTimeout(1500);
rec('dialog open', await page.getByText('Request a new inventory part', { exact: false }).count() > 0);
// inspect the category control
const catInfo = await page.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"]');
  if (!dlg) return null;
  const sel = dlg.querySelector('select');
  return sel ? { tag: 'select', options: Array.from(sel.options).map(o => [o.value, o.textContent.trim()]).slice(0, 14) } : { tag: 'none', html: dlg.innerHTML.slice(0, 300) };
});
rec('category control', catInfo);
await page.screenshot({ path: '.audit-work/x7-ui-dialog.png' });
writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify({ out, errors }, null, 1));
await browser.close();
