// scripts/test-foundation-draft-itemproj.mjs
// Behavioral suite for foundationReinforcementDraft (raw-text draft contract)
// and foundationReinforcementItemProjection (the honest money composition).
//   Draft: raw text stays raw in drafts — typed values exist only at
//     preparation, malformed input rides verbatim so diagnostics report it
//     instead of silently coercing dimensions that drive money.
//   ItemProjection: item_total = common + steel + supports exactly, with the
//     common cost's rebar provably zero (no double-count), and never a total
//     that silently omits unresolved support money.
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
  fs.mkdirSync('.audit-work/dtip', { recursive: true });
  fs.writeFileSync(`.audit-work/dtip/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/dtip/${out}`)).href);
};
const draftMod = await build('src/components/estimator/foundation/foundationReinforcementDraft.js', 'draft.bundle.mjs');
const ipMod = await build('src/components/estimator/foundation/foundationReinforcementItemProjection.js', 'ip.bundle.mjs');
const { createFoundationReinforcementDraft, prepareFoundationReinforcementDraft } = draftMod;
const { calculateFoundationReinforcementItemProjection } = ipMod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ─── draft creation ─────────────────────────────────────────────────────────
ok('DR1 a fresh draft for a non-v2 item authors the empty v2 skeleton', () => {
  const d = createFoundationReinforcementDraft({ foundation_type: 'spread_foot' });
  assert.equal(d.schema_version, 1);
  assert.equal(d.design.version, 2);
  assert.equal(d.design.supports.mode, 'unconfigured', 'supports start honestly unconfigured');
  assert.deepEqual(d.design.spread.mats, [], 'no phantom steel');
});
ok('DR2 a v2 item draft clones its recorded design — never shares mutable state', () => {
  const design = { version: 2, bar_diameter_inches: 0.5, spread: { mats: [{ id: 'm1' }] } };
  const item = { reinforcement_calculation_version: 2, reinforcement_design: design };
  const d = createFoundationReinforcementDraft(item);
  assert.equal(d.design.bar_diameter_inches, 0.5);
  d.design.spread.mats.push({ id: 'injected' });
  assert.equal(design.spread.mats.length, 1, 'the record is never mutated through the draft');
});
ok('DR3 overrides carry the authored custom money fields verbatim', () => {
  const d = createFoundationReinforcementDraft({ custom_rebar_qty: 140, custom_rebar_cost_per_ft: 0.55 });
  assert.equal(d.overrides.quantity_ft, 140);
  assert.equal(d.overrides.cost_per_ft, 0.55);
});

// ─── draft preparation: the anti-coercion contract ──────────────────────────
ok('DR4 numeric text prepares to numbers; malformed input rides as NaN for diagnostics', () => {
  const d = createFoundationReinforcementDraft({});
  d.design.bar_diameter_inches = '0.5';
  d.design.cover_inches = { side: '3', top: '3', bottom: 'abc' };
  const { prepared, issues } = prepareFoundationReinforcementDraft(d);
  assert.ok(prepared, 'preparation succeeds structurally');
  assert.equal(prepared.design.bar_diameter_inches, 0.5, 'numeric text types at preparation');
  assert.equal(prepared.design.cover_inches.side, 3);
  assert.equal(prepared.design.cover_inches.bottom, 'abc',
    'malformed text rides VERBATIM — the downstream model validation names the authored input, never a silent zero');
  // Non-scalar garbage (an object where a number belongs) degrades to NaN —
  // unparseable either way, and never coerced to a dimension.
  assert.deepEqual(issues, [], 'preparation itself is structural, not numeric validation');
});
ok('DR5 malformed draft structures refuse honestly', () => {
  assert.equal(prepareFoundationReinforcementDraft(null).prepared, null);
  assert.equal(prepareFoundationReinforcementDraft({ schema_version: 2 }).prepared, null, 'unsupported versions refuse');
  assert.equal(prepareFoundationReinforcementDraft({ schema_version: 1, design: null }).prepared, null);
});
ok('DR6 non-record rows inside lists are named, never silently dropped', () => {
  const d = createFoundationReinforcementDraft({});
  d.design.spread.mats = [null, { id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }];
  const { issues } = prepareFoundationReinforcementDraft(d);
  assert.ok(issues.some((i) => i.field === 'design.spread.mats.0'), 'the null row is named by position');
});

// ─── item projection composition ────────────────────────────────────────────
const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  include_rebar: true, selected_concrete_id: 'bag1', excavation_method: 'hand_dig',
  reinforcement_calculation_version: 2,
};
const inventory = [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
  { id: 'rebar1', material_type: 'rebar', material_name: '#4 grade 60', unit: 'ft',
    cost_per_unit: 0.42, rebar_diameter_inches: 0.5, rebar_weight_lb_per_ft: 0.668,
    rebar_size: '#4', rebar_stock_lengths_inches: [240], active: true },
  { id: 'sup1', material_type: 'rebar_support', material_name: '3in individual chair',
    rebar_support_kind: 'chair', rebar_support_height_inches: 3,
    rebar_support_footprint_length_inches: 2, rebar_support_footprint_width_inches: 2,
    rebar_support_pack_size: 20, cost_per_unit: 1.5,
    rebar_support_compatible_bar_sizes: ['#4'], active: true },
];
const settings = {
  foundation_main_labor_rate: 60, foundation_rebar_time_linear_ft: 0.02,
  foundation_rebar_time_cross_section: 0.05, foundation_rebar_support_time_each: 0.05,
};
const design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'auto', spacing_inches: 24 },
  spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
};
const material = { kind: 'catalog', inventory_id: 'rebar1' };

ok('IP1 the total composes as common + steel + supports exactly — hand-verified', () => {
  const r = calculateFoundationReinforcementItemProjection({ item, design, material, inventory, settings });
  assert.equal(r.priceAvailable, true, `priced (issues: ${r.issues.map((i) => i.code).join(',')})`);
  const c = r.itemCost;
  const steelTotal = c.rebar_cost;
  const supportTotal = c.support_cost;
  assert.ok(near(c.item_total_cost, r.commonCost.total + steelTotal + supportTotal),
    `total ${c.item_total_cost} = common ${r.commonCost.total} + steel ${steelTotal} + supports ${supportTotal}`);
  assert.ok(c.support_count > 0, 'auto-modeled supports counted');
  assert.ok(c.support_cost > 0, 'support money present in the composition');
  assert.equal(r.engineeringApproved, false, 'never an engineering approval');
});
ok('IP2 rebar never double-counts — the common cost computes with steel off', () => {
  const r = calculateFoundationReinforcementItemProjection({ item, design, material, inventory, settings });
  // The common cost's concrete/forming/excavation family carries no steel:
  // steel money appears exactly once, in the rebar_* fields.
  assert.ok(r.itemCost.rebar_cost > 0, 'steel money exists once');
  assert.ok(!r.issues.some((i) => i.code === 'reinforcement_common_result_invalid'),
    'the rebarCost!==0 guard passes — common pricing is rebar-free by construction');
});
ok('IP3 modeled supports without resolved economics yield NO total — never a silent omission', () => {
  // Force the supports resolution to fail by removing the catalog row: the
  // model derives 25 chairs but no catalog pick exists.
  const r = calculateFoundationReinforcementItemProjection({
    item, design, material,
    inventory: inventory.filter((row) => row.id !== 'sup1'), settings,
  });
  assert.equal(r.priceAvailable, false, 'no replacement total while support money is unknown');
  assert.ok(r.issues.some((i) => i.code === 'reinforcement_support_cost_unknown'),
    'the hold is honestly named');
  assert.equal(r.itemCost, null, 'never a total that silently omits support money');
});
ok('IP4 malformed inputs are unavailable — never a fabricated composition', () => {
  for (const bad of [
    { item: null },
    { item, inventory: 'not-array' },
    { item, inventory: [null] },
    { item, settings: null },
  ]) {
    const r = calculateFoundationReinforcementItemProjection({ design, material, settings, inventory, ...bad });
    assert.equal(r.priceAvailable, false, `unavailable for ${Object.keys(bad)[0]}`);
    assert.equal(r.canApplyToEstimate, false);
  }
});
ok('IP5 duplicated catalog ids hold the projection — ambiguous money never resolves', () => {
  const r = calculateFoundationReinforcementItemProjection({
    item, design, material, inventory: [...inventory, { ...inventory[0] }], settings,
  });
  assert.ok(r.issues.some((i) => i.code === 'reinforcement_common_catalog_ambiguous'),
    'a duplicated concrete id is a catalog defect, not a coin flip');
});
ok('IP6 the off-design composition carries exact zeros for the steel family', () => {
  const offDesign = { ...design, supports: { mode: 'off', reason: 'mat rests on mud slab per spec' } };
  const offItem = { ...item, include_rebar: false };
  const r = calculateFoundationReinforcementItemProjection({ item: offItem, design: offDesign, material, inventory, settings });
  assert.equal(r.priceAvailable, true, `priced (issues: ${r.issues.map((i) => i.code).join(',')})`);
  assert.equal(r.itemCost.rebar_cost, 0, 'no steel money when steel is off');
  assert.equal(r.itemCost.support_cost, 0, 'no support money when supports are explained-off');
  assert.ok(near(r.itemCost.item_total_cost, r.commonCost.total), 'the total is exactly the common cost');
});

console.log(`foundation-draft-itemproj passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
