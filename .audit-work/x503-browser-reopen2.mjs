import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 120)));
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, data }); console.log('STEP', name, JSON.stringify(data).slice(0, 260)); };
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
  await page.goto(BASE + '/EstimateDetail?id=6b2957129e4ee9f82fbf773a&step=products', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(8000);
  // expand the part row itself
  const rowBtn = page.locator('button[aria-expanded]', { hasText: 'Bagged concrete' });
  step('row-found', { count: await rowBtn.count() });
  await rowBtn.first().scrollIntoViewIfNeeded();
  await rowBtn.first().click();
  await page.waitForTimeout(1500);
  const editBtn = page.getByRole('button', { name: 'Edit Part' });
  step('edit-after-expand', { count: await editBtn.count() });
  if (!(await editBtn.count())) throw new Error('Edit Part still missing after row expansion');
  await editBtn.first().click();
  await page.waitForTimeout(2500);
  const modal = page.getByRole('dialog');
  const modalText = (await modal.textContent().catch(() => '')) || '';
  const evidenceSection = await page.getByText('Evidence for last saved price').count();
  const mentions = {
    quikrete50: /#50 Fast-Setting Quikrete/.test(modalText),
    quikrete60: /#60 High Strength Quikrete/.test(modalText),
    quikrete80: /#80 High Strength Quikrete/.test(modalText),
    verified: (modalText.match(/verified/gi) || []).length,
    priceShown: /\$7\.20|\$4\.50|\$6\.25/.test(modalText),
    costInput625: await modal.locator('input').evaluateAll(els => els.some(e => e.value === '6.25')),
  };
  step('modal-evidence', { title: /Edit Independent Product Part/.test(modalText), evidenceSection, ...mentions });
  await page.screenshot({ path: '.audit-work/x503-modal-evidence.png' });
} catch (e) {
  out.failure = String(e.message || e).slice(0, 300);
  console.log('FAILURE', out.failure);
  await page.screenshot({ path: '.audit-work/x503-modal-fail2.png' }).catch(() => {});
}
out.errors = errors.slice(0, 5);
writeFileSync('.audit-work/x503-browser-reopen2.json', JSON.stringify(out, null, 1));
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 3)));
await browser.close();
