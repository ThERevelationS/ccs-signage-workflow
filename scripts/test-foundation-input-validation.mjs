// scripts/test-foundation-input-validation.mjs
// Behavioral suite for foundationInputValidation — the input-honesty gate.
// Every check in this module exists because a malformed input would otherwise
// silently misprice money: a stored cabinet quantity of 0 repriced to one
// under the ported `|| 1`, a missing unit cost laundered to $0, a bogus
// excavation method pricing the equipment branch, a negative override
// becoming free material. The suite pins each anti-silent-repricing behavior
// plus the escape hatches that are deliberate (explicit 0 overrides are
// legitimate, fractional positive cabinet counts bill at face value).
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationInputValidation.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/inval', { recursive: true });
fs.writeFileSync('.audit-work/inval/iv.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/inval/iv.bundle.mjs')).href);
const { foundationItemInputIssues, signageCabinetInputIssues, foundationProjectInputIssues } = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const codes = (issues) => issues.map((i) => i.code);
const spread = (extra = {}) => ({
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 36, depth_inches: 12, quantity: 1, ...extra,
});
const pillar = (extra = {}) => ({
  component_id: 'it1', foundation_type: 'pillar',
  diameter: 24, depth_inches: 48, quantity: 1, ...extra,
});

// ─── item dimension/type validation ─────────────────────────────────────────
ok('IV1 a well-formed spread item is clean', () => {
  assert.deepEqual(foundationItemInputIssues(spread()), []);
  assert.deepEqual(foundationItemInputIssues(pillar()), []);
});
ok('IV2 unknown types and malformed dimensions are held, never silently priced', () => {
  assert.ok(codes(foundationItemInputIssues(spread({ foundation_type: 'blob' }))).includes('foundation_type_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ length_inches: 0 }))).includes('foundation_dimension_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ width_inches: -5 }))).includes('foundation_dimension_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ depth_inches: 'abc' }))).includes('foundation_dimension_invalid'));
});
ok('IV3 field applicability is per-type — pillar fields never gate a spread', () => {
  // A pillar missing its diameter is held…
  assert.ok(codes(foundationItemInputIssues(pillar({ diameter: null }))).includes('foundation_dimension_invalid'));
  // …but a spread footing never needs a diameter, and a pillar never needs length/width.
  assert.deepEqual(foundationItemInputIssues(spread({ diameter: undefined })), []);
  assert.deepEqual(foundationItemInputIssues(pillar({ length_inches: undefined, width_inches: undefined })), []);
});
ok('IV4 quantity must be a positive whole number', () => {
  assert.ok(codes(foundationItemInputIssues(spread({ quantity: 0 }))).includes('foundation_quantity_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ quantity: 2.5 }))).includes('foundation_quantity_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ quantity: -1 }))).includes('foundation_quantity_invalid'));
  assert.deepEqual(foundationItemInputIssues(spread({ quantity: 3 })), []);
  assert.deepEqual(foundationItemInputIssues(spread({ quantity: undefined })), [], 'absent quantity keeps the ported default');
});
ok('IV5 a recorded bogus excavation method is held — absent is fine', () => {
  assert.ok(codes(foundationItemInputIssues(spread({ excavation_method: 'dynamite' }))).includes('foundation_excavation_method_invalid'));
  assert.deepEqual(foundationItemInputIssues(spread({ excavation_method: undefined })), []);
  assert.deepEqual(foundationItemInputIssues(spread({ excavation_method: '' })), [], 'blank means unset');
  assert.deepEqual(foundationItemInputIssues(spread({ excavation_method: 'hand_dig' })), []);
  assert.deepEqual(foundationItemInputIssues(spread({ excavation_method: 'equipment_excavation' })), []);
});

// ─── overrides: the anti-free-material gate ─────────────────────────────────
ok('IV6 negative or malformed overrides are held — never free material', () => {
  assert.ok(codes(foundationItemInputIssues(spread({ custom_concrete_cost_per_cy: -10 }))).includes('foundation_override_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ custom_rebar_qty: 'xyz' }))).includes('foundation_override_invalid'));
  assert.ok(codes(foundationItemInputIssues(spread({ custom_excavation_rate: -0.01 }))).includes('foundation_override_invalid'));
});
ok('IV7 explicit zero overrides are legitimate — absent skips the check', () => {
  assert.deepEqual(foundationItemInputIssues(spread({ custom_concrete_cost_per_cy: 0 })), [],
    'a deliberate free-concrete override is an authored decision');
  assert.deepEqual(foundationItemInputIssues(spread({ custom_forming_rate: null })), [], 'null means no override');
  assert.deepEqual(foundationItemInputIssues(spread({ custom_forming_qty: undefined })), []);
});

// ─── reinforcement dispatch ─────────────────────────────────────────────────
ok('IV8 unsupported reinforcement versions are held rather than silently recalculated', () => {
  const issues = foundationItemInputIssues(spread({ reinforcement_calculation_version: 3 }));
  assert.ok(codes(issues).includes('foundation_reinforcement_version_unsupported'));
});
ok('IV9 legacy rebar fields validate only when rebar is enabled', () => {
  const on = spread({ include_rebar: true, rebar_spacing_length: 0 });
  assert.ok(codes(foundationItemInputIssues(on)).includes('foundation_rebar_spacing_invalid'));
  const off = spread({ include_rebar: false, rebar_spacing_length: 0 });
  assert.deepEqual(foundationItemInputIssues(off), [], 'disabled rebar never gates on absent spacing');
});
ok('IV10 pillar hoop diameter cannot exceed the foundation diameter', () => {
  const bad = pillar({ include_rebar: true, pillar_rebar_hoop_diameter: 30 });
  assert.ok(codes(foundationItemInputIssues(bad)).includes('foundation_rebar_diameter_invalid'));
  const fine = pillar({ include_rebar: true, pillar_rebar_hoop_diameter: 20 });
  assert.deepEqual(foundationItemInputIssues(fine), []);
});
ok('IV11 v2 items report their own design errors, not legacy field checks', () => {
  // A v2 item with garbage legacy fields but no design errors yet surfaces
  // the v2 model's own issues rather than the legacy spacing checks.
  const item = spread({
    reinforcement_calculation_version: 2, include_rebar: true,
    rebar_spacing_length: 0, // garbage legacy field — must NOT produce legacy codes
  });
  const issues = foundationItemInputIssues(item);
  assert.ok(!codes(issues).includes('foundation_rebar_spacing_invalid'),
    'v2 never gates on fields it does not consume');
});

// ─── cabinets: the ported-||-rewrite holes ─────────────────────────────────
ok('IV12 a stored zero cabinet quantity is held — never silently repriced to one', () => {
  const issues = signageCabinetInputIssues({ quantity: 0, unit_cost: 100 });
  assert.ok(codes(issues).includes('signage_cabinet_quantity_unavailable'));
});
ok('IV13 fractional positive quantities bill at face value — never silently repriced', () => {
  assert.deepEqual(signageCabinetInputIssues({ quantity: 2.5, unit_cost: 100 }), []);
  assert.deepEqual(signageCabinetInputIssues({ quantity: undefined, unit_cost: 100 }), [], 'absent keeps the single-cabinet default');
  assert.deepEqual(signageCabinetInputIssues({ quantity: '', unit_cost: 100 }), [], 'blank keeps the default');
});
ok('IV14 a missing unit cost is never a free cabinet — explicit zero is', () => {
  assert.ok(codes(signageCabinetInputIssues({ quantity: 1, unit_cost: undefined })).includes('signage_cabinet_price_unavailable'));
  assert.ok(codes(signageCabinetInputIssues({ quantity: 1, unit_cost: null })).includes('signage_cabinet_price_unavailable'));
  assert.ok(codes(signageCabinetInputIssues({ quantity: 1, unit_cost: 'abc' })).includes('signage_cabinet_price_unavailable'));
  assert.deepEqual(signageCabinetInputIssues({ quantity: 1, unit_cost: 0 }), [],
    'a deliberate recorded 0 is a legitimate free cabinet');
  assert.ok(codes(signageCabinetInputIssues({ quantity: 1, unit_cost: -5 })).includes('signage_cabinet_price_unavailable'),
    'a negative price is held — negative money never bills');
});

// ─── project-level composition ──────────────────────────────────────────────
ok('IV15 an invalid project default excavation method propagates to inheriting items only', () => {
  const project = {
    excavation_method: 'dynamite',
    items: [
      spread({ component_id: 'inherits' }), // no own method → inherits → held
      spread({ component_id: 'own', excavation_method: 'hand_dig' }), // own valid method → clean
    ],
  };
  const issues = foundationProjectInputIssues(project);
  const itemIssues = issues.filter((i) => i.field === 'excavation_method');
  assert.ok(itemIssues.some((i) => i.componentId === 'inherits'), 'the inheriting item is held');
  assert.ok(!itemIssues.some((i) => i.componentId === 'own'), 'the item with its own method is clean');
  assert.ok(itemIssues.some((i) => i.index === null), 'the project default itself is named');
});
ok('IV16 a malformed landscape record is unavailable — never a silent $0', () => {
  const issues = foundationProjectInputIssues({ items: [], landscape: 'oops-a-string' });
  assert.ok(codes(issues).includes('landscape_unavailable'));
  assert.ok(!codes(foundationProjectInputIssues({ items: [], landscape: undefined })).includes('landscape_unavailable'),
    'absent landscape is no landscape');
});
ok('IV17 non-array items throw — never silently enumerate garbage', () => {
  assert.throws(() => foundationProjectInputIssues({ items: 'not-array' }), /array/);
});
ok('IV18 issues carry stable structured identity for downstream surfacing', () => {
  const [issue] = foundationItemInputIssues(spread({ length_inches: -1 }), 2);
  assert.equal(issue.kind, 'foundation');
  assert.equal(issue.index, 2, 'index rides for panel surfacing');
  assert.equal(issue.componentId, 'it1');
  assert.equal(issue.field, 'length_inches');
  assert.ok(issue.message.startsWith('Foundation 3:'), 'display message is 1-indexed');
});

console.log(`foundation-input-validation passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
