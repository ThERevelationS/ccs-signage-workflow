// test-estimate-revision-audit — synthetic coverage for the estimate revision audit
// (base44/shared/estimateRevisionAudit.ts), the module that decides which estimate
// edits surface as material changes in the customer-visible revision history: quote
// money deltas, internal-cost deltas, status transitions, scope and terms edits.
// Consumed by the four ensure*Revision functions; had zero direct coverage. Pure
// functions, no network — pins the money thresholds and message contract exactly.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const compiled = buildSync({
  entryPoints: ['base44/shared/estimateRevisionAudit.ts'], bundle: true,
  format: 'cjs', platform: 'node', write: false,
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', compiled)(mod, mod.exports);
const { estimateAuditNumber, estimateAuditSnapshot, summarizeEstimateAuditChanges, estimateQuoteIssueKey } = mod.exports;

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { console.error('FAIL -', name, '-', e.message); process.exitCode = 1; }
};

await test('estimateAuditNumber coerces numerics and falls back on garbage', async () => {
  assert.equal(estimateAuditNumber(4.5), 4.5);
  assert.equal(estimateAuditNumber('12.25'), 12.25);
  assert.equal(estimateAuditNumber('not-a-number'), 0);
  assert.equal(estimateAuditNumber(undefined), 0);
  assert.equal(estimateAuditNumber(null), 0);
  assert.equal(estimateAuditNumber(NaN), 0);
  assert.equal(estimateAuditNumber(Infinity), 0);
  assert.equal(estimateAuditNumber('x', 99), 99);
  assert.equal(estimateAuditNumber(7, 99), 7);
});

await test('estimateAuditSnapshot strips system fields', async () => {
  const snap = estimateAuditSnapshot({
    id: 'abc', created_date: 'x', updated_date: 'y', created_by_id: 'z', created_by: 'w', edit_reason: 'v',
    project_name: 'Monument sign', quote_total: 1200,
  });
  assert.equal('id' in snap, false);
  assert.equal('created_date' in snap, false);
  assert.equal('updated_date' in snap, false);
  assert.equal('created_by_id' in snap, false);
  assert.equal('created_by' in snap, false);
  assert.equal('edit_reason' in snap, false);
  assert.equal(snap.project_name, 'Monument sign');
});

await test('estimateAuditSnapshot normalizes money numerics and honors overrides', async () => {
  const snap = estimateAuditSnapshot({ total_cost: '310.5', quote_total: '499.99' });
  assert.equal(snap.total_cost, 310.5);
  assert.equal(snap.quote_total, 499.99);
  const overridden = estimateAuditSnapshot({ total_cost: 100, quote_total: 200 }, { internalCost: 150, quoteTotal: 260 });
  assert.equal(overridden.total_cost, 150);
  assert.equal(overridden.quote_total, 260);
  // garbage estimate money falls back to zero rather than NaN-poisoning comparisons
  const garbage = estimateAuditSnapshot({ total_cost: 'oops', quote_total: undefined });
  assert.equal(garbage.total_cost, 0);
  assert.equal(garbage.quote_total, 0);
});

await test('estimateAuditSnapshot deep-copies — mutation of the source does not leak', async () => {
  const estimate = { line_items: [{ qty: 1 }], quote_total: 10 };
  const snap = estimateAuditSnapshot(estimate);
  estimate.line_items[0].qty = 99;
  assert.equal(snap.line_items[0].qty, 1);
});

await test('status transition is summarized with draft fallback', async () => {
  const changes = summarizeEstimateAuditChanges({ status: 'draft' }, { status: 'quoted' });
  assert.ok(changes.some((c) => c === 'Status: draft → quoted'), JSON.stringify(changes));
  const blank = summarizeEstimateAuditChanges({}, { status: 'quoted' });
  assert.ok(blank.some((c) => c === 'Status: draft → quoted'), JSON.stringify(blank));
});

await test('quote issuance is summarized with version and date', async () => {
  const changes = summarizeEstimateAuditChanges({ quote_version: 0 }, { quote_version: 2, quote_issue_date: '2026-12-21' });
  assert.ok(changes.some((c) => c.includes('Version 2') && c.includes('2026-12-21')), JSON.stringify(changes));
});

await test('quote total money delta fires above half a cent and not at or below it', async () => {
  const big = summarizeEstimateAuditChanges({ quote_total: 100 }, { quote_total: 100.01 });
  assert.ok(big.some((c) => c.includes('Customer quote total: 100.00 → 100.01')), JSON.stringify(big));
  const atThreshold = summarizeEstimateAuditChanges({ quote_total: 100 }, { quote_total: 100.005 });
  assert.ok(!atThreshold.some((c) => c.includes('Customer quote total')), JSON.stringify(atThreshold));
  const under = summarizeEstimateAuditChanges({ quote_total: 100 }, { quote_total: 100.0049 });
  assert.ok(!under.some((c) => c.includes('Customer quote total')), JSON.stringify(under));
});

await test('internal cost money delta fires above half a cent with exact formatting', async () => {
  const changes = summarizeEstimateAuditChanges({ total_cost: 250 }, { total_cost: 261.5 });
  assert.ok(changes.some((c) => c === 'Internal cost: 250.00 → 261.50'), JSON.stringify(changes));
  const small = summarizeEstimateAuditChanges({ total_cost: 250 }, { total_cost: 250.004 });
  assert.ok(!small.some((c) => c.includes('Internal cost')), JSON.stringify(small));
});

await test('line item scope/pricing edits are detected by JSON comparison', async () => {
  const before = { line_items: [{ name: 'Sign', price: 100 }] };
  const after = { line_items: [{ name: 'Sign', price: 110 }] };
  const changes = summarizeEstimateAuditChanges(before, after);
  assert.ok(changes.some((c) => c === 'Product scope / Product pricing changed'), JSON.stringify(changes));
  const same = summarizeEstimateAuditChanges(before, { line_items: [{ name: 'Sign', price: 100 }] });
  assert.ok(!same.some((c) => c.includes('Product scope')), JSON.stringify(same));
});

await test('quote terms keys trigger the terms message; unrelated keys do not', async () => {
  const terms = summarizeEstimateAuditChanges({ tax_percent: 7 }, { tax_percent: 8 });
  assert.ok(terms.some((c) => c === 'Customer quote settings / terms changed'), JSON.stringify(terms));
  for (const key of ['discount_percent', 'contingency_percent', 'deposit_percent', 'shipping_fee', 'permit_fee', 'warranty_text']) {
    const hit = summarizeEstimateAuditChanges({ [key]: 'a' }, { [key]: 'b' });
    assert.ok(hit.some((c) => c.includes('settings / terms')), `${key} should trigger terms message`);
  }
  const unrelated = summarizeEstimateAuditChanges({ internal_notes: 'a' }, { internal_notes: 'b' });
  assert.ok(!unrelated.some((c) => c.includes('settings / terms')), JSON.stringify(unrelated));
});

await test('customer detail keys trigger the details message', async () => {
  const hit = summarizeEstimateAuditChanges({ site_address: '1 Main' }, { site_address: '2 Main' });
  assert.ok(hit.some((c) => c === 'Estimate / customer details changed'), JSON.stringify(hit));
  const same = summarizeEstimateAuditChanges({ site_address: '1 Main' }, { site_address: '1 Main' });
  assert.ok(!same.some((c) => c.includes('details changed')), JSON.stringify(same));
});

await test('no material change yields the explicit fallback message', async () => {
  const changes = summarizeEstimateAuditChanges({ internal_notes: 'x' }, { internal_notes: 'y' });
  assert.deepEqual(changes, ['Estimate saved with no material customer-facing change detected']);
});

await test('multiple material changes all surface together in stable order', async () => {
  const changes = summarizeEstimateAuditChanges(
    { status: 'draft', quote_total: 100, total_cost: 50, line_items: [{ a: 1 }] },
    { status: 'quoted', quote_total: 120, total_cost: 55, line_items: [{ a: 2 }] },
  );
  assert.ok(changes.length >= 4, JSON.stringify(changes));
  const order = changes.join('|');
  assert.ok(order.indexOf('Status:') < order.indexOf('Customer quote total'), 'status precedes quote total');
  assert.ok(order.indexOf('Customer quote total') < order.indexOf('Internal cost'), 'quote precedes cost');
});

await test('estimateQuoteIssueKey shape and rejection contract', async () => {
  assert.equal(estimateQuoteIssueKey('abc123', 2), 'estimate:abc123:quote:v2');
  assert.equal(estimateQuoteIssueKey('abc123', '3'), 'estimate:abc123:quote:v3');
  assert.equal(estimateQuoteIssueKey('abc123', 2.9), 'estimate:abc123:quote:v2');
  assert.equal(estimateQuoteIssueKey('', 2), '');
  assert.equal(estimateQuoteIssueKey('abc', 0), '');
  assert.equal(estimateQuoteIssueKey('abc', -1), '');
  assert.equal(estimateQuoteIssueKey('abc', 'garbage'), '');
});

console.log(`\n${passed} tests passed`);
