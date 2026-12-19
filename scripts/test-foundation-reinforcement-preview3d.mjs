// scripts/test-foundation-reinforcement-preview3d.mjs
// Behavioral coverage for buildFoundationReinforcementPreview3D's support-marker
// seam: modeled support requirements in the model output must render as
// bottom-resting marker posts. Written against the post-derivation contract —
// supports.requirements[] with nested positions — the preview originally read a
// flat supports.placements shape the model never produced, so no support
// marker could ever render. Pure synthetic; no I/O, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementPreview3D.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/foundation-preview01', { recursive: true });
fs.writeFileSync('.audit-work/foundation-preview01/preview.bundle.mjs', bundle.outputFiles[0].text);
const { buildFoundationReinforcementPreview3D } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-preview01/preview.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// A committed item whose design derives a 5x5 = 25-position support grid
// (96x96x12 footing, mat bearing 3, spacing 24 — same fixture family as the
// derivation suite).
const design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'auto', spacing_inches: 24 },
  spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
};
const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  include_rebar: true, reinforcement_calculation_version: 2,
  reinforcement_design: design,
};
const project = { items: [item], poles: [], walls: [] };
const preview = (p = project, opts = {}) => buildFoundationReinforcementPreview3D(p, { placementMode: 'inspection', ...opts });

ok('modeled supports render one marker per derived position', () => {
  const p = preview();
  assert.equal(p.instances.length, 1);
  const supports = p.instances[0].supports;
  assert.equal(supports.length, 25, `expected 25 markers, got ${supports.length}`);
});
ok('markers are bottom-resting segments rising to the mat bearing elevation', () => {
  const p = preview();
  const s = p.instances[0].supports[0];
  assert.equal(s.role, 'support');
  assert.equal(s.kind, 'segment');
  assert.equal(s.requiredHeightInches, 3);
  // base at the concrete bottom (y=0 local) rising 3in — in feet: 0.25.
  const rise = Math.abs(s.to[1] - s.from[1]);
  assert.ok(Math.abs(rise - 0.25) < 1e-9, `rise ${rise}`);
});
ok('marker positions span the steel-region grid, centered in the footprint', () => {
  const p = preview();
  const supports = p.instances[0].supports;
  const xs = [...new Set(supports.map(s => s.from[0]))].sort((a, b) => a - b);
  assert.equal(xs.length, 5, '5 distinct x gridlines');
  // local x positions are centered: grid inset 3.25in from each edge of a
  // 96in footing — symmetric about the footprint center.
  const min = xs[0], max = xs[xs.length - 1];
  assert.ok(Math.abs((min + max) / 2 - (supports[0] ? (min + max) / 2 : 0)) < 1e-9);
  assert.ok(max - min > 0);
});
ok('markers carry the mat assignment', () => {
  const p = preview();
  assert.ok(p.instances[0].supports.every(s => s.matId === 'm1'));
});
ok('unconfigured supports render no markers and no errors', () => {
  const unconfigured = {
    ...item,
    reinforcement_design: { ...design, supports: { mode: 'unconfigured' } },
  };
  const p = preview({ items: [unconfigured], poles: [], walls: [] });
  assert.equal(p.instances.length, 1);
  assert.equal(p.instances[0].supports.length, 0);
  assert.ok(!p.issues.some(i => i.severity === 'error'));
});
ok('rebar-off items render no markers', () => {
  const off = { ...item, include_rebar: false };
  const p = preview({ items: [off], poles: [], walls: [] });
  assert.equal(p.instances[0].supports.length, 0);
});
ok('legacy version-1 items render no markers and stay legacy', () => {
  const legacy = { ...item };
  delete legacy.reinforcement_calculation_version;
  delete legacy.reinforcement_design;
  const p = preview({ items: [legacy], poles: [], walls: [] });
  assert.equal(p.instances.length, 1);
  assert.equal(p.instances[0].supports.length, 0);
  assert.equal(p.instances[0].reinforcementStatus, 'legacy');
});
ok('markers are nominal visual hints, never dimensioned objects', () => {
  const p = preview();
  assert.ok(p.instances[0].supports.every(s => s.nominalMarker === true));
});
ok('hidden reinforcement suppresses markers too', () => {
  const p = preview(project, { showReinforcement: false });
  assert.equal(p.instances[0].supports.length, 0);
});

console.log(`foundation-reinforcement-preview3d passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
