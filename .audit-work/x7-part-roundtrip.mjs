// X5-03 parts-surface live round trip: manual-addon part evidence flow on production.
// Fixture: ZZ X7-07 Hardware Bracket (manual_addon, zero evidence) on the foundation
// product of EST-00019. Chain: expand parts -> Edit Part -> rename+reqty -> search ->
// confirm -> median -> Use this price -> Save Part -> persistence readback.
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const EST = '6b2957129e4ee9f82fbf773a'; // EST-00019
const PART_ID = '6b295713'; // prefix — full id resolved in readback
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 1200 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 100)));
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 330)); writeFileSync('.audit-work/x7-part-progress.json', JSON.stringify(out, null, 1)); };

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(`${BASE}/EstimateDetail?id=${EST}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
const ready = await page.waitForSelector('button[title*="Product Parts"]', { timeout: 60000 }).catch(() => null);
if (!ready) {
  await page.screenshot({ path: '.audit-work/x7-part-fail.png' });
  step('products-failed', {});
  console.log('PRODUCTS DID NOT RENDER');
  await browser.close();
  process.exit(1);
}
await page.waitForTimeout(2500);

// 1. expand every product-parts toggle (few products on this fixture estimate)
const toggles = page.locator('button[title="Expand Product Parts"]');
const nToggles = await toggles.count();
for (let i = 0; i < nToggles; i++) await toggles.nth(0).click().catch(() => {}); // nth(0) re-resolves as expanded ones leave the list
await page.waitForTimeout(1800);
step('parts-expanded', { togglesClicked: nToggles });

// 2. expand the ZZ bracket part row
const partRowBtn = page.locator('button', { hasText: 'ZZ X7-07 Hardware Bracket' }).first();
const rowFound = await partRowBtn.count();
step('part-row', { found: rowFound });
if (!rowFound) {
  await page.screenshot({ path: '.audit-work/x7-part-fail.png' });
  await browser.close();
  process.exit(1);
}
await partRowBtn.click();
await page.waitForTimeout(900);

// 3. open the editor modal
await page.getByRole('button', { name: 'Edit Part' }).first().click();
const modal = page.locator('div[role=dialog]').last();
await modal.waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
step('modal-open', { title: (await modal.textContent()).slice(0, 60).replace(/\s+/g, ' ') });

// 4. rename for a realistic evidence match + set qty 3
const nameInput = modal.locator('label:has-text("PART NAME") input');
await nameInput.click();
await nameInput.fill('');
await nameInput.type('u bracket', { delay: 12 });
const qtyInput = modal.locator('label:has-text("QUANTITY") input');
await qtyInput.click();
await qtyInput.fill('');
await qtyInput.type('3', { delay: 12 });
await page.waitForTimeout(500);
step('form-set', { name: await nameInput.inputValue(), qty: await qtyInput.inputValue() });

// 5. evidence panel: open, search with user-like retry on saturation
const details = modal.locator('details', { hasText: 'Check price evidence' }).first();
await details.locator('summary').click();
await page.waitForTimeout(500);
const searchBtn = details.getByRole('button', { name: 'Search inventory' });
step('search-enabled', { enabled: await searchBtn.isEnabled().catch(() => false) });
let searchAttempts = 0;
for (let attempt = 1; attempt <= 4; attempt++) {
  searchAttempts = attempt;
  await searchBtn.click();
  let searchDone = false;
  for (let i = 0; i < 20 && !searchDone; i++) {
    await page.waitForTimeout(2000);
    searchDone = await details.locator('article').count() > 0
      || await details.locator('[role=alert]').count() > 0
      || await details.locator('text=No matching inventory evidence').count() > 0;
  }
  const alertText = await details.locator('[role=alert]').allTextContents().then(t => t.join(' ')).catch(() => '');
  const incomplete = await details.locator('text=Inventory scan incomplete').count() > 0;
  const empty = await details.locator('text=No matching inventory evidence').count() > 0;
  const cardsNow = await details.locator('article').count();
  if (cardsNow > 0) break;
  if (!alertText.includes('unauthenticated') && !(incomplete && empty)) break;
  step('search-retry', { attempt, alert: alertText.slice(0, 100), incomplete, empty });
  await page.waitForTimeout(30000);
}
await page.waitForTimeout(700);
const cardCount = await details.locator('article').count();
step('cards', { attempts: searchAttempts, count: cardCount, first: ((await details.locator('article').allTextContents())[0] || '').replace(/\s+/g, ' ').slice(0, 150) });
await page.screenshot({ path: '.audit-work/x7-part-2-cards.png' });
if (!cardCount) {
  step('abort-no-cards', {});
  await browser.close();
  process.exit(1);
}

// 6. confirm, median, use price
const boxes = details.locator('article input[type=checkbox]');
const nBoxes = await boxes.count();
for (let i = 0; i < nBoxes; i++) await boxes.nth(i).check();
await page.waitForTimeout(600);
const medianText = await details.evaluate(el => {
  const candidates = Array.from(el.querySelectorAll('div, p')).map(d => d.textContent).filter(t => /\$\d/.test(t) && /per\s+\w+/.test(t));
  return candidates[candidates.length - 1] || '';
}).catch(() => '');
step('median', { boxes: nBoxes, text: medianText.replace(/\s+/g, ' ').slice(0, 180) });
const useBtn = details.getByRole('button', { name: 'Use this price' });
const useEnabled = await useBtn.count() > 0 && await useBtn.isEnabled().catch(() => false);
step('use-price', { present: await useBtn.count(), enabled: useEnabled });
if (!useEnabled) {
  step('abort-no-useprice', {});
  await page.screenshot({ path: '.audit-work/x7-part-nouse.png' });
  await browser.close();
  process.exit(1);
}
await useBtn.click();
await page.waitForTimeout(900);

// 7. verify frozen math in the modal
const costInput = modal.locator('label:has-text("FROZEN UNIT COST") input');
const frozenCost = parseFloat(await costInput.inputValue());
const medianMatch = medianText.match(/\$([\d.]+)/);
const medianUnit = medianMatch ? parseFloat(medianMatch[1]) : null;
const extendedText = await modal.locator('div:has-text("NEW FROZEN EXTENDED")').last().textContent().catch(() => '');
step('frozen-math', { frozenCost, medianUnit, expectedExtended: medianUnit != null ? +(medianUnit * 3).toFixed(2) : null, extendedText: extendedText.replace(/\s+/g, ' ').slice(0, 80) });
await page.screenshot({ path: '.audit-work/x7-part-3-staged.png' });

// 8. save the part
await modal.getByRole('button', { name: 'Save Part' }).click();
const writeDone = await page.waitForResponse(r => r.url().includes('estimatorProjectWrite') && r.status() === 200, { timeout: 30000 }).catch(() => null);
await page.waitForTimeout(1500);
const modalStillOpen = await modal.count() > 0 && await modal.isVisible().catch(() => false);
step('save', { writeCompleted: !!writeDone, modalClosed: !modalStillOpen });
await page.screenshot({ path: '.audit-work/x7-part-4-saved.png' });

// 9. authoritative persistence readback via entity gateway
const readback = await page.evaluate(async ({ fn }) => {
  const token = localStorage.getItem('sss_session_token');
  const res = await fetch('/api/functions/staffDataRead', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity: 'BuilderPart', op: 'filter', query: {}, limit: 30 }) });
  return res.json();
}, {});
const parts = readback.items || [];
const part = parts.find(p => (p.part_name || '') === 'u bracket') || parts.find(p => (p.part_key || '').includes('eed19dc3'));
step('persistence', {
  found: !!part,
  name: part?.part_name, qty: part?.quantity, cost: part?.frozen_unit_cost,
  evidenceRows: (part?.price_evidence || []).length,
  evidence0: (part?.price_evidence || [])[0] ? {
    type: part.price_evidence[0].source_type, status: part.price_evidence[0].verification_status,
    cents: part.price_evidence[0].unit_cost_cents, unit: part.price_evidence[0].unit_label,
  } : null,
});

const pass = cardCount >= 1 && useEnabled && !!writeDone && !!part && (part?.price_evidence || []).length >= 1
  && medianUnit != null && Math.abs((part?.frozen_unit_cost || 0) - medianUnit) < 0.011;
step('VERDICT', { pass });
writeFileSync('.audit-work/x7-part-final.json', JSON.stringify({ ...out, errors: errors.slice(0, 3) }, null, 1));
console.log('pageerrors:', errors.length);
await browser.close();
