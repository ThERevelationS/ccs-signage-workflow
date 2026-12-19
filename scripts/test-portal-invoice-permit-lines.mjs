// X4-07 synthetic test: the portal invoice payload tags permit pass-through
// lines and leaves ordinary lines untagged. Extracts invoicePortalView from
// the real entry.ts and runs it with the same clean/num semantics — no
// server, no business records.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { runInNewContext } from 'node:vm';

const src = readFileSync('base44/functions/customerPortalAction/entry.ts', 'utf8').replace(/\r\n/g, '\n');

// Pull the exact function out of the compiled module so the test exercises
// the shipping logic, not a copy.
const start = src.indexOf('function invoicePortalView');
assert.ok(start > 0, 'invoicePortalView exists in entry.ts');
const tail = src.slice(start);
const end = tail.indexOf('\n}\n');
assert.ok(end > 0, 'function end found');
const fnSrc = tail.slice(0, end + 3);

const clean = (v) => String(v ?? '').trim();
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const harness = `
${fnSrc}
module.exports = { invoicePortalView };
`;
const compiled = transformSync(harness, { loader: 'ts', format: 'cjs' }).code;
const module = { exports: {} };
runInNewContext(compiled, { module, clean, num });
const { invoicePortalView } = module.exports;

let passed = 0;
const check = (fn, label) => { fn(); passed += 1; console.log('  ok -', label); };

check(() => {
  const view = invoicePortalView({
    id: 'inv1', invoice_number: 'INV-1', status: 'sent',
    line_items: [
      { description: 'Channel letters', quantity: 1, unit_price: 2500, amount: 2500 },
      { description: 'Permit fee (actual) — Beavercreek', quantity: 1, unit_price: 150, amount: 150, permit_fee_section_ids: ['s1'], permit_fee_breakdown: [{ section_id: 's1', amount: 150 }] },
      { description: 'Permit fee adjustment — Dayton', quantity: 1, unit_price: -25, amount: -25, permit_fee_section_ids: ['s2'] },
    ],
  });
  const [normal, permit, credit] = view.line_items;
  assert.equal(normal.permit_fee, false, 'ordinary line untagged');
  assert.equal(permit.permit_fee, true, 'permit line tagged');
  assert.equal(credit.permit_fee, true, 'credit adjustment tagged');
  assert.equal(permit.description, 'Permit fee (actual) — Beavercreek', 'description preserved');
}, 'permit lines tagged, ordinary lines untagged');

check(() => {
  const view = invoicePortalView({ id: 'inv2', line_items: [{ description: 'x', quantity: 1, unit_price: 5, amount: 5, permit_fee_section_ids: [] }] });
  assert.equal(view.line_items[0].permit_fee, false, 'empty section list is not a permit line');
}, 'empty permit_fee_section_ids does not tag');

check(() => {
  const view = invoicePortalView({ id: 'inv3' });
  assert.equal(view.line_items.length, 0, 'missing line items survive');
}, 'missing line items render empty');

// X1/X3 verify-only assertions on the shipping source: the estimate sections
// already prefer client_product_name, and the permit notice flag is exposed.
check(() => {
  assert.match(src, /name:\s*clean\(i\?\.client_product_name\)\s*\|\|\s*clean\(i\?\.project_name\)/,
    'portal estimate sections prefer the X1 client product name');
}, 'X1 product names lead the estimate section label');

check(() => {
  assert.match(src, /hasPermitFeeQuoteNotice\(estimate\)\s*\?\s*\{\s*show_permit_fee_notice:\s*true\s*\}/,
    'X3 permit notice flag exposed on the estimate payload');
}, 'X3 permit fee notice flag present');

console.log(`PASS portal-invoice-permit-lines (${passed} checks)`);
