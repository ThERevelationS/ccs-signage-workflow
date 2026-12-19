// scripts/test-foundation-construction-checks.mjs
// Behavioral suite for foundationConstructionChecks (CMP-B16 / O-030) — the
// advisory construction-warning channel, tested through the real calcProject
// integration. The SAFETY property under test: these warnings disclose
// authored assumptions for estimator review — they must fire on their
// triggers, carry the advisory severity, and NEVER enter the blocking issue
// channels or disturb pricing availability. A warning that blocks would
// spuriously pause saves; a warning that doesn't fire is a silent assumption.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationCalc.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/construction-checks', { recursive: true });
fs.writeFileSync('.audit-work/construction-checks/calc.bundle.mjs', bundle.outputFiles[0].text);
const { calcProject } = await import(pathToFileURL(path.resolve('.audit-work/construction-checks/calc.bundle.mjs')).href);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

const inventory = [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
  { id: 'rmix1', material_type: 'concrete_service', material_name: 'Ready-mix co', cost_per_unit: 150, active: true },
];
const settings = { foundation_main_labor_rate: 60 };
const item = (over = {}) => ({
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 48, depth_inches: 12, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1', ...over,
});
const project = (over = {}) => ({
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [item()], poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} }, ...over,
});
const run = (p, inv = inventory) => calcProject(p, inv, settings);
const codes = (r) => (r.constructionWarnings || []).map((w) => w.code);

// ─── channel separation: the safety property ────────────────────────────────
ok('CC1 advisory warnings never enter the blocking channels or disturb pricing', () => {
  // Maximal-warning fixture free of legitimate blockers: unspecified method,
  // forming without finishing, admixtures on an all-bagged project — three
  // warning families firing at once on an otherwise fully-priced project.
  const rebarInv = [...inventory,
    { id: 'rebar1', material_type: 'rebar', material_name: '#4', cost_per_unit: 0.5, unit: 'ft', active: true }];
  const p = project({
    excavation_method: undefined,
    items: [item({
      excavation_method: undefined, include_rebar: true, include_forming: true,
      rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
    })],
    project_concrete_admixtures: ['calcium_chloride'],
  });
  const r = run(p, rebarInv);
  assert.ok(codes(r).length >= 3, `warnings fire (got ${codes(r).join(',')})`);
  for (const w of r.constructionWarnings) {
    assert.equal(w.severity, 'advisory', `${w.code} is advisory severity`);
  }
  const blockingCodes = new Set([...(r.inputIssues || []), ...(r.catalogIssues || [])].map((i) => i.code));
  for (const w of r.constructionWarnings) {
    assert.ok(!blockingCodes.has(w.code), `${w.code} never enters the blocking channels`);
  }
  // Pricing undisturbed: warnings do not gate availability or money.
  assert.ok(r.itemPricing.every((ip) => ip.available), 'item pricing stays available under warnings');
  assert.ok(fin(r.totals.grand_total), 'money unaffected by advisory warnings');
});

// ─── excavation family ──────────────────────────────────────────────────────
ok('CC2 spoil warning fires per method with the priced volume disclosed', () => {
  const r = run(project());
  assert.ok(codes(r).includes('excavation_spoil_unaccounted'), 'spoil warning fires');
  const w = r.constructionWarnings.find((x) => x.code === 'excavation_spoil_unaccounted');
  assert.ok(/125%/.test(w.message), 'the priced spoil factor is disclosed');
  assert.ok(/labor only/.test(w.message), 'the labor-only basis is disclosed');
  assert.ok(/[Vv]erify/.test(w.message), 'ends in verify, never a pass/fail claim');
});
ok('CC3 an unrecorded method surfaces the silent hand-dig assumption', () => {
  const r = run(project({ excavation_method: undefined, items: [item({ excavation_method: undefined })] }));
  assert.ok(codes(r).includes('excavation_method_unspecified'), 'unspecified-method warning fires');
  // Control: an explicit method silences it.
  const r2 = run(project());
  assert.ok(!codes(r2).includes('excavation_method_unspecified'), 'explicit method silences the warning');
});
ok('CC4 equipment excavation without a rental row is disclosed', () => {
  // The item's own method wins over the project default — author it directly.
  const equip = { excavation_method: 'equipment_excavation' };
  const r = run(project({ items: [item(equip)] }));
  assert.ok(codes(r).includes('excavation_equipment_unpriced'), 'equipment-without-rental fires');
  const r2 = run(project({ items: [item(equip)], selected_equipment: [{ component_id: 'eq1', equipment_id: 'x', quantity: 1 }] }));
  assert.ok(!codes(r2).includes('excavation_equipment_unpriced'), 'an attached rental silences it');
});

// ─── forming/finishing family ───────────────────────────────────────────────
ok('CC5 mismatched forming/finishing pairs are each disclosed', () => {
  const rFormOnly = run(project({ items: [item({ include_forming: true })] }));
  assert.ok(codes(rFormOnly).includes('forming_without_finishing'), 'forming-only fires');
  assert.ok(!codes(rFormOnly).includes('finishing_without_forming'), 'no reverse warning');
  const rFinOnly = run(project({ items: [item({ include_finishing: true })] }));
  assert.ok(codes(rFinOnly).includes('finishing_without_forming'), 'finishing-only fires');
  const rBoth = run(project({ items: [item({ include_forming: true, include_finishing: true })] }));
  assert.ok(!codes(rBoth).includes('forming_without_finishing') && !codes(rBoth).includes('finishing_without_forming'),
    'a matched pair is silent');
});
ok('CC6 pillar forming discloses the straight-stock assumption', () => {
  const pillar = item({
    component_id: 'pp1', foundation_type: 'pillar', diameter: 24, depth_inches: 48,
    length_inches: undefined, width_inches: undefined, include_forming: true,
  });
  const r = run(project({ items: [pillar] }));
  assert.ok(codes(r).includes('pillar_forming_straight_stock'), 'pillar straight-stock warning fires');
  const spread = run(project({ items: [item({ include_forming: true })] }));
  assert.ok(!codes(spread).includes('pillar_forming_straight_stock'), 'spread footings never raise it');
});

// ─── concrete delivery / admixture family ───────────────────────────────────
const readyMixProject = (over = {}) => project({
  items: [item({ selected_concrete_id: 'rmix1', quantity: 4 })],
  ...over,
});
ok('CC7 an unrecorded mix discloses the 4000-AE fallback on active delivery', () => {
  const r = run(readyMixProject());
  assert.ok(codes(r).includes('concrete_mix_unspecified'), 'mix fallback warning fires');
  const w = r.constructionWarnings.find((x) => x.code === 'concrete_mix_unspecified');
  assert.ok(/4000/.test(w.message), 'the fallback mix is named');
  // Control: a recorded mix silences it.
  const r2 = run(readyMixProject({ project_concrete_type: '4000_ae' }));
  assert.ok(!codes(r2).includes('concrete_mix_unspecified'), 'recorded mix silences it');
});
ok('CC8 calcium chloride with rebar raises the corrosion contradiction', () => {
  const r = run(readyMixProject({
    items: [item({ selected_concrete_id: 'rmix1', include_rebar: true, quantity: 4 })],
    project_concrete_admixtures: ['calcium_chloride'],
  }));
  assert.ok(codes(r).includes('admixture_rebar_corrosion'), 'corrosion contradiction fires');
  // Control: no rebar → no contradiction.
  const r2 = run(readyMixProject({ project_concrete_admixtures: ['calcium_chloride'] }));
  assert.ok(!codes(r2).includes('admixture_rebar_corrosion'), 'no rebar, no warning');
});
ok('CC9 opposing admixture pairs are each disclosed', () => {
  const r = run(readyMixProject({ project_concrete_admixtures: ['calcium_chloride', 'set_retarding'] }));
  assert.ok(codes(r).includes('admixture_set_pace_conflict'), 'accelerator+retarder fires');
  const r2 = run(readyMixProject({ project_concrete_type: 'fast_set', project_concrete_admixtures: ['set_retarding'] }));
  assert.ok(codes(r2).includes('mix_admixture_pace_conflict'), 'fast-set+retarder fires');
  const r3 = run(readyMixProject({ project_concrete_admixtures: ['winter_service', 'set_retarding'] }));
  assert.ok(codes(r3).includes('admixture_weather_conflict'), 'winter+hot-weather fires');
});
ok('CC10 admixtures on an all-bagged project are disclosed as pricing nothing', () => {
  const r = run(project({ project_concrete_admixtures: ['calcium_chloride'] }));
  assert.ok(codes(r).includes('admixtures_without_ready_mix'), 'bagged-project admixture warning fires');
  const r2 = run(readyMixProject({ project_concrete_admixtures: ['calcium_chloride'] }));
  assert.ok(!codes(r2).includes('admixtures_without_ready_mix'), 'ready-mix projects never raise it');
});

// ─── negative space ─────────────────────────────────────────────────────────
ok('CC11 a clean authored project raises no admixture/method warnings', () => {
  const r = run(readyMixProject({
    project_concrete_type: '4000_ae',
    items: [item({ selected_concrete_id: 'rmix1', include_forming: true, include_finishing: true, quantity: 4 })],
  }));
  const noise = codes(r).filter((c) => c !== 'excavation_spoil_unaccounted');
  assert.deepEqual(noise, [], `no warnings beyond the always-present spoil disclosure (got ${noise.join(',')})`);
});
ok('CC12 warning records carry the issue shape panels consume', () => {
  const r = run(project());
  for (const w of r.constructionWarnings) {
    assert.ok(typeof w.kind === 'string' && typeof w.code === 'string' && typeof w.message === 'string',
      'kind/code/message present');
    assert.ok('index' in w && 'componentId' in w && 'field' in w, 'addressing fields present');
    assert.equal(w.severity, 'advisory');
  }
});

console.log(`foundation-construction-checks passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
