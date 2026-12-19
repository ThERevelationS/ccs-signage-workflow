// scripts/test-foundation-reinforcement-workorder.mjs
// Behavioral coverage for the reinforcement work-order handoff projection
// (projectFoundationReinforcementWorkOrderPart / readFoundationReinforcementWorkOrderPart)
// — the crew-facing endpoint of the support chain. Saved-part fixtures are
// built from real descriptor DTOs with frozen frames produced by the real
// capture function — nothing hand-invented. Pure synthetic; no I/O, no records.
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
fs.mkdirSync('.audit-work/foundation-wo01', { recursive: true });
const { projectFoundationReinforcementWorkOrderPart, readFoundationReinforcementWorkOrderPart } = await build(
  'src/components/estimator/foundation/foundationReinforcementWorkOrderPart.js',
  '.audit-work/foundation-wo01/wo.bundle.mjs');
const { captureFoundationReinforcementFrozenPricing } = await build(
  'src/components/estimator/foundation/foundationReinforcementFrozenPricing.js',
  '.audit-work/foundation-wo01/frozen.bundle.mjs');
const { foundationReinforcementPartDescriptors } = await build(
  'src/components/estimator/foundation/foundationReinforcementPartDescriptors.js',
  '.audit-work/foundation-wo01/descriptors.bundle.mjs');
const { createFoundationReinforcementProposal, acceptFoundationReinforcementProposal } = await build(
  'src/components/estimator/foundation/foundationReinforcementProposal.js',
  '.audit-work/foundation-wo01/proposal.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const fails = (fn, pattern) => {
  try { fn(); return false; }
  catch (e) { return /HANDOFF_INVALID/.test(e.code ?? '') && (!pattern || pattern.test(e.message)); }
};

// ---- fixtures: committed item through the real accept chain ---------------------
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
const committed = (() => {
  const input = {
    project: structuredClone(project), savedProject: structuredClone(savedProject),
    inventory, settings, context: { ...context }, componentId: 'cmp-1',
    rawDraft: structuredClone(rawDraft), proposalId: 'prop-1',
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
})();

// Build a saved part the way the production handoff does: the descriptor DTO
// plus live/frozen cost fields, with the frozen frame captured by the real
// capture function and embedded into the basis snapshot.
const savedPart = (dto) => {
  const base = {
    ...structuredClone(dto),
    builder_sync_state: 'linked',
    current_unit_cost: dto.unit_cost, current_extended_cost: dto.extended_cost,
  };
  const frame = captureFoundationReinforcementFrozenPricing(base);
  return {
    ...base,
    frozen_unit_cost: dto.unit_cost, frozen_extended_cost: dto.extended_cost,
    pricing_basis_snapshot: {
      ...base.pricing_basis_snapshot,
      reinforcement_frozen_pricing: frame,
    },
  };
};
const dtos = foundationReinforcementPartDescriptors({ item: committed, itemIndex: 0 });
const parts = Object.fromEntries(dtos.map(d => [d.part_key.split(':').slice(3).join(':'), savedPart(d)]));
const KEY = 'foundation_reinforcement_handoff';

// ---- projection (part -> work-order row) -----------------------------------------
ok('projection: every committed part projects without failure', () => {
  for (const [suffix, part] of Object.entries(parts)) {
    const row = projectFoundationReinforcementWorkOrderPart(part);
    assert.ok(row && row[KEY], `${suffix} projects`);
  }
});
ok('projection: support material row carries frozen pack economics and the pick identity', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support:0']);
  assert.equal(row.quantity, 40);
  assert.equal(row.unit, 'ea');
  assert.equal(row.unit_cost, 1.5);
  assert.equal(row.extended_cost, 60);
  assert.equal(row.inventory_item_id, 'sup1');
  assert.equal(row.inventory_item_name, '3in individual chair');
  const handoff = row[KEY];
  assert.equal(handoff.authority, 'linked_builder_snapshot');
  assert.equal(handoff.engineering_approved, false);
  assert.equal(handoff.procurement_ready, false);
  assert.deepEqual(handoff.purchasing, { state: 'unplanned' });
});
ok('projection: support labor row carries frozen hours economics', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support-labor']);
  assert.equal(row.quantity, 1.25);
  assert.equal(row.unit, 'hr');
  assert.equal(row.unit_cost, 60);
  assert.equal(row.extended_cost, 75);
  assert.equal(row.inventory_item_id, '');
});
ok('projection: steel material part carries frozen feet economics and rebar identity', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['rebar:mat:m1']);
  assert.ok(Math.abs(row.quantity - 135) < 1e-9);
  assert.equal(row.unit, 'ft');
  assert.equal(row.unit_cost, 0.42);
  assert.equal(row.inventory_item_id, 'rebar1');
  assert.equal(row.inventory_item_name, '#4 grade 60');
});
ok('projection: never asserts engineering or procurement approval', () => {
  for (const part of Object.values(parts)) {
    const row = projectFoundationReinforcementWorkOrderPart(part);
    assert.equal(row[KEY].engineering_approved, false);
    assert.equal(row[KEY].procurement_ready, false);
  }
});
ok('projection: rejects non-linked sync state', () => {
  const detached = { ...parts['support:0'], builder_sync_state: 'detached_override' };
  assert.equal(projectFoundationReinforcementWorkOrderPart(detached), null, 'detached passes through silently');
  const broken = { ...parts['support:0'], builder_sync_state: 'mystery' };
  assert.ok(fails(() => projectFoundationReinforcementWorkOrderPart(broken), /linked-Builder/));
});
ok('projection: rejects pending-removal parts', () => {
  const pending = structuredClone(parts['support:0']);
  pending.builder_data.__builder_pending_removal = true;
  assert.ok(fails(() => projectFoundationReinforcementWorkOrderPart(pending), /removal is pending/));
});
ok('projection: rejects a part whose saved amounts drifted from the definition', () => {
  const drifted = structuredClone(parts['support:0']);
  drifted.current_extended_cost = 999;
  assert.ok(fails(() => projectFoundationReinforcementWorkOrderPart(drifted), /does not match the saved definition|Recalculate/));
});
ok('projection: rejects non-representable money (fractional cents)', () => {
  const bad = structuredClone(parts['support:0']);
  bad.frozen_extended_cost = 60.005;
  bad.pricing_basis_snapshot.reinforcement_frozen_pricing.extended_cost = 60.005;
  assert.ok(fails(() => projectFoundationReinforcementWorkOrderPart(bad)));
});

// ---- read-back validation -----------------------------------------------------------
ok('read-back: a projected row validates round-trip', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support:0']);
  const manifestRow = {
    part_key: parts['support:0'].part_key, part_type: 'material', part_subtype: 'rebar_support',
    part_name: parts['support:0'].part_name,
    quantity: row.quantity, unit: row.unit, unit_cost: row.unit_cost, extended_cost: row.extended_cost,
    inventory_item_id: row.inventory_item_id, inventory_item_name: row.inventory_item_name,
    [KEY]: row[KEY],
  };
  const read = readFoundationReinforcementWorkOrderPart(manifestRow);
  assert.ok(read, 'reads back');
  assert.equal(read.frozenStatus, 'recorded');
  assert.equal(read.quantity, 40);
  assert.equal(read.extended_cost, 60);
  assert.equal(read.engineering_approved, false);
  assert.equal(read.procurement_ready, false);
});
ok('read-back: physical quantities surface separately from frozen pricing', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['rebar:mat:m1']);
  const manifestRow = {
    part_key: parts['rebar:mat:m1'].part_key, part_type: 'material', part_subtype: 'rebar',
    part_name: parts['rebar:mat:m1'].part_name,
    quantity: row.quantity, unit: row.unit, unit_cost: row.unit_cost, extended_cost: row.extended_cost,
    inventory_item_id: row.inventory_item_id, inventory_item_name: row.inventory_item_name,
    [KEY]: row[KEY],
  };
  const read = readFoundationReinforcementWorkOrderPart(manifestRow);
  assert.ok(Math.abs(read.physical_quantity_ft - 135) < 1e-9);
  assert.ok(read.physical_weight_lbs > 0);
  assert.equal(read.last_priced_unit, 'ft');
});
ok('read-back: tampered manifest money is rejected', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support:0']);
  const manifestRow = {
    part_key: parts['support:0'].part_key, part_type: 'material', part_subtype: 'rebar_support',
    part_name: parts['support:0'].part_name,
    quantity: row.quantity, unit: row.unit, unit_cost: row.unit_cost, extended_cost: 999,
    inventory_item_id: row.inventory_item_id, inventory_item_name: row.inventory_item_name,
    [KEY]: row[KEY],
  };
  assert.ok(fails(() => readFoundationReinforcementWorkOrderPart(manifestRow), /frozen|stored amounts/));
});
ok('read-back: asserted engineering approval in metadata is rejected', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support:0']);
  const handoff = structuredClone(row[KEY]);
  handoff.engineering_approved = true;
  const manifestRow = {
    part_key: parts['support:0'].part_key, part_type: 'material', part_subtype: 'rebar_support',
    part_name: parts['support:0'].part_name,
    quantity: row.quantity, unit: row.unit, unit_cost: row.unit_cost, extended_cost: row.extended_cost,
    inventory_item_id: row.inventory_item_id, inventory_item_name: row.inventory_item_name,
    [KEY]: handoff,
  };
  assert.ok(fails(() => readFoundationReinforcementWorkOrderPart(manifestRow), /approval|unsupported/));
});
ok('read-back: definition reference carrying an unapplied proposal is rejected', () => {
  const row = projectFoundationReinforcementWorkOrderPart(parts['support:0']);
  const handoff = structuredClone(row[KEY]);
  handoff.definition_reference.reinforcement_proposal = { id: 'live' };
  const manifestRow = {
    part_key: parts['support:0'].part_key, part_type: 'material', part_subtype: 'rebar_support',
    part_name: parts['support:0'].part_name,
    quantity: row.quantity, unit: row.unit, unit_cost: row.unit_cost, extended_cost: row.extended_cost,
    inventory_item_id: row.inventory_item_id, inventory_item_name: row.inventory_item_name,
    [KEY]: handoff,
  };
  assert.ok(fails(() => readFoundationReinforcementWorkOrderPart(manifestRow), /unapplied proposal/));
});
ok('unrelated parts return null, never throw', () => {
  assert.equal(projectFoundationReinforcementWorkOrderPart({ pricing_basis_snapshot: { pricing_mode: 'other' } }), null);
  assert.equal(projectFoundationReinforcementWorkOrderPart({}), null);
  assert.equal(readFoundationReinforcementWorkOrderPart({ part_type: 'material' }), null);
});

console.log(`foundation-reinforcement-workorder passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
