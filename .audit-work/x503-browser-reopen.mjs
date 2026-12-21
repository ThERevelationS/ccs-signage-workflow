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
const step = (name, data) => { out.steps.push({ name, data }); console.log('STEP', name, JSON.stringify(data).slice(0, 220)); };
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
  await page.goto(BASE + '/EstimateDetail?id=6b2957129e4ee9f82fbf773a', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(7000);
  // go to Products & Parts step
  await page.getByRole('button', { name: /^Products & Parts/ }).first().click();
  await page.waitForTimeout(3500);
  step('products-step', { bagged: await page.getByText('Bagged concrete').count() });
  // expand the foundation product's parts
  const expandBtn = page.getByRole('button', { name: /Expand parts for test/i });
  if (await expandBtn.count()) { await expandBtn.first().click(); await page.waitForTimeout(3000); }
  step('parts-expanded', { baggedVisible: await page.getByText('Bagged concrete').count() });
  // click Edit Part on the Bagged concrete row
  const row = page.locator('div', { hasText: 'Bagged concrete' }).last();
  const editBtn = page.getByRole('button', { name: 'Edit Part' });
  const editCount = await editBtn.count();
  step('edit-buttons', { count: editCount });
  if (!editCount) throw new Error('no Edit Part button visible');
  // the manual part row's edit — pick the one in the Bagged concrete row container
  await editBtn.first().click();
  await page.waitForTimeout(2500);
  // modal assertions
  const modal = page.getByRole('dialog');
  const evidenceHeading = await page.getByText('Evidence for last saved price').count();
  const quikrete50 = await modal.getByText(/#50 Fast-Setting Quikrete|Fast-Setting/).count();
  const bag720 = await modal.getByText(/7\.20|720/).count();
  const modalText = await modal.textContent().catch(() => '');
  step('modal-open', {
    title: (await modal.getByText('Edit Independent Product Part').count()) > 0,
    evidenceHeading,
    evidenceRowsMentioned: (modalText.match(/verified|Verified/gi) || []).length,
    quikreteVisible: quikrete50,
    priceVisible: bag720,
    snippet: modalText.replace(/\s+/g, ' ').slice(0, 400),
  });
  await page.screenshot({ path: '.audit-work/x503-modal.png' });
} catch (e) {
  out.failure = String(e.message || e).slice(0, 300);
  console.log('FAILURE', out.failure);
  await page.screenshot({ path: '.audit-work/x503-modal-fail.png' }).catch(() => {});
}
out.errors = errors.slice(0, 5);
writeFileSync('.audit-work/x503-browser-reopen.json', JSON.stringify(out, null, 1));
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 3)));
await browser.close();
