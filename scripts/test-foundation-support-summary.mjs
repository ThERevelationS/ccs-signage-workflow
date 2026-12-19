// scripts/test-foundation-support-summary.mjs
// Behavioral coverage for foundationSupportDerivationSummary — the editor
// readout projection. Raw draft strings in, prepared-model derivation out;
// never throws, never invents. Pure synthetic; no I/O, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSupportDerivationSummary.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/foundation-summary01', { recursive: true });
fs.writeFileSync('.audit-work/foundation-summary01/summary.bundle.mjs', bundle.outputFiles[0].text);
const { foundationSupportDerivationSummary } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-summary01/summary.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1, include_rebar: true,
};
// The draft carries RAW STRINGS exactly as the editor holds them.
const draft = (supports, mats) => ({
  schema_version: 1,
  design: {
    version: 2, bar_diameter_inches: '0.5',
    cover_inches: { side: '3', top: '3', bottom: '3' },
    supports,
    spread: { mats: mats ?? [{ id: 'm1', bearing_elevation_inches: '3', max_spacing_x_inches: '12', max_spacing_z_inches: '12' }], inter_mat_ties: [] },
  },
  material: { kind: 'catalog', inventory_id: 'rebar1' },
  overrides: { quantity_ft: null, cost_per_ft: null },
});

ok('raw string drafts derive the modeled count through the prepared seam', () => {
  const s = foundationSupportDerivationSummary(item, draft({ mode: 'auto', spacing_inches: '24' }));
  assert.equal(s.state, 'modeled');
  assert.equal(s.count, 25);
  assert.equal(s.perMat.length, 1);
  assert.equal(s.perMat[0].mat_id, 'm1');
  assert.equal(s.perMat[0].count, 25);
  assert.equal(s.perMat[0].height_inches, 3);
  assert.equal(s.spacingInches, 24);
  assert.equal(s.spacingDerived, false);
});
ok('auto without authored spacing reports the ceiling-derived basis', () => {
  const s = foundationSupportDerivationSummary(item, draft({ mode: 'auto', spacing_inches: '' }));
  assert.equal(s.state, 'modeled');
  assert.equal(s.count, 16, '36in ceiling grid');
  assert.equal(s.spacingInches, null);
  assert.equal(s.spacingDerived, true);
});
ok('manual with valid spacing derives identically', () => {
  const s = foundationSupportDerivationSummary(item, draft({ mode: 'manual', spacing_inches: '24' }));
  assert.equal(s.state, 'modeled');
  assert.equal(s.count, 25);
});
ok('manual without spacing or placements derives nothing and never fabricates', () => {
  // The missing-input design is incomplete — the honest state, since the user
  // must still author spacing or placements before anything can derive.
  const s = foundationSupportDerivationSummary(item, draft({ mode: 'manual', spacing_inches: '' }));
  assert.notEqual(s.state, 'modeled');
  assert.equal(s.count, null);
});
ok('off and unconfigured modes pass through without computing', () => {
  assert.equal(foundationSupportDerivationSummary(item, draft({ mode: 'off', reason: 'mud slab' })).state, 'off');
  assert.equal(foundationSupportDerivationSummary(item, draft({ mode: 'unconfigured' })).state, 'unconfigured');
});
ok('incomplete designs report incomplete, never a fabricated count', () => {
  const broken = draft({ mode: 'auto', spacing_inches: '24' });
  broken.design.cover_inches.side = '';
  const s = foundationSupportDerivationSummary(item, broken);
  assert.equal(s.state, 'incomplete');
  assert.equal(s.count, null);
});
ok('pillar items never report modeled support counts in this version', () => {
  const pillar = { ...item, foundation_type: 'pillar', diameter: 36 };
  const s = foundationSupportDerivationSummary(pillar, draft({ mode: 'auto', spacing_inches: '24' }));
  assert.notEqual(s.state, 'modeled');
  assert.equal(s.count, null);
});
ok('multi-mat designs report per-mat breakdown', () => {
  const mats = [
    { id: 'm1', bearing_elevation_inches: '3', max_spacing_x_inches: '12', max_spacing_z_inches: '12' },
    { id: 'm2', bearing_elevation_inches: '7.5', max_spacing_x_inches: '12', max_spacing_z_inches: '12' },
  ];
  const s = foundationSupportDerivationSummary(item, draft({ mode: 'auto', spacing_inches: '24' }, mats));
  assert.equal(s.state, 'modeled');
  assert.equal(s.perMat.length, 2);
  assert.equal(s.count, 50);
  assert.equal(s.perMat[1].height_inches, 7.5);
});
ok('malformed inputs never throw', () => {
  assert.doesNotThrow(() => foundationSupportDerivationSummary(null, null));
  assert.doesNotThrow(() => foundationSupportDerivationSummary(undefined, undefined));
  assert.doesNotThrow(() => foundationSupportDerivationSummary(item, { design: null }));
  assert.equal(foundationSupportDerivationSummary(null, null).state, 'unconfigured');
});
ok('explicit placements derive the authored count', () => {
  const d = draft({ mode: 'manual', spacing_inches: '', placements: [
    { mat_id: 'm1', x_inches: '12', z_inches: '12' },
    { mat_id: 'm1', x_inches: '24', z_inches: '24' },
  ] });
  const s = foundationSupportDerivationSummary(item, d);
  assert.equal(s.state, 'modeled');
  assert.equal(s.count, 2);
});

console.log(`foundation-support-summary passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
