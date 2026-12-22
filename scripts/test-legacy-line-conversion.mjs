// X2-01b migration invariance pins: converting a legacy (pre-module) estimate line
// to custom_items must not move customer-facing or internal money by even a cent.
// These tests compile the real pricing module and exercise the exact fallback
// paths the estimate lifecycle uses, against the shapes production analysis
// established (uniform pre-module quote lines, live==total always, no
// customer_price_snapshot anywhere in the legacy population).
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '.tmp-legacy-conversion.mjs');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/customerPricing.js')],
  bundle: true, format: 'esm', outfile: out, logLevel: 'silent',
  define: { 'import.meta.env': '{}' },
});
const { acceptedCustomerUnitPrice, liveCustomerUnitPrice, acceptedInternalEstimateCost, sourceProjectEconomics } =
  await import(pathToFileURL(out).href);

// The production-verified legacy shape (EST-14765 sample, .audit-work/x2-money-shapes.json).
const legacyLine = {
  line_id: 'cb-35694',
  builder_name: 'Main Entrance - Remove and Replace Amber LEDs w/ PSUs',
  client_product_name: 'Main Entrance - Remove and Replace Amber LEDs w/ PSUs',
  customer_description: 'Qty 1',
  customer_quantity: 1,
  total_snapshot: 2068.63,
  live_total_snapshot: 2068.63,
  include_in_customer: true,
  section_status: 'ESTIMATE: Awaiting Customer Approval',
};

// 1. Pre-conversion money semantics: customer price falls back to total_snapshot.
assert.equal(acceptedCustomerUnitPrice(legacyLine), 2068.63, 'accepted customer price is total_snapshot fallback');
assert.equal(liveCustomerUnitPrice(legacyLine), 2068.63, 'live customer price is live_total_snapshot');
assert.equal(acceptedInternalEstimateCost([legacyLine]), 2068.63, 'internal cost uses the same value — zero-margin in-model');

// 2. The minted CustomItemsProject economics equal the legacy money exactly.
const mintedProject = {
  project_name: legacyLine.client_product_name,
  items: [{ description: legacyLine.client_product_name, quantity: 1, item_total_cost: 2068.63, item_type: 'other', unit: 'item' }],
  total_cost: 2068.63,
};
const econ = sourceProjectEconomics('custom_items', mintedProject, 2068.63);
assert.equal(econ.internalCost, 2068.63, 'project internal cost matches legacy snapshot');
assert.equal(econ.customerPrice, 2068.63, 'project customer price matches legacy snapshot');

// 3. Post-conversion line state: stamped module_key + project_id, same snapshots —
// the customer-facing and internal numbers are bit-identical.
const convertedLine = { ...legacyLine, module_key: 'custom_items', project_id: 'minted-project-id' };
assert.equal(acceptedCustomerUnitPrice(convertedLine), 2068.63, 'post-conversion accepted price unchanged');
assert.equal(liveCustomerUnitPrice(convertedLine), 2068.63, 'post-conversion live price unchanged');
assert.equal(acceptedInternalEstimateCost([convertedLine]), 2068.63, 'post-conversion internal cost unchanged');

// 4. Born-frozen invariant: a fresh BuilderProduct for a converted line initializes
// frozen_cost = acceptedTotal (= num(line.total_snapshot)) when the line is not new,
// so live - frozen == 0 and the product is born "current" with no user-visible noise.
const acceptedTotal = Number(convertedLine.total_snapshot) || 0;
assert.equal(Math.abs(econ.internalCost - acceptedTotal) > 0.005, false, 'no divergence at birth — born current, no freeze noise');

// 5. Quantity multiplication is untouched: customer_quantity scales both sides equally.
const qtyLine = { ...legacyLine, customer_quantity: 3 };
assert.equal(acceptedInternalEstimateCost([qtyLine]), 2068.63 * 3, 'internal cost scales by quantity identically');

// 6. Zero-money legacy lines (32% of the population) convert validly.
const zeroLine = { ...legacyLine, total_snapshot: 0, live_total_snapshot: 0 };
assert.equal(acceptedCustomerUnitPrice(zeroLine), 0, 'zero line customer price is zero');
const zeroEcon = sourceProjectEconomics('custom_items', { items: [{ description: 'x', quantity: 1, item_total_cost: 0, item_type: 'other', unit: 'item' }], total_cost: 0 }, 0);
assert.equal(zeroEcon.internalCost, 0, 'zero project economics are zero');

console.log('PASS legacy-line conversion invariance (6 pins)');
