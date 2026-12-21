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

// ============ STEP 1: submit through the real UI
await page.goto(`${BASE}/EstimatorParts`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
await page.getByRole('button', { name: 'Request a new inventory part' }).click();
await page.waitForTimeout(1500);
const dlg = page.locator('[role="dialog"]');
await dlg.locator('select').selectOption('sign_hardware');
// fill by label association — inputs follow their labels in order; use placeholders/names fallback
const fill = async (label, value) => {
  const input = dlg.getByLabel(label, { exact: false });
  if (await input.count()) { await input.first().fill(value); return true; }
  return false;
};
rec('fill name', await fill('Part name', PART_NAME));
rec('fill unit', await fill('Unit (e.g. each)', 'each'));
rec('fill cost', await fill('Unit cost (USD)', '12.34'));
await fill('Supplier', 'ZZ QA Suppliers');
await fill('Vendor URL', 'https://example.invalid/zz-x7-ui-validation');
await shot('01-filled');
// submit
await dlg.getByRole('button', { name: /Submit/ }).click();
await page.waitForTimeout(6000);
const dlgText = await dlg.textContent().catch(() => '');
rec('submit success visible', /submitted|pending|success|received/i.test(dlgText));
rec('submit error visible', /error|could not|failed/i.test(dlgText) ? dlgText.match(/.{0,80}(error|could not|failed).{0,80}/i)?.[0]?.slice(0, 130) : false);
await shot('02-after-submit');
writeFileSync('.audit-work/x7-ui-progress.json', JSON.stringify(out, null, 1));
await browser.close();
