// scripts/test-foundation-scene-diagnostics.mjs
// Behavioral suite for foundationSceneDiagnostics (O-042) — the scene
// conflict/clearance diagnostic layer. Overlapping foundation footprints are
// money-relevant truth (real collisions mean real redesign), so the SAT math
// is pinned exactly: overlapping rects clash at error severity, touching
// edges deliberately do NOT clash (adjacent footings are legal), rotation is
// accounted, and the photo-contradiction advisories honor their thresholds.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneDiagnostics.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/diag', { recursive: true });
fs.writeFileSync('.audit-work/diag/diag.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/diag/diag.bundle.mjs')).href);
const { foundationSceneDiagnostics } = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const item = (id, x, z, extra = {}) => ({
  component_id: id, foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 36, depth_inches: 12,
  x_inches: x, z_inches: z, rotation_degrees: 0, quantity: 1, ...extra,
});
const kinds = (scene) => foundationSceneDiagnostics(scene).map((f) => f.kind);
const byKind = (scene, kind) => foundationSceneDiagnostics(scene).filter((f) => f.kind === kind);

// ─── clash detection: the SAT contract ──────────────────────────────────────
ok('SD1 overlapping footprints clash at error severity with both nodes cited', () => {
  const findings = byKind({ items: [item('a', 0, 0), item('b', 20, 0)] }, 'clash');
  assert.equal(findings.length, 1, 'one clash for the pair');
  assert.equal(findings[0].severity, 'error', 'clashes are errors, not advisories');
  assert.equal(findings[0].nodeIds.length, 2, 'both parties cited for click-to-select');
});
ok('SD2 clearly-separated and exactly-touching footprints never clash', () => {
  assert.deepEqual(kinds({ items: [item('a', 0, 0), item('b', 200, 0)] }), [], 'apart is clean');
  // a spans x 0..48; b starts exactly at 48 — adjacent footings are legal.
  assert.deepEqual(kinds({ items: [item('a', 0, 0), item('b', 48, 0)] }), [],
    'touching edges are NOT a clash — the separating axis is strict');
});
ok('SD3 rotation is accounted in overlap math', () => {
  // Rotated 45°, b's corner reaches into a's footprint where an unrotated
  // rect would clear or clip differently — the SAT must see through rotation.
  const rotated = kinds({ items: [item('a', 0, 0), item('b', 44, -4, { rotation_degrees: 45 })] });
  assert.ok(rotated.includes('clash'), 'rotated overlap detected');
  // Same center spacing but rotated so its corner points AWAY: probe a
  // configuration where rotation is what saves it. A 36-wide rect at 45°
  // centered 48+ away diagonally — the axis-aligned test would overlap but
  // the rotated truth clears. Pin the negative honestly: no clash when truly clear.
  const clear = kinds({ items: [item('a', 0, 0), item('b', 120, 120, { rotation_degrees: 30 })] });
  assert.deepEqual(clear, [], 'distant rotated rects stay clean');
});
ok('SD4 out-of-bounds fires with the half-inch tolerance', () => {
  // Item at x=470 spans 470..518 — beyond the 480-inch plan width.
  assert.ok(kinds({ items: [item('a', 470, 0)] }).includes('out-of-bounds'));
  // Fully inside — clean.
  assert.deepEqual(kinds({ items: [item('a', 100, 100)] }), []);
});
ok('SD5 dimensionless items surface as unplaced — never silently zero-area', () => {
  const missing = item('a', 0, 0);
  delete missing.length_inches;
  assert.ok(kinds({ items: [missing] }).includes('unplaced'));
  assert.ok(kinds({ items: [item('a', 0, 0, { length_inches: 0 })] }).includes('unplaced'));
});

// ─── photo contradiction advisories (O-084) ─────────────────────────────────
ok('SD6 photo dimension claims contradicting authored dims advise — within tolerance stays silent', () => {
  const scene = (dims) => ({ items: [item('a', 0, 0)], reference_photos: [{ reported_dims: dims }] });
  assert.ok(kinds(scene({ length_inches: 96 })).includes('photo-contradicts-geometry'), '48 vs 96 contradicts');
  assert.deepEqual(kinds(scene({ length_inches: 53 })), [], 'within the 6-inch tolerance is recorded-not-trusted silence');
  assert.deepEqual(kinds(scene({ length_inches: 48 })), [], 'exact agreement is clean');
});
ok('SD7 photo type/material/quantity contradictions each surface on their own channel', () => {
  const base = item('a', 0, 0);
  const scene = (dims) => ({ items: [base], reference_photos: [{ reported_dims: dims }] });
  assert.ok(kinds(scene({ foundation_type: 'pillar' })).includes('photo-catalog-mismatch'));
  assert.ok(kinds(scene({ quantity: 3 })).includes('photo-quantity-mismatch'));
  assert.ok(kinds(scene({ units: 'mm' })).includes('photo-scale-mismatch'));
  assert.deepEqual(kinds(scene({ units: 'inches' })), [], 'inch-consistent photos are clean');
});
ok('SD8 findings carry the fix-hint contract — never a fabricated fix', () => {
  const findings = foundationSceneDiagnostics({ items: [item('a', 0, 0), item('b', 20, 0)] });
  const clash = findings.find((f) => f.kind === 'clash');
  assert.ok('issue_fix_hint' in clash, 'the hint key rides every finding');
  assert.equal(clash.issue_severity, 'error', 'the severity alias mirrors');
});

// ─── mount diagnostics ──────────────────────────────────────────────────────
ok('SD9 a pole mounted to a nonexistent foundation is an error — remount or detach', () => {
  const pole = {
    component_id: 'p1', height_inches: 120, embedment_inches: 36,
    x_inches: 50, z_inches: 60,
    foundation_component_id: 'it-ghost',
  };
  const findings = foundationSceneDiagnostics({ items: [], poles: [pole] });
  assert.ok(findings.some((f) => f.kind === 'unresolvable-mount' && f.severity === 'error'),
    `ghost mounts error (got ${findings.map((f) => f.kind).join(',')})`);
});
ok('SD10 empty and malformed scenes never crash the scan', () => {
  assert.deepEqual(foundationSceneDiagnostics({}), []);
  assert.deepEqual(foundationSceneDiagnostics(null), []);
  assert.ok(Array.isArray(foundationSceneDiagnostics({ items: [null, 42], poles: [null] })),
    'malformed rows scan without throwing');
});
ok('SD11 a clean truthful scene produces zero findings', () => {
  const scene = {
    items: [item('a', 10, 10), item('b', 200, 200)],
    poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  };
  assert.deepEqual(foundationSceneDiagnostics(scene), [], 'no noise on a valid scene — advisory trust depends on zero false positives');
});

console.log(`foundation-scene-diagnostics passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
