import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const PART_NAME = 'ZZ X7 UI Validation Bracket';
const REASON = 'ZZ X7 UI validation — rejected through the real admin review modal';
const out = { steps: {}, errors: [] };
const rec = (k, v) => { out.steps[k] = v; console.log(k.padEnd(34), typeof v === 'string' ? v.slice(0, 150) : JSON.stringify(v)?.slice(0, 150)); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => out.errors.push(String(e.message).slice(0, 80)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const shot = (n) => page.screenshot({ path: `.audit-work/x7ui-${n}.png` }).catch(() => {});

// open review modal again
await page.goto(`${BASE}/MasterInventory?src=requests`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector(`text=${PART_NAME}`, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2500);
await page.getByRole('button', { name: /Review/i }).first().click();
await page.waitForTimeout(4000);
const rdlg = page.locator('[role="dialog"]');

// REJECT without reason first — must be refused (negative path through UI)
await rdlg.getByRole('button', { name: /Reject request/i }).click();
await page.waitForTimeout(1500);
const noReasonText = await rdlg.textContent().catch(() => '');
rec('reject form opened', /reason/i.test(noReasonText));
await shot('06-reject-form');
// try confirming with empty reason
const confirmBtn = rdlg.getByRole('button', { name: /Confirm|Reject/i }).last();
await confirmBtn.click().catch(() => {});
await page.waitForTimeout(2500);
const afterEmpty = await rdlg.textContent().catch(() => '');
rec('empty reason refused/still open', rdlg ? await rdlg.count() > 0 : false);
rec('empty reason error or still form', /reason|required/i.test(afterEmpty));

// fill reason and confirm
const reasonInput = rdlg.locator('textarea, input[type="text"]').last();
await reasonInput.fill(REASON);
await shot('07-reason-filled');
await rdlg.getByRole('button', { name: /Confirm|Reject request/i }).last().click();
await page.waitForTimeout(6000);
// modal should close or show completion; check the queue state
const bodyText = await page.evaluate(() => document.body.innerText);
rec('post-reject: part gone from queue', !bodyText.includes('Review ' + PART_NAME) && !bodyText.includes(PART_NAME));
rec('post-reject: empty queue wording', /no pending|nothing|empty|all caught|0/i.test(bodyText.slice(0, 3000)) ? 'maybe' : 'no-explicit-empty-text');
await shot('08-after-reject');
writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify(out, null, 1));
await browser.close();
