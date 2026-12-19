// scripts/test-foundation-reinforcement-bom.mjs
// Behavioral coverage for foundationReinforcementBOMRows — the display-honesty
// layer surfacing committed reinforcement economics (steel split, support
// material/labor rows, stock rows) in the BOM. The committed-item fixtures are
// produced end-to-end through the real proposal accept path, never hand-built.
// Pure synthetic; no I/O, no provider, no records.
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
  fs.writeFileSync(out, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(out)).href);
};
fs.mkdirSync('.audit-work/foundation-bom01', { recursive: true });
const { foundationReinforcementBOMRows } = await build(
  'src/components/estimator/foundation/foundationReinforcementBOMRows.js',
  '.audit-work/foundation-bom01/bom.bundle.mjs');
const { createFoundationReinforcementProposal, acceptFoundationReinforcementProposal } = await build(
  'src/components/estimator/foundation/foundationReinforcementProposal.js',
  '.audit-work/foundation-bom01/proposal.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ---- fixtures: a real committed item through the accept path ------------------
const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  include_rebar: true, selected_concrete_id: 'bag1', excavation_method: 'hand_dig',
  rebar_size: '#4', rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
  description: 'Sign footing',
};
const project = {
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [item], poles: [], walls: [], wall_caps: [], signage_cabinets: [], landscape: [],
};
const savedProject = { ...structuredClone(project), updated_date: '2026-12-19T00:00:00.000Z' };
const context = {
  loaded: true, ownerId: 'owner-1', sourceId: 'proj-1',
  sourceUpdatedAt: '2026-12-19T00:00:00.000Z', generation: 1, editRevision: 1,
  estimateId: null,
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
const rawDraft = {
  schema_version: 1,
  design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  },
  material: { kind: 'catalog', inventory_id: 'rebar1' },
  overrides: { quantity_ft: null, cost_per_ft: null },
};
const inputs = () => ({
  project: structuredClone(project), savedProject: structuredClone(savedProject),
  inventory, settings, context: { ...context }, componentId: 'cmp-1',
  rawDraft: structuredClone(rawDraft), proposalId: 'prop-1',
  acknowledgments: { preliminary: true, warningCodes: [] },
});
const commitItem = () => {
  const input = inputs();
  const probe = createFoundationReinforcementProposal(input);
  input.acknowledgments = { preliminary: true, warningCodes: [...probe.warningCodes] };
  const proposal = createFoundationReinforcementProposal(input);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, true, r.message);
  return r.project.items[0];
};
const committed = commitItem();

// ---- version/presence gating ---------------------------------------------------
ok('version-1 items produce no rows at all', () => {
  assert.equal(foundationReinforcementBOMRows({ ...item }), null);
  assert.equal(foundationReinforcementBOMRows({ ...item, reinforcement_calculation_version: 1 }), null);
});
ok('rebar-off v2 items produce an empty list, never steel rows', () => {
  const rows = foundationReinforcementBOMRows({ reinforcement_calculation_version: 2, include_rebar: false });
  assert.deepEqual(rows, []);
});

// ---- committed-item rows -------------------------------------------------------
ok('committed item yields steel material + labor + support material + support labor rows', () => {
  const rows = foundationReinforcementBOMRows(committed);
  const supportRows = rows.filter(r => r.support === true);
  const steelRows = rows.filter(r => r.reinforcement === true && !r.support);
  assert.ok(steelRows.some(r => /\(material\)/.test(r.material)), 'steel material row');
  assert.ok(steelRows.some(r => /reinforcement labor/.test(r.material)), 'steel labor row');
  assert.equal(supportRows.filter(r => /install labor/.test(r.material)).length, 1);
  assert.ok(supportRows.some(r => /individual chair/.test(r.material)), 'support material row');
});
ok('support material row carries pack-rounded purchase quantity and exact cost', () => {
  const rows = foundationReinforcementBOMRows(committed);
  const pick = rows.find(r => r.support === true && /individual chair/.test(r.material));
  // 25 required -> 2 packs of 20 -> 40 purchased x $1.50 = $60.
  assert.match(pick.material, /x40 purchased/);
  assert.match(pick.material, /packs of 20/);
  assert.match(pick.quantity, /25 required/);
  assert.equal(pick.cost, 60);
  assert.equal(pick.basisUnavailable, false);
});
ok('support install labor row carries exact hours and cost', () => {
  const rows = foundationReinforcementBOMRows(committed);
  const labor = rows.find(r => /support install labor/.test(r.material));
  assert.equal(labor.cost, 75);
  assert.match(labor.quantity, /1\.25 hr/);
});
ok('steel rows carry the exact committed split, never an invented derivation', () => {
  const rows = foundationReinforcementBOMRows(committed);
  const material = rows.find(r => /\(material\)/.test(r.material));
  const labor = rows.find(r => r.reinforcement && /reinforcement labor/.test(r.material));
  assert.ok(Math.abs(material.cost - 56.7) < 1e-9);
  assert.equal(labor.cost, 405);
  assert.match(material.quantity, /135 LF physical \/ 135 LF priced/);
});
ok('every row carries the engineering/purchasing review disclosure', () => {
  const rows = foundationReinforcementBOMRows(committed);
  assert.ok(rows.length >= 4);
  for (const r of rows) assert.match(r.note, /Engineering and purchasing review required/);
});
ok('support row discloses stand height and mat assignment', () => {
  const rows = foundationReinforcementBOMRows(committed);
  const pick = rows.find(r => r.support === true && /individual chair/.test(r.material));
  assert.match(pick.note, /3 in stand height/);
  assert.match(pick.note, /mat m1/);
});

// ---- honesty gaps ----------------------------------------------------------------
ok('saved item predating support modeling surfaces the gap instead of implying zero', () => {
  const legacy = { ...committed };
  delete legacy.reinforcement_cost_snapshot;
  delete legacy.support_count;
  delete legacy.support_cost;
  delete legacy.support_material_cost;
  delete legacy.support_labor_cost;
  delete legacy.support_labor_hours;
  const rows = foundationReinforcementBOMRows(legacy, { saved: true });
  const gap = rows.find(r => /supports \(not recorded\)/.test(r.material));
  assert.ok(gap, 'gap row present');
  assert.equal(gap.cost, 'Not saved');
  assert.equal(gap.basisUnavailable, true);
  assert.match(gap.note, /predates support modeling/);
});
ok('unresolved support economics never invent a catalog breakdown', () => {
  const broken = structuredClone(committed);
  broken.support_material_cost = undefined;
  const rows = foundationReinforcementBOMRows(broken);
  const gap = rows.find(r => r.support !== true && /supports/.test(r.material));
  assert.ok(gap, 'gap row present');
  assert.equal(gap.basisUnavailable, true);
  assert.match(gap.note, /without an invented catalog breakdown/);
  assert.ok(!rows.some(r => /individual chair/.test(r.material)), 'no invented pick rows');
});
ok('zero required supports produce no support rows', () => {
  const zeroed = structuredClone(committed);
  zeroed.support_count = 0;
  const rows = foundationReinforcementBOMRows(zeroed);
  assert.equal(rows.filter(r => r.support === true).length, 0);
});
ok('missing steel split retains the combined amount without an invented breakdown', () => {
  const combined = structuredClone(committed);
  delete combined.rebar_material_cost;
  delete combined.rebar_labor_cost;
  const rows = foundationReinforcementBOMRows(combined);
  assert.equal(rows.length, 1);
  assert.match(rows[0].material, /combined saved amount/);
  assert.ok(Math.abs(rows[0].cost - 461.7) < 1e-9);
  assert.equal(rows[0].basisUnavailable, true);
  assert.match(rows[0].note, /without an invented breakdown/);
});
ok('split mismatch against the combined total is surfaced, not laundered', () => {
  const mismatched = structuredClone(committed);
  mismatched.rebar_material_cost = 100;
  const rows = foundationReinforcementBOMRows(mismatched);
  assert.equal(rows.length, 1);
  assert.match(rows[0].note, /does not reconcile/);
});
ok('rows never carry NaN or undefined costs for the committed happy path', () => {
  const rows = foundationReinforcementBOMRows(committed);
  for (const r of rows) {
    if (typeof r.cost === 'number') assert.ok(Number.isFinite(r.cost), `${r.material} cost finite`);
  }
});

console.log(`foundation-reinforcement-bom passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
