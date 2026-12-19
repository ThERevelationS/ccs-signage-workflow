// scripts/test-foundation-reinforcement-cost.mjs
// Behavioral suite for foundationReinforcementCost + the projection composer —
// the steel-money gate. This module decides whether v2 reinforcement money
// can apply to an estimate at all: fail-closed on invalid models, exact
// rate validation (explicit zero legal, missing never), cut-schedule
// reconciliation within epsilon, and the canApplyToEstimate tri-conjunct
// (supports resolved AND weight known AND connections verified).
// engineeringApproved is pinned false — no calculated number is ever an
// engineering approval.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const build = async (entry, out) => {
  const bundle = await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false,
    loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
  });
  fs.mkdirSync('.audit-work/rcost', { recursive: true });
  fs.writeFileSync(`.audit-work/rcost/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/rcost/${out}`)).href);
};
const costMod = await build('src/components/estimator/foundation/foundationReinforcementCost.js', 'cost.bundle.mjs');
const modelMod = await build('src/components/estimator/foundation/foundationReinforcementModel.js', 'model.bundle.mjs');
const { priceFoundationReinforcementModel } = costMod;
const { calculateFoundationReinforcementModel } = modelMod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const codes = (issues) => issues.map((i) => i.code);

// 96x96x12 spread footing, #4 bar — the proven valid fixture shape.
const footing = {
  foundation_type: 'spread_foot', length_inches: 96, width_inches: 96, depth_inches: 12,
  quantity: 1, include_rebar: true,
};
const design = () => ({
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'off', reason: 'mat rests on mud slab per spec' },
  spread: {
    mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }],
    inter_mat_ties: [],
  },
});
const freshModel = () => calculateFoundationReinforcementModel(footing, design(), {});
const fullBasis = () => ({
  unit: 'ft', cost_per_ft: 0.5, labor_rate_per_hour: 65,
  labor_hours_per_ft: 0.01, labor_hours_per_connection: 0.02,
  bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668,
});

// ─── fail-closed gates ──────────────────────────────────────────────────────
ok('RC1 a malformed model can never price', () => {
  for (const bad of [null, {}, { version: 1 }, { version: 2, status: 'invalid' }]) {
    const r = priceFoundationReinforcementModel(bad, fullBasis());
    assert.equal(r.steelPriceAvailable, false, 'unavailable');
    assert.equal(r.amounts, null, 'no fabricated amounts');
    assert.ok(codes(r.issues).includes('reinforcement_model_unavailable'));
  }
});
ok('RC2 a valid clean model prices exactly — hand-verified arithmetic', () => {
  const model = freshModel();
  assert.equal(model.status, 'valid', 'fixture produces a valid model');
  const r = priceFoundationReinforcementModel(model, fullBasis());
  assert.equal(r.steelPriceAvailable, true, `errors: ${codes(r.issues).join(',')}`);
  const feet = model.totals.total_steel_feet;
  const connections = model.totals.mat_crossings + model.totals.hoop_bar_crossings + model.totals.tie_ends;
  const expectedMaterial = feet * 0.5;
  const expectedHours = feet * 0.01 + connections * 0.02;
  assert.ok(Math.abs(r.amounts.material_cost - expectedMaterial) < 1e-9, 'material = feet × rate');
  assert.ok(Math.abs(r.amounts.labor_hours - expectedHours) < 1e-9, 'hours = linear + per-connection');
  assert.ok(Math.abs(r.amounts.steel_cost - (expectedMaterial + expectedHours * 65)) < 1e-9, 'steel = material + labor');
  assert.equal(r.amounts.geometry_feet, feet, 'geometry is never the priced basis when no override');
  assert.equal(r.engineeringApproved, false, 'a calculated number is never an engineering approval');
});
ok('RC3 missing rates error per-field — explicit zero is legal', () => {
  const r = priceFoundationReinforcementModel(freshModel(), { unit: 'ft', bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668 });
  assert.equal(r.steelPriceAvailable, false);
  assert.ok(codes(r.issues).includes('reinforcement_cost_input_invalid'), 'absent rates are not zero rates');
  const zeroed = priceFoundationReinforcementModel(freshModel(), { ...fullBasis(), cost_per_ft: 0, labor_rate_per_hour: 0 });
  assert.equal(zeroed.steelPriceAvailable, true, 'documented: zero is an allowed explicit rate');
  assert.equal(zeroed.amounts.steel_cost, 0, 'and prices honestly to zero');
});
ok('RC4 the pricing unit must be per-foot — anything else refuses', () => {
  const r = priceFoundationReinforcementModel(freshModel(), { ...fullBasis(), unit: 'm' });
  assert.equal(r.steelPriceAvailable, false);
  assert.ok(codes(r.issues).includes('reinforcement_cost_unit_invalid'));
});
ok('RC5 cut-schedule reconciliation: mismatched groups never price', () => {
  const model = freshModel();
  // Corrupt one group's cut length — schedule no longer sums to totals.
  const corrupted = { ...model, groups: model.groups.map((g, i) => (i === 0 ? { ...g, cut_length_inches: g.cut_length_inches * 2 } : g)) };
  const r = priceFoundationReinforcementModel(corrupted, fullBasis());
  assert.equal(r.steelPriceAvailable, false);
  assert.ok(codes(r.issues).includes('reinforcement_cost_schedule_mismatch'), 'totals-vs-schedule reconciliation is exact');
});
ok('RC6 bar-diameter mismatch between geometry and priced material is caught', () => {
  const r = priceFoundationReinforcementModel(freshModel(), { ...fullBasis(), bar_diameter_inches: 0.625 });
  assert.equal(r.steelPriceAvailable, false);
  assert.ok(codes(r.issues).includes('reinforcement_material_diameter_mismatch'),
    'pricing #5 money against #4 geometry is exactly the laundering this gate exists to prevent');
});

// ─── off-model semantics ────────────────────────────────────────────────────
ok('RC7 a clean off-model prices to honest zero — priced steel in one is invalid', () => {
  const offModel = calculateFoundationReinforcementModel({ ...footing, include_rebar: false }, design(), {});
  assert.equal(offModel.status, 'off');
  const r = priceFoundationReinforcementModel(offModel, fullBasis());
  assert.equal(r.steelPriceAvailable, true);
  assert.equal(r.amounts.steel_cost, 0);
  const corrupted = { ...offModel, totals: { ...offModel.totals, total_steel_feet: 10 } };
  const bad = priceFoundationReinforcementModel(corrupted, fullBasis());
  assert.equal(bad.steelPriceAvailable, false, 'a disabled model containing steel is contradictory');
});

// ─── quantity override + weight ─────────────────────────────────────────────
ok('RC8 a quantity override re-prices exactly and discloses the difference', () => {
  const model = freshModel();
  const feet = model.totals.total_steel_feet;
  const r = priceFoundationReinforcementModel(model, { ...fullBasis(), quantity_override_ft: feet * 2 });
  assert.ok(Math.abs(r.amounts.priced_feet - feet * 2) < 1e-9, 'the override is the priced basis');
  assert.ok(Math.abs(r.amounts.material_cost - feet * 2 * 0.5) < 1e-9);
  assert.ok(r.issues.some((i) => i.code === 'reinforcement_priced_quantity_differs' && i.severity === 'warning'),
    'the override is disclosed, never silent');
  const bad = priceFoundationReinforcementModel(model, { ...fullBasis(), quantity_override_ft: -5 });
  assert.equal(bad.steelPriceAvailable, false, 'a negative override is held');
});
ok('RC9 unknown weight is a warning — never a silent zero — and gates application', () => {
  const r = priceFoundationReinforcementModel(freshModel(), { ...fullBasis(), weight_lb_per_ft: null });
  assert.ok(r.issues.some((i) => i.code === 'reinforcement_weight_unknown' && i.severity === 'warning'));
  assert.equal(r.amounts.priced_weight_lbs, null, 'unknown is null, not zero');
  assert.equal(r.canApplyToEstimate, false, 'unknown weight blocks estimate application');
});

// ─── canApplyToEstimate tri-conjunct ────────────────────────────────────────
ok('RC10 fully-resolved inputs allow application; unresolved supports block it', () => {
  const model = freshModel(); // supports: off_explained → supportsReady
  const r = priceFoundationReinforcementModel(model, fullBasis());
  assert.equal(r.canApplyToEstimate, true, `blockers: ${r.issues.filter((i) => i.severity !== 'pass').map((i) => i.code).join(',')}`);
  // Auto-modeled supports without a resolution can never apply — steel-only
  // money must not silently replace the estimate while support cost is unknown.
  const autoDesign = () => ({
    ...design(),
    supports: { mode: 'auto', spacing_inches: 24 },
  });
  const autoModel = calculateFoundationReinforcementModel(footing, autoDesign(), {});
  assert.equal(autoModel.supports.status, 'modeled', 'auto derives a modeled support set');
  const unres = priceFoundationReinforcementModel(autoModel, fullBasis());
  assert.equal(unres.canApplyToEstimate, false);
  assert.ok(codes(unres.issues).includes('reinforcement_support_cost_unknown'));
  const res = priceFoundationReinforcementModel(autoModel, fullBasis(), { status: 'resolved' });
  assert.equal(res.canApplyToEstimate, true, 'a resolved support economics result unblocks application');
});

console.log(`foundation-reinforcement-cost passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
