// scripts/test-foundation-reinforcement-proposal.mjs
// Behavioral coverage for the reinforcement proposal seam (CMP-B13 acceptance
// path): createFoundationReinforcementProposal + acceptFoundationReinforcementProposal
// — the money-committing decision logic composing draft preparation, the item
// projection (model/basis/supports/cut/steel/common), comparisons, warning
// acknowledgments, basis fingerprinting, staleness re-verification, and the
// immutable accept commit. Synthetic fixtures only; no I/O, no provider, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementProposal.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/foundation-proposal01', { recursive: true });
fs.writeFileSync('.audit-work/foundation-proposal01/proposal.bundle.mjs', bundle.outputFiles[0].text);
const { createFoundationReinforcementProposal, acceptFoundationReinforcementProposal } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-proposal01/proposal.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const cents = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

// ---- fixtures ----------------------------------------------------------------
// 96x96x12 spread footing, quantity 1, bagged concrete, no forming/finishing,
// hand-dig excavation. Steel design: one mat at bearing 3, 12x12 spacing ->
// 9+9 bars of 90in = 135ft, 81 crossings; supports auto at 24 -> 25 chairs.
const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  include_rebar: true, selected_concrete_id: 'bag1', excavation_method: 'hand_dig',
  rebar_size: '#4', rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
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
const design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'auto', spacing_inches: 24 },
  spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
};
const rawDraft = {
  schema_version: 1,
  design,
  material: { kind: 'catalog', inventory_id: 'rebar1' },
  overrides: { quantity_ft: null, cost_per_ft: null },
};
const inputs = () => ({
  project: structuredClone(project), savedProject: structuredClone(savedProject),
  inventory, settings, context: { ...context }, componentId: 'cmp-1',
  rawDraft: structuredClone(rawDraft), proposalId: 'prop-1',
  acknowledgments: { preliminary: true, warningCodes: [] },
});
// The proposal computes warning codes itself; the acknowledgment must name
// every one of them. Drive once to learn the set, then acknowledge exactly.
const learnWarnings = () => {
  const probe = createFoundationReinforcementProposal(inputs());
  return probe.warningCodes ?? [];
};
const WARNING_CODES = learnWarnings();
const acked = () => ({ ...inputs(), acknowledgments: { preliminary: true, warningCodes: [...WARNING_CODES] } });

// ---- proposal creation -------------------------------------------------------
ok('happy path: proposal computes, comparisons compose, canAccept true', () => {
  const p = createFoundationReinforcementProposal(acked());
  assert.equal(p.issues.filter(i => i.severity === 'error').length, 0, JSON.stringify(p.issues));
  assert.equal(p.canAccept, true);
  assert.ok(typeof p.basisKey === 'string' && p.basisKey.length > 0);
  // proposed steel + support money exact (135ft steel, 25 chairs -> 2 packs).
  cents(p.projection.itemCost.rebar_material_cost, 56.7);
  cents(p.projection.itemCost.support_cost, 135);
  cents(p.projection.itemCost.support_material_cost, 60);
  cents(p.projection.itemCost.support_labor_cost, 75);
  assert.equal(p.projection.itemCost.support_count, 25);
});
ok('comparisons carry before/proposed/delta for steel supports and item', () => {
  const p = createFoundationReinforcementProposal(acked());
  for (const key of ['steel', 'supports', 'item']) {
    assert.ok('before' in p.comparisons[key] && 'proposed' in p.comparisons[key] && 'delta' in p.comparisons[key], key);
  }
  assert.ok(Number.isFinite(p.comparisons.steel.delta));
  assert.ok(Number.isFinite(p.comparisons.item.delta));
});
ok('missing preliminary acknowledgment blocks acceptance', () => {
  const p = createFoundationReinforcementProposal({ ...inputs(), acknowledgments: { preliminary: false, warningCodes: [...WARNING_CODES] } });
  assert.equal(p.canAccept, false);
  assert.ok(p.issues.some(i => i.code === 'reinforcement_proposal_acknowledgment_required'));
});
ok('partial warning acknowledgment blocks acceptance', () => {
  const partial = WARNING_CODES.slice(1);
  const p = createFoundationReinforcementProposal({ ...inputs(), acknowledgments: { preliminary: true, warningCodes: partial } });
  if (WARNING_CODES.length > 0) {
    assert.equal(p.canAccept, false);
    assert.ok(p.issues.some(i => i.code === 'reinforcement_proposal_acknowledgment_required'));
  } else {
    assert.equal(p.issues.some(i => i.code === 'reinforcement_proposal_acknowledgment_required'), false);
  }
});
ok('context mismatch: stale sourceUpdatedAt is rejected', () => {
  const i = acked();
  i.context.sourceUpdatedAt = '2026-12-18T00:00:00.000Z';
  const p = createFoundationReinforcementProposal(i);
  assert.equal(p.canAccept, false);
  assert.ok(p.issues.some(i2 => i2.code === 'reinforcement_proposal_context_unavailable'));
});
ok('duplicate component ids are ambiguous, never first-match priced', () => {
  const i = acked();
  i.project.items.push({ ...structuredClone(item), component_id: 'cmp-1' });
  const p = createFoundationReinforcementProposal(i);
  assert.equal(p.canAccept, false);
  assert.ok(p.issues.some(i2 => i2.code === 'reinforcement_proposal_component_ambiguous'));
});
ok('unsupported active calculation version is never silently replaced', () => {
  const i = acked();
  i.project.items[0].reinforcement_calculation_version = 99;
  const p = createFoundationReinforcementProposal(i);
  assert.equal(p.canAccept, false);
  assert.ok(p.issues.some(i2 => i2.code === 'reinforcement_proposal_version_unsupported'));
});
ok('modeled-but-unresolvable supports hold the proposal', () => {
  const i = acked();
  i.inventory = inventory.filter(r => r.id !== 'sup1');
  const p = createFoundationReinforcementProposal(i);
  assert.equal(p.canAccept, false);
});
ok('deterministic: identical inputs yield identical basis keys', () => {
  const a = createFoundationReinforcementProposal(acked());
  const b = createFoundationReinforcementProposal(acked());
  assert.equal(a.basisKey, b.basisKey);
});
ok('basis key changes when the design changes', () => {
  const a = createFoundationReinforcementProposal(acked());
  const i2 = acked();
  i2.rawDraft.design.supports.spacing_inches = 30;
  const b = createFoundationReinforcementProposal(i2);
  assert.notEqual(a.basisKey, b.basisKey);
});

// ---- acceptance --------------------------------------------------------------
ok('accept: exact eligible proposal commits immutable item with support money', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  assert.equal(proposal.canAccept, true);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, true, r.message);
  const committed = r.project.items[0];
  assert.equal(committed.reinforcement_calculation_version, 2);
  cents(committed.support_cost, 135);
  cents(committed.rebar_cost, 461.7);
  assert.equal(committed.support_count, 25);
  assert.equal(committed.reinforcement_acceptance.proposal_id, 'prop-1');
  assert.equal(committed.reinforcement_acceptance.accepted_at, '2026-12-19T12:00:00.000Z');
  assert.deepEqual(committed.reinforcement_acceptance.acknowledged_warning_codes, [...WARNING_CODES].sort());
  assert.equal(committed.reinforcement_cost_snapshot.supports.status, 'resolved');
  assert.equal(committed.reinforcement_proposal, undefined);
});
ok('accept: stale inputs (design drift after preview) are rejected', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  const drifted = acked();
  drifted.rawDraft.design.supports.spacing_inches = 30;
  const r = acceptFoundationReinforcementProposal({
    ...drifted, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'reinforcement_proposal_stale');
  assert.equal(r.project, null);
});
ok('accept: wrong proposal id is rejected before any recalculation', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal, requestedId: 'prop-2', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'reinforcement_proposal_not_acceptable');
});
ok('accept: non-accepting proposal is rejected', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal: { ...proposal, canAccept: false }, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, false);
});
ok('accept: acceptance requires an explicit parseable timestamp', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1', acceptedAt: 'not-a-date',
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'reinforcement_acceptance_time_required');
});
ok('accept: catalog drift after preview is stale-rejected', () => {
  const input = acked();
  const proposal = createFoundationReinforcementProposal(input);
  const drifted = acked();
  drifted.inventory = inventory.map(r => r.id === 'sup1' ? { ...r, cost_per_unit: 1.75 } : r);
  const r = acceptFoundationReinforcementProposal({
    ...drifted, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'reinforcement_proposal_stale');
});
ok('accept: untargeted items pass through untouched', () => {
  const input = acked();
  input.project.items.push({ ...structuredClone(item), component_id: 'cmp-2', description: 'other' });
  input.savedProject.items.push({ ...structuredClone(item), component_id: 'cmp-2', description: 'other' });
  const proposal = createFoundationReinforcementProposal(input);
  const r = acceptFoundationReinforcementProposal({
    ...input, proposal, requestedId: 'prop-1', activeProposalId: 'prop-1',
    acceptedAt: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(r.ok, true, r.message);
  const other = r.project.items.find(i2 => i2.component_id === 'cmp-2');
  assert.equal(other.reinforcement_calculation_version, undefined);
  assert.equal(other.rebar_cost, undefined);
});

console.log(`foundation-reinforcement-proposal passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
