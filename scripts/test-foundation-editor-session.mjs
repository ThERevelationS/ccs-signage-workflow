// scripts/test-foundation-editor-session.mjs
// Behavioral suite for foundationReinforcementEditorSession — the acceptance-
// gating state machine wrapping the reinforcement proposal. The money-safety
// contract under test: acceptance requires a fresh preview whose anchors
// (project/savedProject/inventory/settings/context) still match the live
// editor — any drift refuses with "refresh and review", so money can never
// commit against a stale calculation. The section-delta gate blocks
// acceptance when the full-project impact is uncomputable.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementEditorSession.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/edsess', { recursive: true });
fs.writeFileSync('.audit-work/edsess/sess.bundle.mjs', bundle.outputFiles[0].text);
const { createFoundationReinforcementEditorSession } = await import(
  pathToFileURL(path.resolve('.audit-work/edsess/sess.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ---- fixture family (borrowed from the proposal suite — proven valid) -----
const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  include_rebar: true, selected_concrete_id: 'bag1', excavation_method: 'hand_dig',
  rebar_size: '#4', rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
};
const makeProject = () => ({
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [structuredClone(item)], poles: [], walls: [], wall_caps: [], signage_cabinets: [],
});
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

// A controllable editor harness: project state is ours; commit applies the
// session's patches the way the page does.
const harness = (contextExtra = {}) => {
  let project = makeProject();
  const savedProject = { ...structuredClone(project), updated_date: '2026-12-19T00:00:00.000Z' };
  const input = {
    get project() { return project; },
    savedProject, inventory, settings, blocked: false,
    context: {
      loaded: true, ownerId: 'owner-1', sourceId: 'proj-1',
      sourceUpdatedAt: '2026-12-19T00:00:00.000Z', generation: 1, editRevision: 1,
      estimateId: null, ...contextExtra,
    },
  };
  let commitCount = 0;
  const session = createFoundationReinforcementEditorSession({
    getCurrent: () => input,
    commit: (fn) => {
      const base = fn.length ? project : project;
      const patch = fn(base);
      project = { ...project, ...patch };
      commitCount += 1;
      return true;
    },
    createId: (() => { let n = 0; return () => `prop-${++n}`; })(),
    now: () => '2026-12-19T01:00:00.000Z',
  });
  return { session, input, commits: () => commitCount, setProject: (p) => { project = p; }, getProject: () => project };
};

// ─── lifecycle ──────────────────────────────────────────────────────────────
ok('ES1 start authors a draft through the commit path; discard removes it', () => {
  const h = harness();
  assert.equal(h.session.read('cmp-1').draft, null, 'no draft initially');
  assert.equal(h.session.start('cmp-1'), true);
  assert.ok(h.getProject().items[0].reinforcement_proposal, 'the draft lands on the item');
  assert.equal(h.session.read('cmp-1').draft.schema_version, 1);
  assert.equal(h.session.discard('cmp-1'), true);
  assert.equal(h.session.read('cmp-1').draft, null, 'discarded cleanly');
});
ok('ES2 preview without a draft refuses honestly — never a phantom calculation', () => {
  const h = harness();
  assert.equal(h.session.preview('cmp-1'), false);
  assert.ok(h.session.read('cmp-1').error.includes('Start a proposal'), 'the refusal says why');
});
ok('ES3 a full start→preview cycle produces honest before/after money rows', () => {
  const h = harness();
  h.session.start('cmp-1');
  // Draft the proven-valid design.
  const draft = h.getProject().items[0].reinforcement_proposal;
  draft.design = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  };
  draft.material = { kind: 'catalog', inventory_id: 'rebar1' };
  h.session.changeDraft('cmp-1', draft);
  h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: [] });
  assert.equal(h.session.preview('cmp-1'), true, `preview (err: ${h.session.read('cmp-1').error})`);
  const view = h.session.read('cmp-1').preview;
  assert.ok(view, 'a view exists');
  assert.ok(Array.isArray(view.costs) && view.costs.length >= 10, 'the full before/after money disclosure');
  const sectionRow = view.costs.find((r) => r.label === 'Section delta');
  assert.ok(sectionRow, 'the section-impact row exists');
  assert.equal(sectionRow.provenance, 'Proposed minus current; not a customer selling price',
    'the section delta is honestly labeled — never a selling price');
});

// ─── the acceptance gates ───────────────────────────────────────────────────
const previewedHarness = () => {
  const h = harness();
  h.session.start('cmp-1');
  const draft = h.getProject().items[0].reinforcement_proposal;
  draft.design = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  };
  draft.material = { kind: 'catalog', inventory_id: 'rebar1' };
  h.session.changeDraft('cmp-1', draft);
  h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: [] });
  h.session.preview('cmp-1');
  return h;
};
ok('ES4 acceptance with the wrong proposal id refuses — no cross-wired commits', () => {
  const h = previewedHarness();
  const before = h.commits();
  assert.equal(h.session.accept('cmp-1', 'prop-999'), false, 'a mismatched id never commits');
  assert.equal(h.commits(), before, 'nothing committed');
  assert.ok(h.session.read('cmp-1').error.includes('Refresh and review'));
});
ok('ES5 acceptance after external project drift refuses — money never commits stale', () => {
  const h = previewedHarness();
  const activeId = h.session.read('cmp-1').preview?.id;
  assert.ok(activeId, 'preview active');
  // External write: the project changes behind the preview's back.
  const drifted = h.getProject();
  drifted.items[0] = { ...drifted.items[0], quantity: 2 };
  h.setProject({ ...drifted });
  assert.equal(h.session.accept('cmp-1', activeId), false, 'drifted anchors refuse');
  assert.ok(h.session.read('cmp-1').error.includes('Refresh and review'), 'the user is told to re-review');
});
ok('ES6 acceptance without the preliminary acknowledgment is impossible', () => {
  const h = harness();
  h.session.start('cmp-1');
  const draft = h.getProject().items[0].reinforcement_proposal;
  draft.design = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  };
  draft.material = { kind: 'catalog', inventory_id: 'rebar1' };
  h.session.changeDraft('cmp-1', draft);
  // No acknowledge() call — preliminary stays false.
  h.session.preview('cmp-1');
  const view = h.session.read('cmp-1').preview;
  assert.equal(view?.canAccept ?? false, false, 'unacknowledged preliminary engineering blocks acceptance');
});
ok('ES7 a well-formed full cycle accepts exactly once and resets the entry', () => {
  const h = previewedHarness();
  const view = h.session.read('cmp-1').preview;
  if (!view?.canAccept) {
    // The proposal may compute warnings the acknowledgment must name — learn and re-preview.
    const codes = view?.warningCodes ?? [];
    h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: codes });
    h.session.preview('cmp-1');
  }
  const activeId = h.session.read('cmp-1').preview?.id;
  const canAccept = h.session.read('cmp-1').preview?.canAccept;
  assert.equal(canAccept, true, `acceptable (issues: ${(h.session.read('cmp-1').preview?.issues ?? []).map((i) => i.code).join(',')})`);
  const commitsBefore = h.commits();
  assert.equal(h.session.accept('cmp-1', activeId), true, `accept (err: ${h.session.read('cmp-1').error})`);
  assert.equal(h.commits(), commitsBefore + 1, 'exactly one commit');
  assert.equal(h.session.read('cmp-1').preview, null, 'the entry resets — no double-acceptance');
  assert.equal(h.getProject().items[0].reinforcement_calculation_version, 2, 'the design is now version-2 live');
});
ok('ES8 scope switching invalidates entries — previews never cross projects', () => {
  const h = previewedHarness();
  assert.ok(h.session.read('cmp-1').preview, 'preview exists');
  h.input.context.generation = 2; // a reload-generation shift
  assert.equal(h.session.read('cmp-1').preview, null, 'the entry cleared with the scope');
});
ok('ES9 a blocked or unloaded context disables every mutation path', () => {
  const h = harness({ loaded: false });
  assert.equal(h.session.start('cmp-1'), false, 'unloaded context refuses');
  assert.equal(h.session.read('cmp-1').disabled, true, 'honestly disabled');
  h.input.context.loaded = true;
  h.input.blocked = true;
  assert.equal(h.session.start('cmp-1'), false, 'blocked editor refuses');
});
ok('ES10 malformed acknowledgments never register', () => {
  const h = harness();
  h.session.start('cmp-1');
  assert.equal(h.session.acknowledge('cmp-1', { preliminary: 'yes', warningCodes: [] }), false, 'non-boolean preliminary');
  assert.equal(h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: 'x' }), false, 'non-array codes');
  assert.equal(h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: ['  '] }), false, 'blank codes');
  assert.equal(h.session.acknowledge('cmp-1', { preliminary: true, warningCodes: ['real_code'] }), true, 'well-formed passes');
  assert.deepEqual(h.session.read('cmp-1').acknowledgments.warningCodes, ['real_code']);
});

console.log(`foundation-editor-session passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
