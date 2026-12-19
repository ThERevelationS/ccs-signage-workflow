// scripts/test-foundation-reinforcement-handoff.mjs
// Behavioral coverage for foundationReinforcementPartDescriptors — the strictest
// consistency validator in the reinforcement chain (CMP-A11/O-011 handoff).
// Committed-item fixtures are produced end-to-end through the real proposal
// accept path; the descriptor validation is the definitive proof that the
// derivation -> projection -> acceptance chain is internally consistent.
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
fs.mkdirSync('.audit-work/foundation-handoff01', { recursive: true });
const { foundationReinforcementPartDescriptors } = await build(
  'src/components/estimator/foundation/foundationReinforcementPartDescriptors.js',
  '.audit-work/foundation-handoff01/descriptors.bundle.mjs');
const { createFoundationReinforcementProposal, acceptFoundationReinforcementProposal } = await build(
  'src/components/estimator/foundation/foundationReinforcementProposal.js',
  '.audit-work/foundation-handoff01/proposal.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const fails = (fn, pattern) => {
  try { fn(); return false; }
  catch (e) { return e.code === 'FOUNDATION_REINFORCEMENT_HANDOFF_INVALID' && (!pattern || pattern.test(e.message)); }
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
const commitItem = (draft = rawDraft) => {
  const input = {
    project: structuredClone(project), savedProject: structuredClone(savedProject),
    inventory, settings, context: { ...context }, componentId: 'cmp-1',
    rawDraft: structuredClone(draft), proposalId: 'prop-1',
    acknowledgments: { preliminary: true, warningCodes: [] },
  };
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

// ---- the consistency proof ------------------------------------------------------
ok('chain consistency proof: real committed item passes the strictest validator', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  assert.ok(Array.isArray(parts));
  assert.ok(parts.length >= 3);
});
ok('part set: per-mat steel + rebar labor + support material + support labor', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  const steel = parts.filter(p => p.part_subtype === 'rebar');
  const labor = parts.filter(p => p.part_subtype === 'rebar_labor');
  const supMat = parts.filter(p => p.part_subtype === 'rebar_support');
  const supLab = parts.filter(p => p.part_subtype === 'rebar_support_labor');
  assert.equal(steel.length, 1, 'one mat bucket (m1 x+z runs aggregate per-mat)');
  assert.equal(steel[0].part_key, 'foundation:item:0:rebar:mat:m1');
  assert.equal(labor.length, 1);
  assert.equal(supMat.length, 1);
  assert.equal(supLab.length, 1);
  assert.equal(supMat[0].part_key, 'foundation:item:0:support:0');
});
ok('exact part economics: feet, hours, purchased units, costs', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  const steel = parts.find(p => p.part_subtype === 'rebar');
  assert.ok(Math.abs(steel.quantity - 135) < 1e-9);
  assert.ok(Math.abs(steel.extended_cost - 56.7) < 1e-9);
  assert.equal(steel.unit_cost, 0.42);
  assert.equal(steel.inventory_entity, 'FoundationInventory');
  assert.equal(steel.inventory_item_id, 'rebar1');
  const labor = parts.find(p => p.part_subtype === 'rebar_labor');
  assert.equal(labor.quantity, 6.75);
  assert.equal(labor.extended_cost, 405);
  const supMat = parts.find(p => p.part_subtype === 'rebar_support');
  assert.equal(supMat.quantity, 40, 'pack-rounded purchased units');
  assert.equal(supMat.extended_cost, 60);
  assert.equal(supMat.inventory_item_id, 'sup1');
  const supLab = parts.find(p => p.part_subtype === 'rebar_support_labor');
  assert.equal(supLab.quantity, 1.25);
  assert.equal(supLab.extended_cost, 75);
});
ok('per-mat steel feet reconcile exactly to geometry feet across buckets', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  const steelSum = parts.filter(p => p.part_subtype === 'rebar').reduce((s, p) => s + p.quantity, 0);
  assert.ok(Math.abs(steelSum - committed.rebar_geometry_feet) < 1e-9);
  const extendedSum = parts.filter(p => p.part_subtype === 'rebar').reduce((s, p) => s + p.extended_cost, 0);
  assert.ok(Math.abs(extendedSum - committed.rebar_material_cost) < 1e-9);
});
ok('basis snapshot carries the reinforcement frame consumers read', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  const basis = parts[0].pricing_basis_snapshot;
  assert.equal(basis.pricing_mode, 'foundation_reinforcement_v2');
  assert.equal(basis.reinforcement.calculation_version, 2);
  assert.equal(basis.reinforcement.accepted_design_version, 2);
  assert.equal(basis.reinforcement.engineering_approved, false);
  assert.equal(basis.reinforcement.procurement_ready, false);
  assert.equal(basis.reinforcement.component_id, 'cmp-1');
  assert.ok(Array.isArray(basis.reinforcement.mat_parts));
  assert.equal(basis.reinforcement.mat_parts[0].id, 'm1');
});
ok('quantity override produces the aggregate steel part, never an invented per-mat split', () => {
  const overridden = commitItem({ ...structuredClone(rawDraft), overrides: { quantity_ft: 200, cost_per_ft: null } });
  const parts = foundationReinforcementPartDescriptors({ item: overridden, itemIndex: 0 });
  const steel = parts.filter(p => p.part_subtype === 'rebar');
  assert.equal(steel.length, 1);
  assert.equal(steel[0].part_key, 'foundation:item:0:rebar', 'aggregate part, no per-mat invention');
  assert.equal(steel[0].quantity, 200);
});
ok('builder_data is the committed item without the live proposal key', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
  assert.equal(parts[0].builder_data.component_id, 'cmp-1');
  assert.equal(parts[0].builder_data.reinforcement_proposal, undefined);
  assert.equal(parts[0].builder_data.reinforcement_calculation_version, 2);
});

// ---- fail-closed validation -------------------------------------------------------
ok('rejects non-v2 items', () => {
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: { ...item, reinforcement_calculation_version: 1 }, itemIndex: 0 })));
});
ok('rejects a tampered steel amount (snapshot mismatch)', () => {
  const tampered = structuredClone(committed);
  tampered.rebar_cost += 0.01;
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 }), /strictly equal/));
});
ok('rejects a tampered support amount', () => {
  const tampered = structuredClone(committed);
  tampered.support_cost += 0.01;
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 }), /strictly equal/));
});
ok('rejects support data without a resolved snapshot', () => {
  const tampered = structuredClone(committed);
  tampered.reinforcement_cost_snapshot.supports = { status: 'unresolved', amounts: {} };
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 }), /resolved/));
});
ok('rejects a support selection whose pack math is inconsistent', () => {
  const tampered = structuredClone(committed);
  tampered.reinforcement_cost_snapshot.supports.selections[0].packs = 3;
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 })));
});
ok('rejects rebar-labor hours that do not multiply out', () => {
  const tampered = structuredClone(committed);
  tampered.reinforcement_cost_snapshot.amounts.labor_cost += 1;
  tampered.rebar_labor_cost += 1;
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 })));
});
ok('rejects catalog inventory drift between snapshot and authored material', () => {
  const tampered = structuredClone(committed);
  tampered.reinforcement_material.inventory_id = 'rebar2';
  assert.ok(fails(() => foundationReinforcementPartDescriptors({ item: tampered, itemIndex: 0 }), /inventory_id mismatch|Recalculate/));
});
ok('itemIndex flows into part keys', () => {
  const parts = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 3 });
  assert.ok(parts.every(p => p.part_key.startsWith('foundation:item:3:')));
});
ok('legacy committed item without supports snapshot emits steel+labor only, no invented support parts', () => {
  const legacy = structuredClone(committed);
  delete legacy.reinforcement_cost_snapshot.supports;
  for (const f of ['support_count', 'support_purchased_units', 'support_packs', 'support_material_cost', 'support_labor_cost', 'support_labor_hours', 'support_cost']) delete legacy[f];
  const parts = foundationReinforcementPartDescriptors({ item: legacy, itemIndex: 0 });
  assert.equal(parts.filter(p => p.part_subtype === 'rebar_support').length, 0);
  assert.equal(parts.filter(p => p.part_subtype === 'rebar_support_labor').length, 0);
  assert.ok(parts.length >= 2);
});

console.log(`foundation-reinforcement-handoff passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
