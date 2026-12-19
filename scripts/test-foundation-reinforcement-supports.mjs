// scripts/test-foundation-reinforcement-supports.mjs
// Behavioral coverage for the support-derivation layer of
// calculateFoundationReinforcementModel (CMP-B09/B10/B11/B12): the geometry ->
// requirements derivation feeding resolveFoundationReinforcementSupports.
// Pure-model fixtures only; no I/O, no provider, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementModel.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/foundation-supports01', { recursive: true });
fs.writeFileSync('.audit-work/foundation-supports01/model.bundle.mjs', bundle.outputFiles[0].text);
const { calculateFoundationReinforcementModel } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-supports01/model.bundle.mjs')).href
);
const supportBundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementSupport.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/foundation-supports01/support.bundle.mjs', supportBundle.outputFiles[0].text);
const { resolveFoundationReinforcementSupports } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-supports01/support.bundle.mjs')).href
);
const projBundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementProjection.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/foundation-supports01/projection.bundle.mjs', projBundle.outputFiles[0].text);
const { calculateFoundationReinforcementProjection } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-supports01/projection.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// A 96x96x12 spread footing, #4 bar (0.5"), covers 3/3/3. Steel span per axis:
// 96 - 2*(3 + 0.25) = 89.5. At authored spacing 24: ceil(89.5/24)+1 = 4+1 = 5
// per axis = 25 positions. At the strictest individual ceiling 36:
// ceil(89.5/36)+1 = 3+1 = 4 per axis = 16 positions.
const footing = {
  foundation_type: 'spread_foot', length_inches: 96, width_inches: 96, depth_inches: 12,
  quantity: 1, include_rebar: true,
};
const design = (supports, mats) => ({
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports,
  spread: {
    mats: mats ?? [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }],
    inter_mat_ties: [],
  },
});
const model = (d, item = footing) => calculateFoundationReinforcementModel(item, d, {});

// --- S01 baseline: rebar off never invents supports or steel ----------------
ok('rebar off: status off, supports not_required, zero steel', () => {
  const m = model(undefined, { ...footing, include_rebar: false });
  assert.equal(m.status, 'off');
  assert.equal(m.supports.status, 'not_required');
  assert.equal(m.supports.count, 0);
  assert.equal(m.totals.total_steel_feet, 0);
});

// --- legacy modes preserved --------------------------------------------------
ok('unconfigured mode unchanged: warning, no derivation', () => {
  const m = model(design({ mode: 'unconfigured' }));
  assert.equal(m.status, 'valid');
  assert.equal(m.supports.status, 'unconfigured');
  assert.equal(m.supports.count, null);
  assert.ok(m.issues.some(i => i.code === 'reinforcement_supports_unconfigured' && i.severity === 'warning'));
});
ok('off mode still requires the explanation', () => {
  const m = model(design({ mode: 'off', reason: '' }));
  assert.equal(m.status, 'incomplete');
  assert.ok(m.issues.some(i => i.field === 'supports.reason'));
});
ok('off_explained unchanged: count zero, warning, no requirements', () => {
  const m = model(design({ mode: 'off', reason: 'mat rests on mud slab per spec' }));
  assert.equal(m.supports.status, 'off_explained');
  assert.equal(m.supports.count, 0);
  assert.ok(!m.supports.requirements);
});

// --- auto derivation ---------------------------------------------------------
ok('auto mode derives a modeled requirement for the single mat', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  assert.equal(m.status, 'valid');
  assert.equal(m.supports.status, 'modeled');
  assert.equal(m.supports.mode, 'auto');
  assert.equal(m.supports.requirements.length, 1);
  const req = m.supports.requirements[0];
  assert.equal(req.mat_id, 'm1');
  assert.equal(req.required_height_inches, 3);
  assert.equal(req.count, 25);
  assert.equal(m.supports.count, 25);
  assert.equal(m.supports.per_instance_count, 25);
});
ok('auto positions form a steel-region grid inclusive of both edges', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  const { positions, footprint } = m.supports.requirements[0];
  assert.equal(positions.length, 25);
  const xs = [...new Set(positions.map(p => p.x))].sort((a, b) => a - b);
  const zs = [...new Set(positions.map(p => p.z))].sort((a, b) => a - b);
  assert.equal(xs.length, 5);
  assert.equal(zs.length, 5);
  assert.equal(xs[0], 3.25);
  assert.equal(xs[xs.length - 1], 96 - 3.25);
  assert.equal(footprint.kind, 'spread_foot');
  assert.equal(footprint.length_inches, 96);
  assert.equal(footprint.width_inches, 96);
  assert.equal(footprint.edge_inches, 3.25);
});
ok('auto without authored spacing uses the strictest applicable individual ceiling', () => {
  const m = model(design({ mode: 'auto' }));
  const req = m.supports.requirements[0];
  // 36" individual-chair ceiling: ceil(89.5/36)+1 = 4 per axis = 16.
  assert.equal(req.count, 16);
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_spacing_derived' && i.severity === 'warning'));
});
ok('authored spacing tighter than ceiling derives no excess advisory', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  assert.ok(!m.issues.some(i => i.code === 'reinforcement_support_spacing_exceeds_ceiling'));
});
ok('authored spacing beyond the ceiling keeps the existing advisory', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 48 }));
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_spacing_exceeds_ceiling' && i.severity === 'warning'));
});

// --- multi-mat derivation ----------------------------------------------------
ok('two mats derive one requirement each with bottom-resting heights', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }, [
    { id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 },
    { id: 'm2', bearing_elevation_inches: 8, max_spacing_x_inches: 12, max_spacing_z_inches: 12 },
  ]));
  assert.equal(m.status, 'valid');
  assert.equal(m.supports.requirements.length, 2);
  const lower = m.supports.requirements.find(r => r.mat_id === 'm1');
  const upper = m.supports.requirements.find(r => r.mat_id === 'm2');
  assert.equal(lower.required_height_inches, 3);
  assert.equal(upper.required_height_inches, 8);
  assert.equal(m.supports.count, lower.count + upper.count);
});

// --- manual mode -------------------------------------------------------------
ok('manual mode with authored spacing derives the grid at that spacing', () => {
  const m = model(design({ mode: 'manual', spacing_inches: 24 }));
  assert.equal(m.supports.status, 'modeled');
  assert.equal(m.supports.mode, 'manual');
  assert.equal(m.supports.requirements[0].count, 25);
});
ok('manual mode without spacing or placements is an error, never a silent default', () => {
  const m = model(design({ mode: 'manual' }));
  assert.equal(m.supports.status, 'unconfigured');
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_spacing_required' && i.severity === 'error'));
});
ok('manual spacing of zero or negative is invalid', () => {
  const m = model(design({ mode: 'manual', spacing_inches: 0 }));
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_spacing_invalid' || i.code === 'reinforcement_support_spacing_required'));
});

// --- explicit placements -----------------------------------------------------
ok('explicit placements are used verbatim and counted once', () => {
  const m = model(design({
    mode: 'manual',
    placements: [
      { mat_id: 'm1', x_inches: 12, z_inches: 12 },
      { mat_id: 'm1', x_inches: 48, z_inches: 48 },
      { mat_id: 'm1', x_inches: 84, z_inches: 84 },
    ],
  }));
  assert.equal(m.supports.status, 'modeled');
  const req = m.supports.requirements[0];
  assert.equal(req.count, 3);
  assert.equal(req.positions.length, 3);
  assert.deepEqual(req.positions[0], { x: 12, z: 12 });
  assert.equal(req.footprint.edge_inches, 12);
});
ok('exact duplicate placements dedupe with a warning, counted once', () => {
  const m = model(design({
    mode: 'manual',
    placements: [
      { mat_id: 'm1', x_inches: 12, z_inches: 12 },
      { mat_id: 'm1', x_inches: 12, z_inches: 12 },
    ],
  }));
  const req = m.supports.requirements[0];
  assert.equal(req.count, 1);
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_placement_duplicate' && i.severity === 'warning'));
});
ok('placement outside the concrete footprint is an error', () => {
  const m = model(design({
    mode: 'manual',
    placements: [{ mat_id: 'm1', x_inches: 200, z_inches: 12 }],
  }));
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_placement_invalid' && i.severity === 'error'));
});
ok('placement for an unknown mat is an error', () => {
  const m = model(design({
    mode: 'manual',
    placements: [{ mat_id: 'nope', x_inches: 12, z_inches: 12 }],
  }));
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_placement_invalid' && i.severity === 'error'));
});
ok('authored per-mat count rows without placements warn as unsupported in this version', () => {
  const m = model(design({
    mode: 'manual', spacing_inches: 24,
    mats: [{ mat_id: 'm1', count: 10 }],
  }));
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_mat_count_ignored' && i.severity === 'warning'));
});

// --- pillar honesty ----------------------------------------------------------
ok('pillar with auto supports reports unmodeled honestly, never invents a grid', () => {
  const pillar = {
    foundation_type: 'pillar', diameter: 24, depth_inches: 48, quantity: 1, include_rebar: true,
  };
  const d = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto' },
    pillar: {
      longitudinal: { count: 4, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 45 },
      hoops: [],
    },
  };
  const m = model(d, pillar);
  assert.equal(m.supports.status, 'unconfigured');
  assert.ok(m.issues.some(i => i.code === 'reinforcement_support_pillar_unmodeled' && i.severity === 'warning'));
});

// --- instance multiplication stays in the resolver contract ------------------
ok('quantity instances do not multiply per-instance requirement counts', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }), { ...footing, quantity: 3 });
  assert.equal(m.supports.count, 25);
  assert.equal(m.supports.per_instance_count, 25);
  assert.equal(m.instanceCount, 3);
});

// --- end-to-end: modeled requirements feed the catalog economics engine ------
// A compatible catalog row: 3-in nominal chair, pack of 20, $1.50/unit,
// footprint 2x2, compatible with #4 bars, general usage.
const chair3 = {
  id: 'sup1', material_type: 'rebar_support', material_name: '3in individual chair',
  rebar_support_kind: 'chair', rebar_support_height_inches: 3,
  rebar_support_footprint_length_inches: 2, rebar_support_footprint_width_inches: 2,
  rebar_support_pack_size: 20, cost_per_unit: 1.5,
  rebar_support_compatible_bar_sizes: ['#4'],
};
const rebarRow = { id: 'rebar1', material_type: 'rebar', rebar_size: '#4' };
const rebarMaterial = { kind: 'catalog', inventory_id: 'rebar1' };
const laborBasis = { labor_rate_per_hour: 65, labor_hours_per_support: 0.05 };
const resolve = (m, inventory, basis = laborBasis, material = rebarMaterial) =>
  resolveFoundationReinforcementSupports({ item: footing, design: design({ mode: 'auto', spacing_inches: 24 }), model: m, material, inventory, basis });

ok('end-to-end: modeled requirement + compatible catalog resolves exact pack/labor math', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }), { ...footing, quantity: 2 });
  assert.equal(m.supports.status, 'modeled');
  const r = resolve(m, [chair3, rebarRow]);
  assert.equal(r.status, 'resolved');
  // 25 per instance x 2 instances = 50 units; pack 20 -> 3 packs = 60 purchased.
  assert.equal(r.amounts.support_count, 50);
  assert.equal(r.amounts.support_packs, 3);
  assert.equal(r.amounts.support_purchased_units, 60);
  assert.equal(r.amounts.support_material_cost, 90);
  // labor: 50 x 0.05h = 2.5h x $65 = $162.50.
  assert.equal(r.amounts.support_labor_hours, 2.5);
  assert.equal(r.amounts.support_labor_cost, 162.5);
  assert.equal(r.amounts.support_cost, 252.5);
  assert.equal(r.selections[0].compatibility, 'verified');
});
ok('S05: no catalog row at the required height is an honest no_compatible, never a fictitious fit', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  const wrongHeight = { ...chair3, id: 'sup2', rebar_support_height_inches: 5 };
  const r = resolve(m, [wrongHeight, rebarRow]);
  assert.equal(r.status, 'unresolved');
  assert.equal(r.selections.length, 0);
  assert.ok(r.issues.some(i => i.code === 'reinforcement_support_no_compatible'));
  assert.equal(r.amounts.support_cost, 0);
});
ok('footprint exceeding the placement clearance is incompatible', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  // Placement inset is 3.25; a 8x8 footprint (half 4) provably does not fit.
  const bigFoot = { ...chair3, id: 'sup3', rebar_support_footprint_length_inches: 8, rebar_support_footprint_width_inches: 8 };
  const r = resolve(m, [bigFoot, rebarRow]);
  assert.equal(r.status, 'unresolved');
  assert.ok(r.issues.some(i => i.code === 'reinforcement_support_no_compatible'));
});
ok('bar size outside the compatible list is incompatible', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  const wrongBar = { ...chair3, id: 'sup4', rebar_support_compatible_bar_sizes: ['#6'] };
  const r = resolve(m, [wrongBar, rebarRow]);
  assert.equal(r.status, 'unresolved');
  assert.ok(r.issues.some(i => i.code === 'reinforcement_support_no_compatible'));
});
ok('unpriced compatible support resolves quantities but never a silent zero cost', () => {
  const m = model(design({ mode: 'auto', spacing_inches: 24 }));
  const noCost = { ...chair3, id: 'sup5', cost_per_unit: null };
  const r = resolve(m, [noCost, rebarRow]);
  assert.equal(r.status, 'unresolved');
  assert.equal(r.selections.length, 1);
  assert.ok(r.issues.some(i => i.code === 'reinforcement_support_cost_unknown'));
});


// --- full projection-chain integration --------------------------------------
// The seam the estimate apply path consumes: model + basis + supports + cut
// schedule + steel pricing composed. Exact-money fixture: 96x96x12 footing,
// one mat at bearing 3, spacing 12x12 -> 9+9 bars of 90in = 135ft of steel,
// 81 mat crossings; supports auto at 24 -> 25 chairs.
const projRebar = {
  id: 'rebar1', material_type: 'rebar', material_name: '#4 grade 60', unit: 'ft',
  cost_per_unit: 0.42, rebar_diameter_inches: 0.5, rebar_weight_lb_per_ft: 0.668, rebar_size: '#4',
  rebar_stock_lengths_inches: [240],
};
const projSettings = {
  foundation_main_labor_rate: 60, foundation_rebar_time_linear_ft: 0.02,
  foundation_rebar_time_cross_section: 0.05, foundation_rebar_support_time_each: 0.05,
};
const projection = (designSupports, inv, settings = projSettings, extra = {}) => calculateFoundationReinforcementProjection({
  item: footing, design: design(designSupports), material: { kind: 'catalog', inventory_id: 'rebar1' },
  inventory: inv, settings, ...extra,
});

ok('projection: fully-resolved chain prices exact steel and applies cleanly', () => {
  const p = projection({ mode: 'auto', spacing_inches: 24 }, [chair3, projRebar]);
  assert.equal(p.model.status, 'valid');
  assert.equal(p.model.totals.total_steel_feet, 135);
  assert.equal(p.model.totals.mat_crossings, 81);
  assert.equal(p.supports.status, 'resolved');
  assert.equal(p.cutSchedule.issues.filter(i => i.severity === 'error').length, 0);
  assert.ok(!p.issues.some(i => i.severity === 'error'));
  // steel: 135ft x $0.42 = $56.70 material; hours 135x0.02 + 81x0.05 = 6.75h x $60 = $405.
  const cents = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
  cents(p.steel.amounts.material_cost, 56.7);
  cents(p.steel.amounts.labor_hours, 6.75);
  cents(p.steel.amounts.labor_cost, 405);
  cents(p.steel.amounts.steel_cost, 461.7);
  cents(p.steel.amounts.priced_weight_lbs, 135 * 0.668);
  // supports: 25 units -> 2 packs of 20 -> 40 purchased x $1.50 = $60; labor 25x0.05=1.25h x $60 = $75.
  assert.equal(p.supports.amounts.support_count, 25);
  assert.equal(p.supports.amounts.support_purchased_units, 40);
  cents(p.supports.amounts.support_material_cost, 60);
  cents(p.supports.amounts.support_labor_cost, 75);
  cents(p.supports.amounts.support_cost, 135);
  assert.equal(p.canApplyToEstimate, true);
});
ok('projection: aggregate quantity override reprices steel exactly', () => {
  const p = projection({ mode: 'auto', spacing_inches: 24 }, [chair3, projRebar], projSettings, { quantityOverride: 200 });
  assert.equal(p.steel.amounts.material_cost, 84);
  // labor follows the priced feet, not the geometry: 200x0.02 + 81x0.05 = 8.05h x $60.
  // internal cost math is full-precision (money() rounds at the invoice seam).
  assert.ok(Math.abs(p.steel.amounts.labor_cost - 483) < 1e-9);
  assert.ok(Math.abs(p.steel.amounts.steel_cost - 567) < 1e-9);
});
ok('projection: unresolved supports hold the item back from apply', () => {
  const p = projection({ mode: 'auto', spacing_inches: 24 }, [projRebar]);
  assert.equal(p.supports.status, 'unresolved');
  assert.equal(p.canApplyToEstimate, false);
  assert.ok(p.issues.some(i => i.scope === 'pricing' && i.code === 'reinforcement_support_cost_unknown' && i.severity === 'warning'));
});
ok('projection: unconfigured supports hold apply but still price steel-only honestly', () => {
  const p = projection({ mode: 'unconfigured' }, [chair3, projRebar]);
  assert.equal(p.supports.status, 'unconfigured');
  assert.equal(p.steel.steelPriceAvailable, true);
  assert.equal(p.canApplyToEstimate, false);
});
ok('projection: zero catalog steel rate without override never confirms as free', () => {
  const free = { ...projRebar, cost_per_unit: 0 };
  const p = projection({ mode: 'auto', spacing_inches: 24 }, [chair3, free]);
  assert.ok(p.issues.some(i => i.code === 'reinforcement_zero_catalog_rate_unconfirmed'));
  assert.equal(p.canApplyToEstimate, false);
});
ok('projection: cut schedule holds cuts provably longer than every stock', () => {
  const short = { ...projRebar, rebar_stock_lengths_inches: [60] };
  const p = projection({ mode: 'auto', spacing_inches: 24 }, [chair3, short]);
  assert.ok(p.issues.some(i => i.scope === 'cut_schedule' && i.code === 'reinforcement_cut_exceeds_stock'));
  assert.equal(p.canApplyToEstimate, false);
});

console.log(`foundation-reinforcement-supports passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
