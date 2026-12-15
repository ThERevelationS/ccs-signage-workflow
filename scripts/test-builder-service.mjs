import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '.tmp-builder-service.mjs');
const stub = resolve(here, '.tmp-builder-service-sdk.mjs');
writeFileSync(stub, 'export const base44 = { entities: new Proxy({}, { get: () => new Proxy({}, { get: () => async () => [] }) }) }; export const isRetryableFunction = () => false;');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/builder/builderService.js')],
  bundle: true, format: 'esm', outfile: out, logLevel: 'silent',
  define: { 'import.meta.env': '{}' },
  alias: { '@/api/base44Client': stub },
});
globalThis.window = { location: { href: 'http://test.local' }, addEventListener() {}, removeEventListener() {}, history: { replaceState() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
globalThis.document = { title: '', createElement: () => ({}), querySelector: () => null };
globalThis.localStorage = window.localStorage;
const { sourceProjectTotal, estimatePricingFields } = await import(pathToFileURL(out).href);

// Module-total-field path: vinyl/cnc/etc. read record.total_cost.
assert.equal(sourceProjectTotal({ module_key: 'vinyl' }, { total_cost: 900 }), 900);
assert.equal(sourceProjectTotal({ module_key: 'cnc' }, { total_cost: '450' }), 450);

// Painting sums its three cost fields.
assert.equal(
  sourceProjectTotal({ module_key: 'painting' }, { total_paint_mask_cost: 100, total_liquid_paint_and_supplies_cost: 200, total_labor_cost: 150 }),
  450, 'painting 3-field sum');

// Foundation prefers grand_total, then the known-field sum.
assert.equal(sourceProjectTotal({ module_key: 'foundation' }, { grand_total: 5000 }), 5000);
assert.equal(
  sourceProjectTotal({ module_key: 'foundation' }, { total_concrete_cost: 100, total_labor_cost: 50 }),
  150, 'foundation falls back to field sum');

// Unknown/other modules read total_cost, else line snapshot.
assert.equal(sourceProjectTotal({ module_key: 'other' }, { total_cost: 77 }), 77);
assert.equal(sourceProjectTotal({ module_key: 'other' }, {}), 0);
assert.equal(
  sourceProjectTotal({ module_key: 'other', total_snapshot: 321 }, {}),
  321, 'line snapshot fallback');

// Missing record -> live snapshot, else total_snapshot.
assert.equal(sourceProjectTotal({ module_key: 'vinyl', live_total_snapshot: 88 }, null), 88);
assert.equal(sourceProjectTotal({ module_key: 'vinyl', total_snapshot: 66 }, null), 66);
assert.equal(sourceProjectTotal({ module_key: 'vinyl' }, null), 0);

// estimatePricingFields derives quote_total through the real pricing waterfall
// and total_cost from accepted internal cost — the same math the Estimate
// workspace writes on a full save, now carried atomically on Builder saves.
{
  const estimate = {
    line_items: [
      { line_id: "a", total_snapshot: 80, customer_price_snapshot: 100, customer_quantity: 2 },
      { line_id: "b", total_snapshot: 50 },
    ],
    tax_percent: 10,
  };
  const fields = estimatePricingFields(estimate, estimate.line_items);
  assert.equal(fields.total_cost, 210, "internal cost: 80x2 + 50x1");
  assert.equal(fields.quote_total, 275, "quote: (100x2 + 50x1) + 10% tax");
  const discounted = estimatePricingFields(
    { ...estimate, discount_percent: 10, round_quote_total: true }, estimate.line_items);
  assert.equal(discounted.quote_total, 248, "250 - 10% = 225, +10% tax = 247.5, rounded 248");
  assert.equal(estimatePricingFields({ line_items: [] }, []).quote_total, 0, "empty lines price to zero");
  // Quantity zero prices nothing but never throws.
  const zeroQty = estimatePricingFields({ line_items: [{ total_snapshot: 80, customer_quantity: 0 }] },
    [{ total_snapshot: 80, customer_quantity: 0 }]);
  assert.equal(zeroQty.quote_total, 0);
}

console.log('PASS builder service totals and quote derivation');
rmSync(out, { force: true });
rmSync(stub, { force: true });
process.exit(0);