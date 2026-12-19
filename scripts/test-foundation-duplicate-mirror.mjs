// scripts/test-foundation-duplicate-mirror.mjs
// Behavioral suite for foundationDuplicateMirror (O-094 / CMP-H03) — duplicate
// and mirror transforms over the assembly arrays. The money-critical property:
// cloned children must reference their cloned PARENTS through the remapped ids
// — a cap or cabinet that keeps pointing at the original parent silently
// mis-owns money and geometry. Also pinned: exact reflection math, rotation
// flipping, dependent inclusion, and the no-geometry-writes rule for
// reference-positioned children.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationDuplicateMirror.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/dupmirror', { recursive: true });
fs.writeFileSync('.audit-work/dupmirror/model.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/dupmirror/model.bundle.mjs')).href);
const { duplicateFoundationAssembly, mirrorFoundationAssembly } = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

let seq = 0;
const createId = (kind) => `clone-${kind}-${++seq}`;
const project = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12,
      x_inches: 20, z_inches: 30, rotation_degrees: 0 },
  ],
  walls: [
    { component_id: 'w1', shape: { closed: false,
      points: [{ x: 0, z: 0 }, { x: 100, z: 0 }],
      segments: [{ length: 100, component_id: 'seg1' }] } },
  ],
  poles: [
    { component_id: 'p1', foundation_component_id: 'it1', x_inches: 40, z_inches: 50 },
  ],
  wall_caps: [
    { component_id: 'c1', wall_component_id: 'w1', wall_index: 0, cap_inventory_id: 'cap1', length_inches: 48 },
  ],
  signage_cabinets: [
    { component_id: 'cb1', mount: 'pole', pole_component_id: 'p1', pole_index: 0, unit_cost: 300 },
  ],
});

// ─── duplicate: reference remapping — the money-ownership invariant ─────────
ok('DM1 duplicating an item remaps its pole to the CLONE, never the original', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['it1'], createId });
  assert.equal(r.summary.operation, 'duplicate');
  const newItems = r.patch.items;
  const newPoles = r.patch.poles;
  assert.equal(newItems.length, 2, 'item cloned');
  assert.equal(newPoles.length, 2, 'dependent pole cloned with it');
  const clonedItem = newItems[1];
  const clonedPole = newPoles[1];
  assert.notEqual(clonedItem.component_id, 'it1', 'clone id minted fresh');
  assert.equal(clonedPole.foundation_component_id, clonedItem.component_id,
    'the cloned pole mounts the CLONED item — money ownership rides the copy');
  // The original rows are untouched.
  assert.equal(newItems[0].component_id, 'it1');
  assert.equal(newPoles[0].foundation_component_id, 'it1');
});
ok('DM2 dependent cabinets ride the cloned pole through two remapping hops', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['it1'], createId });
  const cabinets = r.patch.signage_cabinets;
  assert.equal(cabinets.length, 2, 'cabinet cloned as a transitive dependent');
  const clonedPole = r.patch.poles[1];
  assert.equal(cabinets[1].pole_component_id, clonedPole.component_id,
    'cloned cabinet mounts the cloned pole');
  assert.equal(cabinets[1].mount, 'pole', 'mount flavor survives');
  assert.equal(cabinets[1].unit_cost, 300, 'cost data survives the clone verbatim');
});
ok('DM3 duplicating a wall remaps its cap and never geometry-writes the cap', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['w1'], createId });
  const caps = r.patch.wall_caps;
  assert.equal(caps.length, 2, 'cap cloned with the wall');
  const clonedWall = r.patch.walls[1];
  assert.equal(caps[1].wall_component_id, clonedWall.component_id, 'cap remapped to the clone');
  assert.equal(caps[1].wall_index, 1, 'index mirror rebuilt against the new parent position');
  assert.equal(caps[1].cap_inventory_id, 'cap1', 'catalog reference survives verbatim — ids/prices never invented');
  assert.ok(!('x_inches' in caps[1]) && !('x' in (caps[1].shape ?? {})),
    'caps carry no geometry writes — they are reference-positioned');
});
ok('DM4 duplication translates geometry by the offset exactly', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['it1'], createId, offset_inches: { x: 24, z: 12 } });
  const clonedItem = r.patch.items[1];
  assert.equal(clonedItem.x_inches, 44, 'item x +24');
  assert.equal(clonedItem.z_inches, 42, 'item z +12');
  const clonedPole = r.patch.poles[1];
  assert.equal(clonedPole.x_inches, 64, 'pole x +24');
  assert.equal(clonedPole.z_inches, 62, 'pole z +12');
});
ok('DM5 wall points translate, preserving segment lengths exactly', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['w1'], createId, offset_inches: { x: 10, z: 5 } });
  const pts = r.patch.walls[1].shape.points;
  assert.deepEqual(pts[0], { x: 10, z: 5 });
  assert.deepEqual(pts[1], { x: 110, z: 5 });
  const segLen = Math.hypot(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
  assert.equal(segLen, 100, 'translation is an isometry — lengths exact');
});
ok('DM6 include_dependents:false clones only the selected rows', () => {
  const r = duplicateFoundationAssembly(project(), { component_ids: ['it1'], include_dependents: false, createId });
  assert.equal(r.patch.items.length, 2, 'the item itself clones');
  assert.equal(r.patch.poles, undefined,
    'untouched arrays are absent from the patch — merge semantics preserve the existing rows');
  assert.deepEqual(Object.keys(r.patch), ['items'], 'nothing but the selected collection patches');
});
ok('DM7 the source project is never mutated', () => {
  const src = project();
  const snapshot = JSON.stringify(src);
  duplicateFoundationAssembly(src, { component_ids: ['it1'], createId });
  mirrorFoundationAssembly(src, { axis: 'x', at: 100, createId });
  mirrorFoundationAssembly(src, { axis: 'x', at: 100, mode: 'in_place' });
  assert.equal(JSON.stringify(src), snapshot, 'source byte-identical after all three ops');
});

// ─── mirror: exact reflection math ──────────────────────────────────────────
ok('DM8 mirror-copy reflects an item about the line by footprint center', () => {
  // line x=100; item corner x=20 width 48 → x' = 2·100 − 20 − 48 = 132
  const r = mirrorFoundationAssembly(project(), { axis: 'x', at: 100, createId });
  const mirrored = r.patch.items[r.patch.items.length - 1];
  assert.equal(mirrored.x_inches, 132, `reflected corner exact (got ${mirrored.x_inches})`);
  assert.equal(mirrored.z_inches, 30, 'z untouched on an x-axis mirror');
});
ok('DM9 reflection flips rotation sign — orientation reverses', () => {
  const src = project();
  src.items[0].rotation_degrees = 30;
  const r = mirrorFoundationAssembly(src, { axis: 'x', at: 100, createId });
  const mirrored = r.patch.items[r.patch.items.length - 1];
  assert.equal(mirrored.rotation_degrees, 330, 'theta → −theta normalized');
});
ok('DM10 poles reflect as points', () => {
  // line x=100; pole x=40 → x' = 160
  const r = mirrorFoundationAssembly(project(), { axis: 'x', at: 100, createId });
  const mirroredPole = r.patch.poles[r.patch.poles.length - 1];
  assert.equal(mirroredPole.x_inches, 160, `point reflection exact (got ${mirroredPole.x_inches})`);
  assert.equal(mirroredPole.z_inches, 50, 'z untouched');
});
ok('DM11 wall points reflect coordinate-wise with lengths preserved', () => {
  const r = mirrorFoundationAssembly(project(), { axis: 'x', at: 100, createId });
  const pts = r.patch.walls[r.patch.walls.length - 1].shape.points;
  assert.equal(pts[0].x, 200);
  assert.equal(pts[1].x, 100);
  const segLen = Math.hypot(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
  assert.equal(segLen, 100, 'reflection is an isometry — lengths exact');
});
ok('DM12 in_place mode preserves ids so existing references keep working', () => {
  const r = mirrorFoundationAssembly(project(), { axis: 'x', at: 100, mode: 'in_place' });
  assert.equal(r.summary.mode, 'in_place');
  const item = r.patch.items[0];
  assert.equal(item.component_id, 'it1', 'id preserved — caps/cabinets/poles ride unchanged');
  assert.equal(item.x_inches, 132, 'geometry reflected in place');
  assert.equal(r.patch.items.length, 1, 'no rows added in place mode');
});
ok('DM13 edge-anchored mirroring resolves the item edge line', () => {
  // edge_of it1, edge right: the line is x_inches + width = 20 + 48 = 68.
  // Mirroring it1 itself about its own right edge: x' = 2·68 − 20 − 48 = 68.
  const r = mirrorFoundationAssembly(project(), { edge_of: 'it1', edge: 'right', component_ids: ['it1'], include_dependents: false, createId });
  assert.equal(r.summary.at, 68, 'edge line resolved exactly');
  const mirrored = r.patch.items[r.patch.items.length - 1];
  assert.equal(mirrored.x_inches, 68, 'mirror across the right edge butt-joins the copy');
});
ok('DM14 malformed mirror specs throw honestly, never guess a line', () => {
  assert.throws(() => mirrorFoundationAssembly(project(), { axis: 'y', at: 5, createId }), /axis/);
  assert.throws(() => mirrorFoundationAssembly(project(), { edge_of: 'ghost', createId }), /edge_of/);
  assert.throws(() => mirrorFoundationAssembly(project(), { axis: 'x', at: NaN, createId }), /finite/);
});
ok('DM15 cloned ids never collide with existing component ids', () => {
  // A createId factory that repeats itself must still yield collision-free
  // rows — either retried or structuredly failing, never silently duplicated.
  const src = project();
  src.items.push({ component_id: 'clone-items-1', x_inches: 500, z_inches: 500, foundation_type: 'spread_foot', length_inches: 24, width_inches: 24 });
  let n = 0;
  const collidingFactory = (kind) => `clone-${kind}-${++n}`;
  const r = duplicateFoundationAssembly(src, { component_ids: ['it1'], createId: collidingFactory });
  const ids = new Set();
  for (const key of ['items', 'walls', 'poles', 'wall_caps', 'signage_cabinets']) {
    for (const row of r.patch[key] ?? []) {
      if (row.component_id) {
        assert.ok(!ids.has(row.component_id), `duplicate id ${row.component_id} minted`);
        ids.add(row.component_id);
      }
    }
  }
});

console.log(`foundation-duplicate-mirror passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
