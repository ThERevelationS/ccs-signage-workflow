// X1-05 — estimateReadiness: every check, ordering, counts, zero_total
// suppression. Bundles the pure module under Node (customerPricing is
// engine-math only — no SDK), with unitPriceOf injectable.
// Run: node scripts/test-estimate-readiness.mjs  →  prints "PASS estimate-readiness"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, '.tmp-estimate-readiness.mjs');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/estimateReadiness.js')],
  bundle: true, format: 'esm', outfile: outPath, logLevel: 'silent',
});
const { estimateReadiness } = await import(pathToFileURL(outPath).href);

const ids = (r) => r.items.map((i) => i.id);
const priced = { customer_price_snapshot: 100, customer_quantity: 1, line_id: 'l1' };
const base = {
  customer_id: 'c1', client_name: 'Acme', project_name: 'Sign job',
  tax_group: 'taxable', site_address: '1 Main St',
  line_items: [{ ...priced }],
};

// --- individual checks --------------------------------------------------------
{
  const r = estimateReadiness({ line_items: [priced] });
  assert.ok(ids(r).includes('no_customer'), 'no customer flagged');
  assert.ok(ids(r).includes('no_description'), 'no description flagged');
  const item = r.items.find((i) => i.id === 'no_customer');
  assert.equal(item.level, 'blocker');
  assert.equal(item.fix.step, 1);

  assert.ok(!ids(estimateReadiness({ ...base })).includes('no_customer'), 'customer_id satisfies');
  assert.ok(!ids(estimateReadiness({ ...base, customer_id: null })).includes('no_customer'), 'client_name satisfies');
}
{
  const r = estimateReadiness({ ...base, line_items: [] });
  assert.ok(ids(r).includes('no_products'), 'empty lines flagged');
}
{
  // include_in_customer === false lines still count for no_products (check 3
  // reads raw line_items) but are skipped by the per-line checks 4–9.
  const r = estimateReadiness({ ...base, line_items: [{ ...priced, include_in_customer: false, price_recalc_required: true }] });
  assert.ok(!ids(r).includes('no_products'), 'excluded line still counts as a product for no_products');
  assert.ok(!ids(r).includes('price_recalc'), 'excluded line skipped by per-line checks');
}
{
  const pending = { line: { line_id: 'l9', client_product_name: 'Monument sign' }, pending: { key: 'k' } };
  const r = estimateReadiness(base, { pendingRecovery: pending });
  const item = r.items.find((i) => i.id === 'recovery_pending');
  assert.ok(item, 'pending recovery flagged');
  assert.equal(item.level, 'blocker');
  assert.equal(item.fix.step, 2);
  assert.equal(item.lineId, 'l9');
  assert.ok(item.message.includes('"Monument sign"'), 'names the product');
}
{
  const r = estimateReadiness({ ...base, line_items: [
    { ...priced, line_id: 'a', needs_reattach_review: true, client_product_name: 'A' },
    { ...priced, line_id: 'b', price_state: 'detached_parts', client_product_name: 'B' },
    { ...priced, line_id: 'c', price_recalc_required: true, client_product_name: 'C' },
    { ...priced, line_id: 'd', price_state: 'changed', client_product_name: 'D' },
  ] });
  const got = r.items.filter((i) => ['parts_reattach', 'price_recalc', 'price_changed'].includes(i.id));
  assert.equal(got.filter((i) => i.id === 'parts_reattach').length, 2, 'reattach via flag and price_state');
  assert.equal(got.filter((i) => i.id === 'price_recalc').length, 1);
  assert.equal(got.filter((i) => i.id === 'price_changed').length, 1);
  assert.ok(got.every((i) => i.level === 'warning' && i.fix.step === 2));
  assert.ok(got.every((i) => i.lineId), 'line ids carried');
}
{
  const r = estimateReadiness({ ...base, line_items: [
    { ...priced, line_id: 'z', customer_price_snapshot: 0, client_product_name: 'Zero' },
  ] });
  const item = r.items.find((i) => i.id === 'no_price');
  assert.ok(item, 'zero-price line flagged');
  assert.equal(item.level, 'blocker');
  assert.equal(item.fix.step, 2);
  // zero_total suppressed when a no_price item exists.
  const r2 = estimateReadiness({ ...base, line_items: [{ ...priced, customer_price_snapshot: 0 }] },
    { pricing: { quoteTotal: 0 } });
  assert.ok(!ids(r2).includes('zero_total'), 'zero_total suppressed by no_price');
  // zero_total fires when lines price > 0 but total still lands at 0.
  const r3 = estimateReadiness(base, { pricing: { quoteTotal: 0 } });
  assert.ok(ids(r3).includes('zero_total'), 'zero_total fires when products exist and total is 0');
  assert.equal(r3.items.find((i) => i.id === 'zero_total').fix.step, 3);
  const r4 = estimateReadiness(base, { pricing: { quoteTotal: 120 } });
  assert.ok(!ids(r4).includes('zero_total'), 'positive total → no zero_total');
}
{
  const r = estimateReadiness({ ...base, pipeline_sync_pending: true });
  const item = r.items.find((i) => i.id === 'sync_pending');
  assert.ok(item);
  assert.equal(item.level, 'blocker');
  assert.equal(item.fix.step, 3);
  assert.equal(item.fix.action, 'retry_pipeline_sync');
}
{
  assert.ok(ids(estimateReadiness(base, { quoteDaysLeft: -3 })).includes('quote_expired'), 'expired flagged');
  const w = estimateReadiness(base, { quoteDaysLeft: -3 }).items.find((i) => i.id === 'quote_expired');
  assert.equal(w.level, 'warning');
  assert.ok(ids(estimateReadiness(base, { quoteDaysLeft: 0 })).includes('quote_expiring'), 'day 0 → expiring tip');
  assert.ok(ids(estimateReadiness(base, { quoteDaysLeft: 7 })).includes('quote_expiring'), '7 days → tip');
  const tip = estimateReadiness(base, { quoteDaysLeft: 5 }).items.find((i) => i.id === 'quote_expiring');
  assert.equal(tip.level, 'tip');
  assert.ok(!ids(estimateReadiness(base, { quoteDaysLeft: 8 })).includes('quote_expiring'), '8 days → clear');
  assert.ok(!ids(estimateReadiness(base, { quoteDaysLeft: null })).includes('quote_expiring'), 'null → clear');
}
{
  const noTax = estimateReadiness({ ...base, tax_group: '', tax_percent: 0 });
  const item = noTax.items.find((i) => i.id === 'no_tax');
  assert.ok(item, 'no tax group + 0% flagged');
  assert.equal(item.level, 'warning');
  assert.equal(item.fix.step, 1);
  assert.ok(!ids(estimateReadiness(base)).includes('no_tax'), 'tax group set → clear');
  assert.ok(!ids(estimateReadiness({ ...base, tax_group: '', tax_percent: 6 })).includes('no_tax'), 'nonzero % → clear');
}
{
  const siteLine = { ...priced, module_key: 'foundation' };
  const r = estimateReadiness({ ...base, site_address: '', line_items: [siteLine] });
  const item = r.items.find((i) => i.id === 'no_site_address');
  assert.ok(item, 'site module without address flagged');
  assert.equal(item.level, 'warning');
  const vinylOnly = estimateReadiness({ ...base, site_address: '', line_items: [{ ...priced, module_key: 'vinyl' }] });
  assert.ok(!ids(vinylOnly).includes('no_site_address'), 'vinyl line does not need site address');
  assert.ok(!ids(estimateReadiness({ ...base, line_items: [siteLine] })).includes('no_site_address'), 'address set → clear');
}
{
  // Injectable unitPriceOf.
  const r = estimateReadiness({ ...base, line_items: [{ line_id: 'u', client_product_name: 'U' }] },
    { unitPriceOf: () => 55 });
  assert.ok(!ids(r).includes('no_price'), 'injected price honored');
}

// --- ordering + counts + ready -------------------------------------------------
{
  const r = estimateReadiness({
    line_items: [
      { line_id: 'w1', client_product_name: 'W', needs_reattach_review: true, customer_price_snapshot: 10, customer_quantity: 1 },
      { line_id: 'b1', client_product_name: 'B', customer_price_snapshot: 0, customer_quantity: 1 },
    ],
    pipeline_sync_pending: true,
  }, { quoteDaysLeft: 2, pricing: { quoteTotal: 0 } });
  const levels = r.items.map((i) => i.level);
  const sorted = [...levels].sort((a, b) => ({ blocker: 0, warning: 1, tip: 2 })[a] - ({ blocker: 0, warning: 1, tip: 2 })[b]);
  assert.deepEqual(levels, sorted, 'blockers → warnings → tips');
  assert.equal(levels[0], 'blocker');
  assert.equal(levels[levels.length - 1], 'tip');
  assert.deepEqual(r.counts, {
    blocker: r.items.filter((i) => i.level === 'blocker').length,
    warning: r.items.filter((i) => i.level === 'warning').length,
    tip: r.items.filter((i) => i.level === 'tip').length,
  });
  assert.equal(r.ready, false, 'blockers → not ready');
  assert.equal(r.counts.blocker > 0, true);
}
{
  const r = estimateReadiness(base, { pricing: { quoteTotal: 100 } });
  assert.equal(r.counts.blocker, 0);
  assert.equal(r.ready, true, 'clean estimate is ready');
  assert.deepEqual(r.items, [], 'no items');
}
{
  // Every item shape: fix.step present.
  const r = estimateReadiness({
    line_items: [{ customer_price_snapshot: 0, price_recalc_required: true, needs_reattach_review: true }],
    pipeline_sync_pending: true,
  }, { quoteDaysLeft: -1 });
  for (const item of r.items) {
    assert.ok(['blocker', 'warning', 'tip'].includes(item.level), `level valid: ${item.id}`);
    assert.ok([1, 2, 3].includes(item.fix?.step), `fix.step valid: ${item.id}`);
    assert.equal(typeof item.message, 'string');
    assert.ok(item.message.length > 0);
  }
}

rmSync(outPath, { force: true });
console.log('PASS estimate-readiness');
