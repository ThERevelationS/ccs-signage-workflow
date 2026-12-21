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

// ===== Master Inventory — Requests tab, with proper waits
await page.goto(`${BASE}/MasterInventory?src=requests`, { waitUntil: 'domcontentloaded', timeout: 45000 });
// wait for the part name OR the requests tab content to render — generous timeout under saturation
await page.waitForSelector(`text=${PART_NAME}`, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3000);
const miText = await page.evaluate(() => document.body.innerText);
rec('inventory: part visible', miText.includes(PART_NAME));
rec('inventory: requests wording', /pending request|Requests/i.test(miText));
await shot('04-inventory-requests');
// find the row and its review control — try clicking the row text itself
const row = page.getByText(PART_NAME, { exact: false });
if (await row.count()) {
  // look for nearby review button within the row container
  const reviewBtn = page.getByRole('button', { name: /Review/i });
  rec('review buttons', await reviewBtn.count());
  if (await reviewBtn.count()) {
    await reviewBtn.first().click();
    await page.waitForTimeout(5000);
    const rdlg = page.locator('[role="dialog"]');
    const rtext = await rdlg.textContent().catch(() => '');
    rec('review modal open', rtext.length > 50);
    rec('review shows part name', rtext.includes(PART_NAME));
    rec('review shows cost', /12\.34/.test(rtext));
    rec('review shows vendor url', /example\.invalid/.test(rtext));
    rec('review reject control', await rdlg.getByRole('button', { name: /Reject/i }).count());
    rec('review approve control', await rdlg.getByRole('button', { name: /Approve/i }).count());
    await shot('05-review-modal');
    writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify(out, null, 1));
  } else {
    // maybe the row itself is clickable — click it
    await row.first().click();
    await page.waitForTimeout(4000);
    const rtext = await page.locator('[role="dialog"]').textContent().catch(() => '');
    rec('row-click modal text len', rtext.length);
    await shot('05-rowclick');
  }
}
writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify(out, null, 1));
await browser.close();
