// scripts/test-foundation-basiskey-anchor.mjs
// Behavioral suite for foundationReinforcementBasisKey (canonical staleness
// equality — acceptance CAS depends on exact inequality detection) and
// foundationLandscapeAnchor (the foundation↔landscape coordinate tie — never
// a computed-from-nothing guess on an unconfirmed anchor).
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
  fs.mkdirSync('.audit-work/bka', { recursive: true });
  fs.writeFileSync(`.audit-work/bka/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/bka/${out}`)).href);
};
const { encodeFoundationReinforcementBasis } = await build('src/components/estimator/foundation/foundationReinforcementBasisKey.js', 'bk.bundle.mjs');
const anchor = await build('src/components/estimator/foundation/foundationLandscapeAnchor.js', 'la.bundle.mjs');
const { sanitizeLandscapeAnchor, landscapeAnchorConfirmed, landscapePointToPlan, planPointToLandscape } = anchor;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ─── basis-key canonical encoding ───────────────────────────────────────────
ok('BK1 key order never changes the encoding — staleness is value equality', () => {
  const a = encodeFoundationReinforcementBasis({ x: 1, y: 2, z: { p: 1, q: 2 } });
  const b = encodeFoundationReinforcementBasis({ z: { q: 2, p: 1 }, y: 2, x: 1 });
  assert.equal(a, b, 'sorted keys — insertion order is invisible');
});
ok('BK2 any value difference — however small — changes the encoding', () => {
  const base = { rate: 0.42, hours: 0.02 };
  assert.notEqual(encodeFoundationReinforcementBasis(base), encodeFoundationReinforcementBasis({ ...base, rate: 0.43 }), 'rate drift detected');
  assert.notEqual(encodeFoundationReinforcementBasis(base), encodeFoundationReinforcementBasis({ ...base, extra: null }), 'added keys detected');
  assert.notEqual(encodeFoundationReinforcementBasis({ v: null }), encodeFoundationReinforcementBasis({ v: undefined }), 'null ≠ undefined');
  assert.notEqual(encodeFoundationReinforcementBasis({ v: 0 }), encodeFoundationReinforcementBasis({ v: -0 }), '-0 ≠ 0 exactly');
  assert.notEqual(encodeFoundationReinforcementBasis({ v: '1' }), encodeFoundationReinforcementBasis({ v: 1 }), 'string ≠ number');
});
ok('BK3 arrays are order-sensitive; nested structures encode exactly', () => {
  assert.notEqual(encodeFoundationReinforcementBasis([1, 2]), encodeFoundationReinforcementBasis([2, 1]));
  assert.equal(encodeFoundationReinforcementBasis({ a: [1, { b: [2, 3] }] }), encodeFoundationReinforcementBasis({ a: [1, { b: [2, 3] }] }));
});
ok('BK4 unencodable inputs throw — never a collision-prone fallback', () => {
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => encodeFoundationReinforcementBasis(cyclic), /cycle/);
  assert.throws(() => encodeFoundationReinforcementBasis({ v: NaN }), /nonfinite/);
  assert.throws(() => encodeFoundationReinforcementBasis({ v: Infinity }), /nonfinite/);
  assert.throws(() => encodeFoundationReinforcementBasis({ v: () => {} }), /unsupported/);
  const sparse = [1]; sparse[5] = 2;
  assert.throws(() => encodeFoundationReinforcementBasis(sparse), /dense/);
  assert.throws(() => encodeFoundationReinforcementBasis(new Date()), /plain objects/);
});

// ─── landscape anchor ───────────────────────────────────────────────────────
const confirmed = (extra = {}) => ({
  origin_x_inches: 100, origin_z_inches: 50, rotation_degrees: 0, confirmed: true, ...extra,
});
ok('LA1 an unconfirmed anchor never computes geometry — no invented tie', () => {
  assert.equal(landscapeAnchorConfirmed(null), false);
  assert.equal(landscapeAnchorConfirmed({ origin_x_inches: 100, origin_z_inches: 50, rotation_degrees: 0, confirmed: false }), false);
  assert.equal(landscapeAnchorConfirmed({ confirmed: true, origin_x_inches: null, origin_z_inches: 50 }), false,
    'confirmed without coordinates is not confirmed');
});
ok('LA2 confirmed anchors transform exactly at rotation zero', () => {
  const p = landscapePointToPlan(confirmed(), 20, 30);
  assert.deepEqual(p, { x: 120, z: 80 }, 'translate-only at zero rotation');
  const back = planPointToLandscape(confirmed(), 120, 80);
  assert.ok(Math.abs(back.x - 20) < 1e-9 && Math.abs(back.z - 30) < 1e-9, 'inverse round-trips');
});
ok('LA3 cardinal rotations transform exactly and round-trip', () => {
  for (const deg of [0, 90, 180, 270]) {
    const a = confirmed({ rotation_degrees: deg });
    const forward = landscapePointToPlan(a, 10, 20);
    assert.ok(forward, `${deg}° transforms`);
    const back = planPointToLandscape(a, forward.x, forward.z);
    assert.ok(Math.abs(back.x - 10) < 1e-9 && Math.abs(back.z - 20) < 1e-9, `${deg}° round-trips exactly`);
  }
  // Exact rotation spot-check at 90°: landscape +x rotates onto plan +z.
  const p = landscapePointToPlan(confirmed({ rotation_degrees: 90 }), 10, 0);
  assert.deepEqual(p, { x: 100, z: 60 }, 'documented: rotate-then-translate');
});
ok('LA4 malformed inputs null honestly — never NaN geometry downstream', () => {
  assert.equal(landscapePointToPlan(confirmed(), 'abc', 30), null);
  assert.equal(landscapePointToPlan(null, 20, 30), null);
  assert.equal(planPointToLandscape(confirmed(), null, 30), null);
});
ok('LA5 rotation snaps to the nearest cardinal — anything else unconfirms nothing', () => {
  const a = sanitizeLandscapeAnchor({ origin_x_inches: 0, origin_z_inches: 0, rotation_degrees: 44 });
  assert.equal(a.rotation_degrees, 0, '44° clamps to 0');
  const b = sanitizeLandscapeAnchor({ origin_x_inches: 0, origin_z_inches: 0, rotation_degrees: 100 });
  assert.equal(b.rotation_degrees, 90, '100° clamps to 90');
  assert.equal(a.version, 1, 'versioned');
});
ok('LA6 confirmation metadata survives sanitization verbatim', () => {
  const a = sanitizeLandscapeAnchor({
    origin_x_inches: 5, origin_z_inches: 6, rotation_degrees: 0,
    confirmed: true, confirmed_at: '2026-12-19T00:00:00.000Z',
  });
  assert.equal(a.confirmed, true);
  assert.equal(a.confirmed_at, '2026-12-19T00:00:00.000Z', 'the confirmation provenance rides');
});

console.log(`foundation-basiskey-anchor passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
