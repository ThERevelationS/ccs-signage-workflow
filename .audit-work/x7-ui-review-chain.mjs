import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const PART_NAME = 'ZZ X7 UI Validation Bracket';
const REASON = 'ZZ X7 UI validation — rejected through the real admin review modal';
const out = { steps: {}, errors: [] };
const rec = (k, v) => { out.steps[k] = v; console.log(k.padEnd(32), typeof v === 'string' ? v.slice(0, 140) : JSON.stringify(v)?.slice(0, 140)); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => out.errors.push(String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const shot = (n) => page.screenshot({ path: `.audit-work/x7ui-${n}.png` }).catch(() => {});

// ===== STEP 2: My requests — pending row renders
await page.goto(`${BASE}/EstimatorParts`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
await page.getByRole('button', { name: 'My requests' }).click();
await page.waitForTimeout(4000);
const mineText = await page.locator('[role="dialog"]').textContent().catch(() => '');
rec('mine: part name visible', mineText.includes(PART_NAME));
rec('mine: pending status visible', /Request pending/.test(mineText));
await shot('03-my-requests');
// close dialog
await page.keyboard.press('Escape');
await page.waitForTimeout(800);

// ===== STEP 3: Master Inventory — Requests tab
await page.goto(`${BASE}/MasterInventory?src=requests`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(10000);
const miText = await page.evaluate(() => document.body.innerText.slice(0, 4000));
rec('inventory: requests surface', /request/i.test(miText));
rec('inventory: part visible', miText.includes(PART_NAME));
await shot('04-inventory-requests');
// find a review/open control for the row
const reviewBtn = page.getByRole('button', { name: /Review/i });
rec('review buttons', await reviewBtn.count());
if (await reviewBtn.count()) {
  await reviewBtn.first().click();
  await page.waitForTimeout(4000);
  const rdlg = page.locator('[role="dialog"]');
  const rtext = await rdlg.textContent().catch(() => '');
  rec('review modal open', rtext.length > 50);
  rec('review shows part name', rtext.includes(PART_NAME));
  rec('review shows cost', /12\.34/.test(rtext));
  rec('review shows evidence/url', /example\.invalid/.test(rtext));
  rec('review has reject control', await rdlg.getByRole('button', { name: /Reject/i }).count() > 0);
  await shot('05-review-modal');
  writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify(out, null, 1));
}
await browser.close();
