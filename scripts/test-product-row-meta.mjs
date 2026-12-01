// X1-U7 — pins the shared estimate-product price/status chip precedence now
// that both the card row and dense table consume productRowMeta.priceMeta.
// Run: node scripts/test-product-row-meta.mjs  →  prints "PASS product-row-meta"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '.tmp-product-row-meta.mjs');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/aio/productRowMeta.js')],
  bundle: true,
  format: 'esm',
  outfile: out,
  logLevel: 'silent',
  alias: { '@': resolve(here, '../src') },
});
const { priceMeta, pendingPriceAcceptanceLabel, pendingPriceAcceptanceTitle } = await import(pathToFileURL(out).href);

const base = {
  total_snapshot: 100,
  live_total_snapshot: 100,
  customer_price_snapshot: 120,
  live_customer_price_snapshot: 120,
};
const meta = (patch) => priceMeta({ ...base, ...patch });

// detached_parts / needs_reattach_review outrank every later branch.
{
  const detached = meta({ price_state: 'detached_parts', price_recalc_required: true, live_total_snapshot: 110 });
  assert.equal(detached.label, 'Parts need reattach');
  assert.equal(detached.differs, true, 'detached still reports the underlying numeric diff');
  assert.ok(detached.className.includes('amber'));
  const review = meta({ needs_reattach_review: true, price_state: 'manual', live_customer_price_snapshot: 130 });
  assert.equal(review.label, 'Parts need reattach', 'needs_reattach_review wins over manual');
  assert.equal(review.differs, true);
  const cleanReview = meta({ needs_reattach_review: true, price_state: 'manual' });
  assert.equal(cleanReview.differs, false, 'detached branch preserves a false differs calculation');
}

// price_recalc_required outranks legacy/manual/changed/unchecked and always differs.
{
  const recalc = meta({ price_state: 'legacy_frozen', price_recalc_required: true });
  assert.equal(recalc.label, 'Price changed · recalculate Builder');
  assert.equal(recalc.differs, true);
  assert.ok(recalc.className.includes('amber'));
}

// legacy_frozen — both the clean and differs label variants.
{
  const frozen = meta({ price_state: 'legacy_frozen' });
  assert.equal(frozen.label, 'Legacy price frozen');
  assert.equal(frozen.differs, false);
  assert.ok(frozen.className.includes('slate'));
  const internalDiff = meta({ price_state: 'legacy_frozen', live_total_snapshot: 100.01 });
  assert.equal(internalDiff.label, 'Legacy price frozen · update available');
  assert.equal(internalDiff.differs, true, 'internal live/frozen diff opens the update-available variant');
  const customerDiff = meta({ price_state: 'legacy_frozen', live_customer_price_snapshot: 120.01 });
  assert.equal(customerDiff.label, 'Legacy price frozen · update available');
  assert.equal(customerDiff.differs, true, 'customer live/accepted diff opens the update-available variant');
}

// manual — both the clean and differs label variants.
{
  const manual = meta({ price_state: 'manual' });
  assert.equal(manual.label, 'Manual sell price');
  assert.equal(manual.differs, false);
  assert.ok(manual.className.includes('blue'));
  const manualDiff = meta({ price_state: 'manual', live_customer_price_snapshot: 119.98 });
  assert.equal(manualDiff.label, 'Manual sell price · Builder price differs');
  assert.equal(manualDiff.differs, true);
}

// Explicit changed, and numeric differs without a changed state, both land in
// the shared changed branch before unchecked/current.
{
  const changed = meta({ price_state: 'changed' });
  assert.equal(changed.label, 'Price changed');
  assert.equal(changed.differs, true);
  const internalDiff = meta({ live_total_snapshot: 100.01 });
  assert.equal(internalDiff.label, 'Price changed');
  assert.equal(internalDiff.differs, true, 'internal numeric diff alone means changed');
  const customerDiff = meta({ live_customer_price_snapshot: 120.01 });
  assert.equal(customerDiff.label, 'Price changed');
  assert.equal(customerDiff.differs, true, 'customer numeric diff alone means changed');
  const uncheckedButDiffers = meta({ price_state: 'unchecked', live_total_snapshot: 101 });
  assert.equal(uncheckedButDiffers.label, 'Price changed', 'differs outranks unchecked');
}

// unchecked only when nothing above fired; otherwise the fallback is current.
{
  const unchecked = meta({ price_state: 'unchecked' });
  assert.equal(unchecked.label, 'Not priced yet');
  assert.equal(unchecked.differs, false);
  assert.ok(unchecked.className.includes('gray'));
  const current = meta({ price_state: 'current' });
  assert.equal(current.label, 'Price current');
  assert.equal(current.differs, false);
  assert.ok(current.className.includes('green'));
  const missingState = meta({});
  assert.equal(missingState.label, 'Price current', 'no state + no numeric diff falls through to current');
}

// Tiny threshold boundary: exactly 0.005 is not a diff; beyond it is.
{
  assert.equal(meta({ live_total_snapshot: 100.005 }).label, 'Price current');
  assert.equal(meta({ live_total_snapshot: 100.005001 }).label, 'Price changed');
}

// The shared pending-label/title helpers used by both row presentations.
{
  assert.equal(pendingPriceAcceptanceLabel({ kind: 'builder_initial_freeze' }), 'Resume Initial Price');
  assert.equal(pendingPriceAcceptanceLabel({ kind: 'builder_quick_product_insert', source_type: 'product_clone' }), 'Resume Product Clone');
  assert.equal(pendingPriceAcceptanceLabel({ kind: 'builder_quick_product_insert', source_type: 'quick_product' }), 'Resume Quick Product');
  assert.equal(pendingPriceAcceptanceLabel({ kind: 'unknown_future_kind' }), 'Resume Price Update');
  assert.match(pendingPriceAcceptanceTitle({ kind: 'builder_product_remove' }), /Product removal/);
  assert.match(pendingPriceAcceptanceTitle({ kind: 'unknown_future_kind' }), /Update Price operation/);
}

rmSync(out, { force: true });
console.log('PASS product-row-meta');
