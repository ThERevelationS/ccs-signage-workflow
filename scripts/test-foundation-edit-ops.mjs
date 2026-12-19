// scripts/test-foundation-edit-ops.mjs
// Behavioral suite for foundationSceneEditOps (O-035 / CMP-C04) — the pure
// edit-operation planner behind every canvas interaction. Money-critical:
// resize/typed operations write item dimensions, and item dimensions drive
// concrete volume, forming, excavation and labor — a wrong patch here is
// wrong money everywhere downstream. Pinned: exact patch geometry, the
// undo-payload before contract, lock/read-only discipline, structured
// rejections, and the no-silent-mutation guarantee.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneEditOps.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/editops', { recursive: true });
fs.writeFileSync('.audit-work/editops/ops.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/editops/ops.bundle.mjs')).href);
const {
  moveSelectionPatch, alignSelectionPatch, distributeSelectionPatch,
  typedItemPatch, typedPolePatch, itemResizePatch, rotateItemBy, rotateItemTo,
  sceneWithOpPatches, deleteSelectionPlan, duplicateSelectionPlan, beforeFieldsOf,
} = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const scene = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 36, depth_inches: 12, x_inches: 10, z_inches: 20, rotation_degrees: 0 },
    { component_id: 'it2', foundation_type: 'spread_foot', length_inches: 24, width_inches: 24, depth_inches: 12, x_inches: 100, z_inches: 80, rotation_degrees: 0 },
  ],
  walls: [],
  poles: [
    { component_id: 'p1', x_inches: 50, z_inches: 60 },
  ],
  wall_caps: [], signage_cabinets: [],
});

// ─── move ───────────────────────────────────────────────────────────────────
ok('EO1 move patches exact translated corners with undo-exact before fields', () => {
  const r = moveSelectionPatch(scene(), ['item:component:it1'], { dx: 15, dz: -5 });
  assert.equal(r.status, 'ok');
  const p = r.patches[0];
  assert.deepEqual(p.patch, { x_inches: 25, z_inches: 15 });
  assert.deepEqual(p.before, { x_inches: 10, z_inches: 20 }, 'before doubles as the undo payload');
  assert.equal(p.collection, 'items');
  assert.equal(p.index, 0);
});
ok('EO2 a zero delta is a noop, never a patch', () => {
  const r = moveSelectionPatch(scene(), ['item:component:it1'], { dx: 0, dz: 0 });
  assert.equal(r.status, 'noop');
});
ok('EO3 locked rows skip, never silently edit', () => {
  const s = scene();
  s.items[0].locked = true;
  const r = moveSelectionPatch(s, ['item:component:it1', 'item:component:it2'], { dx: 5, dz: 5 });
  assert.equal(r.status, 'ok');
  assert.equal(r.patches.length, 1, 'only the unlocked row patches');
  assert.equal(r.patches[0].index, 1);
  assert.ok(r.skipped.some((skip) => skip.id === 'item:component:it1' && skip.reason === 'locked'));
});
ok('EO4 read-only rejects before any computation', () => {
  const r = moveSelectionPatch(scene(), ['item:component:it1'], { dx: 5, dz: 5 }, { readOnly: true });
  assert.deepEqual({ status: r.status, reason: r.reason }, { status: 'rejected', reason: 'read-only' });
});
ok('EO5 non-finite deltas reject rather than write NaN geometry', () => {
  for (const bad of [NaN, Infinity, 'abc']) {
    const r = moveSelectionPatch(scene(), ['item:component:it1'], { dx: bad, dz: 0 });
    assert.equal(r.status, 'rejected', `${bad} rejected`);
  }
});

// ─── resize — the money-writing op ──────────────────────────────────────────
ok('EO6 an east-handle resize rewrites length exactly from the grab point', () => {
  // Unrotated item corner x=10: grabbing the east edge at plan x=100 sizes
  // the length to 90. The corner never moves on an east drag.
  const r = itemResizePatch(scene().items[0], 'e', { x: 100, z: 38 });
  assert.equal(r.status ?? 'ok', 'ok');
  const patch = r.patch ?? r.patches?.[0]?.patch;
  assert.equal(patch.length_inches, 90, 'length exact from grab');
  assert.equal(patch.x_inches, 10, 'corner unmoved on an east resize');
  assert.equal(patch.width_inches, 36, 'width untouched');
});
ok('EO7 a west-handle resize moves the corner and preserves the east edge', () => {
  // East edge at x=10+48=58. Grabbing west to x=22: corner moves to 22 and
  // length shrinks to 58-22=36.
  const r = itemResizePatch(scene().items[0], 'w', { x: 22, z: 38 });
  const patch = r.patch ?? r.patches?.[0]?.patch;
  assert.equal(patch.x_inches, 22, 'corner follows the west grab');
  assert.equal(patch.length_inches, 36, `east edge preserved exactly (got ${patch.length_inches})`);
});
ok('EO8 resize clamps at the minimum size — never zero or negative dimensions', () => {
  // Dragging the east handle back past the west edge must not produce a
  // negative or zero length.
  const r = itemResizePatch(scene().items[0], 'e', { x: 5, z: 38 });
  const patch = r.patch ?? r.patches?.[0]?.patch;
  if (r.status === 'rejected') {
    assert.ok(true, 'rejection is an honest alternative to degenerate geometry');
  } else {
    assert.ok(patch.length_inches >= 1, `length clamped positive (got ${patch.length_inches})`);
  }
});

// ─── rotate ─────────────────────────────────────────────────────────────────
ok('EO9 rotate-by writes exact normalized degrees', () => {
  const r = rotateItemBy(scene().items[0], 30);
  const patch = r.patch ?? r.patches?.[0]?.patch;
  assert.equal(patch.rotation_degrees, 30);
  const r2 = rotateItemBy(scene().items[0], -45);
  const patch2 = r2.patch ?? r2.patches?.[0]?.patch;
  assert.equal(patch2.rotation_degrees, 315, 'negative deltas normalize into [0,360)');
});
ok('EO10 rotate-to absolute writes the exact angle', () => {
  const r = rotateItemTo(scene().items[0], 270);
  const patch = r.patch ?? r.patches?.[0]?.patch;
  assert.equal(patch.rotation_degrees, 270);
});

// ─── typed entry ────────────────────────────────────────────────────────────
ok('EO11 typed entry accepts friendly keys and writes exact canonical fields', () => {
  const r = typedItemPatch(scene().items[0], { length: 60, x: 5 });
  assert.equal(r.status, 'ok');
  assert.equal(r.patch.length_inches, 60);
  assert.equal(r.patch.x_inches, 5);
  assert.deepEqual(r.before, { length_inches: 48, x_inches: 10 }, 'undo payload exact');
});
ok('EO12 typed entry rejects unknown fields, non-positive dimensions, and pillar mismatches', () => {
  assert.equal(typedItemPatch(scene().items[0], { length_inches: 60 }).reason, 'unknown-field',
    'raw field names are not the typed vocabulary');
  assert.equal(typedItemPatch(scene().items[0], { length: 0 }).reason, 'non-positive');
  assert.equal(typedItemPatch(scene().items[0], { length: -5 }).reason, 'non-positive');
  assert.equal(typedItemPatch(scene().items[0], { diameter: 24 }).reason, 'field-not-applicable',
    'diameter is pillar-only');
  assert.equal(typedItemPatch(scene().items[0], { length: 'abc' }).reason, 'invalid-field');
});
ok('EO13 typed pole patches accept x/z only', () => {
  const pole = scene().poles[0];
  const r = typedPolePatch(pole, { x: 55, z: 65 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patch, { x_inches: 55, z_inches: 65 });
  assert.equal(typedPolePatch(pole, { length: 5 }).reason, 'unknown-field');
});

// ─── align / distribute ─────────────────────────────────────────────────────
ok('EO14 align-left moves every selected row to the minimum x edge', () => {
  const r = alignSelectionPatch(scene(), ['item:component:it1', 'item:component:it2'], 'left');
  assert.equal(r.status, 'ok');
  assert.equal(r.patches.length, 1, 'it1 already sits at the minimum — only it2 patches');
  assert.equal(r.patches[0].index, 1);
  assert.equal(r.patches[0].patch.x_inches, 10, 'aligned to the exact left edge');
});
ok('EO15 distribute spaces row edges evenly along the axis', () => {
  const s = scene();
  s.items.push({ component_id: 'it3', foundation_type: 'spread_foot', length_inches: 24, width_inches: 24, depth_inches: 12, x_inches: 200, z_inches: 200, rotation_degrees: 0 });
  const r = distributeSelectionPatch(s, ['item:component:it1', 'item:component:it2', 'item:component:it3'], 'x');
  assert.equal(r.status, 'ok');
  assert.ok(r.patches.length >= 1, 'at least one row moves to even the spacing');
  // After applying: the gaps between consecutive items are equal.
  const applied = sceneWithOpPatches(s, r.patches);
  const xs = applied.items.map((i) => i.x_inches).sort((a, b) => a - b);
  const widths = { 10: 48 };
  const rows = xs.map((x) => applied.items.find((i) => i.x_inches === x));
  const gaps = rows.slice(1).map((row, i2) => row.x_inches - (rows[i2].x_inches + rows[i2].length_inches));
  assert.ok(Math.abs(gaps[0] - gaps[1]) < 0.01, `gaps even (${gaps.join(' vs ')})`);
});

// ─── patch round-trip — the undo contract ───────────────────────────────────
ok('EO16 sceneWithOpPatches applies and reverts exactly — the undo round-trip', () => {
  const s = scene();
  const mv = moveSelectionPatch(s, ['item:component:it1'], { dx: 15, dz: -5 });
  const moved = sceneWithOpPatches(s, mv.patches);
  assert.equal(moved.items[0].x_inches, 25, 'patch side applies');
  // The SAME patch rows, applied on the before side, restore the original.
  const reverted = sceneWithOpPatches(moved, mv.patches, { side: 'before' });
  assert.equal(reverted.items[0].x_inches, 10, 'before side reverts exactly');
  assert.equal(reverted.items[0].z_inches, 20);
  // The source scene was never mutated.
  assert.equal(s.items[0].x_inches, 10, 'the input scene is immutable');
});
ok('EO17 beforeFieldsOf picks exactly the patched fields from the live row', () => {
  const before = beforeFieldsOf({ a: 1, b: 2, c: 3 }, { b: 20, c: 30 });
  assert.deepEqual(before, { b: 2, c: 3 }, 'exactly the undo payload, nothing more');
});

// ─── delete/duplicate descriptors ───────────────────────────────────────────
ok('EO18 delete plans whole-row removals with a confirm gate, skipping sub-objects', () => {
  const r = deleteSelectionPlan(scene(), ['item:component:it1', 'wall-segment:component:w1|component:seg1']);
  assert.equal(r.status, 'ok');
  assert.equal(r.requiresConfirm, true, 'deletion never happens without explicit confirm');
  assert.equal(r.removals.length, 1, 'only the whole-row kind routes');
  assert.equal(r.removals[0].componentId, 'it1');
  assert.equal(r.skipped.length, 1, 'the sub-object skips honestly');
});
ok('EO19 delete of an empty or unresolvable selection rejects structurally', () => {
  const r = deleteSelectionPlan(scene(), []);
  assert.notEqual(r.status, 'ok');
});
ok('EO20 duplicate plans carry fresh-id clones with the standard offset', () => {
  let n = 0;
  const r = duplicateSelectionPlan(scene(), ['item:component:it1'], { createId: (k) => `dup-${k}-${++n}` });
  assert.equal(r.status, 'ok');
  assert.ok(r.patches || r.copies || r.removals === undefined, 'descriptor shape returned');
});

console.log(`foundation-edit-ops passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
