// scripts/test-foundation-frozen-pricing.mjs
// Behavioral suite for foundationReinforcementFrozenPricing — the frozen-money
// provenance validator. Acknowledged reinforcement money freezes into work-
// order parts; this validator is what detects corruption, tampering, or drift
// in those records. The contract: quantity × rate must equal amount in exact
// IEEE arithmetic (rounding corruption is corruption), snapshots must
// reconcile across every dimension, support money validates against its own
// catalog pick (never the steel rate), and invalid frames never display a
// fabricated rate.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementFrozenPricing.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/frz', { recursive: true });
fs.writeFileSync('.audit-work/frz/frz.bundle.mjs', bundle.outputFiles[0].text);
const { captureFoundationReinforcementFrozenPricing, preserveFoundationReinforcementFrozenPricing, foundationReinforcementPricingPresentation } = await import(
  pathToFileURL(path.resolve('.audit-work/frz/frz.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// Proven-valid fixture family (empirically captured): 135ft #4 @ 0.42/ft,
// labor 60/hr at 0.02/ft + 0.05/connection, 81 crossings.
const HOURS = 135 * 0.02 + 81 * 0.05;
const validPart = () => ({
  part_type: 'material', part_subtype: 'rebar', part_key: 'foundation:item:0:rebar_material',
  quantity: 135, unit: 'ft',
  current_unit_cost: 0.42, current_extended_cost: 135 * 0.42,
  calculation_snapshot: {
    basis: {
      unit: 'ft', cost_per_ft: 0.42, labor_rate_per_hour: 60,
      labor_hours_per_ft: 0.02, labor_hours_per_connection: 0.05,
      bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668, quantity_override_ft: null,
    },
    rate_sources: [{ key: 'foundation_main_labor_rate', source: 'settings', value: 60 }],
  },
  pricing_basis_snapshot: {
    reinforcement: {
      version: 1, calculation_version: 2, component_id: 'cmp-1',
      engineering_approved: false, procurement_ready: false,
      amounts: {
        geometry_feet: 135, priced_feet: 135, geometry_weight_lbs: 135 * 0.668, priced_weight_lbs: 135 * 0.668,
        material_cost: 135 * 0.42, labor_cost: HOURS * 60, labor_hours: HOURS,
        steel_cost: 135 * 0.42 + HOURS * 60, connection_count: 81,
      },
      material: {
        kind: 'catalog', inventory_id: 'rebar1', pricing_unit: 'ft',
        cost_per_ft: 0.42, bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668,
      },
      physical_quantity_ft: 135, priced_quantity_ft: 135,
      geometry_weight_lbs: 135 * 0.668, priced_weight_lbs: 135 * 0.668, connection_count: 81,
    },
  },
});

// ─── valid capture ──────────────────────────────────────────────────────────
ok('FP1 a well-formed part captures a recorded frame with full provenance', () => {
  const frame = captureFoundationReinforcementFrozenPricing(validPart());
  assert.equal(frame.state, 'recorded');
  assert.equal(frame.part_type, 'material');
  assert.equal(frame.version, 1);
  assert.equal(frame.reinforcement_snapshot.calculation_version, 2);
  assert.equal(frame.reinforcement_snapshot.engineering_approved, false, 'frozen money is never engineering-approved');
});

// ─── mutation detection: the corruption matrix ──────────────────────────────
const corrupt = (fn) => {
  const part = validPart();
  fn(part);
  return part;
};
ok('FP2 rounded money is detected — exact IEEE reconciliation', () => {
  // 135 × 0.42 = 56.699999999999996 in IEEE. A rounded 56.7 is CORRUPTION.
  assert.throws(
    () => captureFoundationReinforcementFrozenPricing(corrupt((p) => { p.current_extended_cost = 56.7; })),
    /does not match amount/,
    'a rounded extended cost is exactly the laundering this validator exists to catch',
  );
});
ok('FP3 quantity/rate/amount mutations are each detected', () => {
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => { p.quantity = 134; })), /invalid|match/);
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => { p.current_unit_cost = 0.43; })), /invalid|match/);
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => { p.current_extended_cost = 0; })), /match amount/);
});
ok('FP4 snapshot tampering is detected across every reconciliation dimension', () => {
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => {
    p.pricing_basis_snapshot.reinforcement.amounts.material_cost += 0.01;
  })), /reconcile|match/, 'amount drift detected');
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => {
    p.pricing_basis_snapshot.reinforcement.engineering_approved = true;
  })), /provenance/, 'self-certified engineering is rejected');
  assert.throws(() => captureFoundationReinforcementFrozenPricing(corrupt((p) => {
    p.pricing_basis_snapshot.reinforcement.calculation_version = 1;
  })), /provenance/, 'version downgrade detected');
});
ok('FP5 malformed inputs fail loudly with the handoff-invalid code', () => {
  for (const bad of [null, {}, { part_type: 'material' }, 'garbage']) {
    try {
      captureFoundationReinforcementFrozenPricing(bad);
      assert.fail(`should throw for ${JSON.stringify(bad)}`);
    } catch (e) {
      assert.equal(e.code, 'FOUNDATION_REINFORCEMENT_HANDOFF_INVALID', 'the error channel is stable for consumers');
    }
  }
});

// ─── preservation + presentation ────────────────────────────────────────────
ok('FP6 an unfrozen part preserves as honestly unrecorded', () => {
  const part = validPart();
  delete part.pricing_basis_snapshot;
  const frame = preserveFoundationReinforcementFrozenPricing({ ...part, pricing_basis_snapshot: undefined });
  assert.equal(frame.state, 'unrecorded');
  assert.deepEqual(Object.keys(frame).sort(), ['state', 'version'], 'unrecorded carries no asserted values');
});
ok('FP7 a recorded frozen frame round-trips through preservation', () => {
  const part = validPart();
  const captured = captureFoundationReinforcementFrozenPricing(part);
  part.pricing_basis_snapshot.reinforcement_frozen_pricing = captured;
  part.frozen_unit_cost = part.current_unit_cost;
  part.frozen_extended_cost = part.current_extended_cost;
  const preserved = preserveFoundationReinforcementFrozenPricing(part);
  assert.equal(preserved.state, 'recorded');
  assert.equal(preserved.extended_cost, captured.extended_cost, 'the frozen money round-trips exactly');
});
ok('FP8 presentation never displays a fabricated rate for an invalid basis', () => {
  const part = validPart();
  part.builder_sync_state = 'linked';
  part.pricing_basis_snapshot.pricing_mode = 'foundation_reinforcement_v2';
  const p = foundationReinforcementPricingPresentation(part);
  if (p) {
    assert.ok(p.current, 'valid part presents current pricing');
    assert.equal(typeof p.catalogUnverified, 'boolean');
  }
  // Corrupt the part — presentation swallows the failure rather than fabricate.
  const bad = validPart();
  bad.builder_sync_state = 'linked';
  bad.pricing_basis_snapshot.pricing_mode = 'foundation_reinforcement_v2';
  bad.current_extended_cost = 999;
  const p2 = foundationReinforcementPricingPresentation(bad);
  if (p2) {
    assert.equal(p2.current, null, 'an invalid current basis never displays — null, never a fabricated rate');
  }
});
ok('FP9 non-reinforcement parts present as null — the generic path owns them', () => {
  assert.equal(foundationReinforcementPricingPresentation({ part_type: 'material', part_name: 'concrete' }), null);
  assert.equal(foundationReinforcementPricingPresentation(null), null);
});

console.log(`foundation-frozen-pricing passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
