// scripts/test-foundation-scene-xform-equipment.mjs
// Behavioral suite for foundationSceneTransforms + foundationEquipmentBindings.
//   Transforms: plan/screen/world coordinate math — geometry written through
//     these transforms becomes dimension money, so round-trips must be exact.
//   Equipment bindings: the anti-silent-repricing resolution layer — a
//     recorded zero-count attachment bills nothing (never the ported ||1
//     rewrite to one), inactive/deleted catalog rows are held, and the
//     legacy storage precedence is preserved exactly.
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
  fs.mkdirSync('.audit-work/xeq', { recursive: true });
  fs.writeFileSync(`.audit-work/xeq/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/xeq/${out}`)).href);
};
const xf = await build('src/components/estimator/foundation/foundationSceneTransforms.js', 'xf.bundle.mjs');
const eq = await build('src/components/estimator/foundation/foundationEquipmentBindings.js', 'eq.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ─── plan/screen round-trips ────────────────────────────────────────────────
ok('TX1 screen→plan→screen round-trips exactly', () => {
  const view = xf.planViewForViewport({ viewport: { width: 800, height: 600 } });
  assert.ok(view, 'view resolves');
  for (const [sx, sy] of [[100, 100], [400, 300], [799, 599]]) {
    const plan = xf.screenToPlan(view, sx, sy);
    assert.ok(plan, `screen (${sx},${sy}) maps into plan`);
    const back = xf.planToScreen(view, plan.x_inches, plan.z_inches);
    assert.ok(near(back.x, sx, 1e-6) && near(back.y, sy, 1e-6), `round-trips (${back.x},${back.y})`);
  }
});
ok('TX2 malformed viewports and rects null honestly — never a fabricated transform', () => {
  assert.equal(xf.planViewForViewport({ viewport: { width: 0, height: 600 } }), null);
  assert.equal(xf.planViewForViewport({ viewport: null }), null);
  assert.equal(xf.planViewFromElementRect({ left: 0, top: 0, width: -5, height: 100 }), null);
  assert.equal(xf.planViewFromElementRect(null), null);
});
ok('TX3 contain-fit never distorts — uniform scale in both axes', () => {
  const view = xf.planViewForViewport({ viewport: { width: 800, height: 200 } });
  assert.ok(near(view.scaleX, view.scaleY), 'letterboxed fit keeps aspect — unlike the element-rect path');
});
ok('TX4 zoom clamps at the documented range', () => {
  assert.equal(xf.clampZoomValue(0.01), 0.5);
  assert.equal(xf.clampZoomValue(99), 2);
  assert.equal(xf.clampZoomValue(1.25), 1.25);
});

// ─── rotation frames ────────────────────────────────────────────────────────
ok('TX5 frame local→plan→local round-trips at arbitrary rotations', () => {
  for (const deg of [0, 30, 90, 137.5, 359]) {
    const frame = xf.planFrameForRect({ corner: { x: 10, z: 20 }, size: { width: 48, depth: 36 }, rotationDegrees: deg });
    assert.ok(frame, `frame at ${deg}°`);
    for (const local of [{ lx: 0, lz: 0 }, { lx: 24, lz: 18 }, { lx: -24, lz: -18 }]) {
      const plan = xf.frameLocalToPlan(frame, local);
      const back = xf.planToFrameLocal(frame, plan);
      assert.ok(near(back.lx, local.lx, 1e-9) && near(back.lz, local.lz, 1e-9), `${deg}° local round-trip`);
    }
  }
});
ok('TX6 rotation math is exact at right angles — center preservation', () => {
  // A point 10 inches east of center, rotated +90° (CSS: +x toward +z), lands 10 inches south.
  const rotated = xf.rotatePlanPointAbout({ x: 110, z: 100 }, { x: 100, z: 100 }, 90);
  assert.ok(near(rotated.x, 100, 1e-9) && near(rotated.z, 110, 1e-9), `+90° maps east→south (got ${rotated.x},${rotated.z})`);
  // The center itself never moves under any rotation.
  const center = xf.rotatePlanPointAbout({ x: 100, z: 100 }, { x: 100, z: 100 }, 47);
  assert.ok(near(center.x, 100) && near(center.z, 100), 'center invariant');
  // 360° is the identity.
  const full = xf.rotatePlanPointAbout({ x: 137, z: 42 }, { x: 100, z: 100 }, 360);
  assert.ok(near(full.x, 137, 1e-9) && near(full.z, 42, 1e-9), 'full turn identity');
});
ok('TX7 unrotated frame corners are the exact rect corners', () => {
  const frame = xf.planFrameForRect({ corner: { x: 0, z: 0 }, size: { width: 48, depth: 36 }, rotationDegrees: 0 });
  const corners = xf.framePlanCorners(frame, { width: 48, depth: 36 });
  assert.ok(near(corners.nw.x, 0) && near(corners.nw.z, 0), 'nw at origin');
  assert.ok(near(corners.se.x, 48) && near(corners.se.z, 36), 'se at the far corner');
});
ok('TX8 malformed frames and sizes null honestly', () => {
  assert.equal(xf.planFrameForRect({ corner: { x: 0, z: 0 }, size: { width: 0, depth: 36 } }), null, 'zero-width refuses');
  assert.equal(xf.planFrameForRect({ corner: null, size: { width: 48, depth: 36 } }), null);
  assert.equal(xf.planToFrameLocal(null, { x: 0, z: 0 }), null);
});

// ─── world conversion ───────────────────────────────────────────────────────
ok('TX9 plan↔world round-trips at the exact 12:1 inch-foot scale', () => {
  const world = xf.planToWorld({ x: 48, z: 36 }, { elevationInches: 24 });
  assert.ok(near(world.x, 4) && near(world.z, 3) && near(world.y, 2), 'inches → feet exactly');
  const back = xf.worldToPlan(world);
  assert.ok(near(back.x_inches, 48) && near(back.z_inches, 36) && near(back.elevation_inches, 24), 'world → plan inverts');
  assert.equal(xf.planToWorld(null), null, 'malformed input nulls');
  assert.equal(xf.worldToPlan({ x: 'bad', z: 1 }), null);
});

// ─── equipment bindings ─────────────────────────────────────────────────────
const inventory = [
  { id: 'eq1', material_type: 'equipment', rental_rate: 100 },
  { id: 'att1', material_type: 'attachment' },
  { id: 'att-dead', material_type: 'attachment', deleted: true },
  { id: 'att-inactive', material_type: 'attachment', show_in_foundation: false },
];
ok('EQ1 storage precedence is exactly normalized → counts → legacy ids', () => {
  const both = eq.resolveFoundationEquipment({
    equipment_id: 'eq1',
    attachments: [{ id: 'att1', qty: 2 }],
    attachment_counts: { att1: 5 },
    attachment_ids: ['att1'],
  }, inventory);
  assert.equal(both.attachmentMode, 'normalized', 'the authored array wins over both legacy shapes');
  const countsOnly = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachment_counts: { att1: 5 }, attachment_ids: ['att1'] }, inventory);
  assert.equal(countsOnly.attachmentMode, 'counts');
  const legacyOnly = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachment_ids: ['att1'] }, inventory);
  assert.equal(legacyOnly.attachmentMode, 'legacy_ids');
  assert.equal(legacyOnly.attachmentRows[0].quantity, 1, 'legacy ids carry the implicit single count');
});
ok('EQ2 a recorded zero attachment count is preserved — never repriced to one', () => {
  const r = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachments: [{ id: 'att1', qty: 0 }] }, inventory);
  assert.equal(r.attachmentRows[0].quantity, 0, '?? keeps the recorded 0 — a zero-count row bills nothing');
  const absent = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachments: [{ id: 'att1' }] }, inventory);
  assert.equal(absent.attachmentRows[0].quantity, 1, 'absent quantity defaults to one');
});
ok('EQ3 resolved-but-deleted/inactive catalog rows are held, never silently priced', () => {
  const dead = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachments: [{ id: 'att-dead', qty: 1 }] }, inventory);
  assert.ok(dead.issues.some((i) => i.code === 'catalog_item_deleted'), 'deleted row flags');
  const inactive = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachments: [{ id: 'att-inactive', qty: 1 }] }, inventory);
  assert.ok(inactive.issues.some((i) => i.code === 'catalog_item_inactive'), 'inactive row flags');
  const active = eq.resolveFoundationEquipment({ equipment_id: 'eq1', attachments: [{ id: 'att1', qty: 1 }] }, inventory);
  assert.deepEqual(active.issues, [], 'active rows resolve clean');
});
ok('EQ4 missing equipment rows surface as unresolved, never as zero-cost equipment', () => {
  const r = eq.resolveFoundationEquipment({ equipment_id: 'nonexistent', attachments: [] }, inventory);
  assert.equal(r.equipment, undefined, 'no phantom equipment object');
});
ok('EQ5 setFoundationEquipmentCount writes the authored storage shape', () => {
  const entry = { equipment_id: 'eq1', attachments: [{ id: 'att1', qty: 1 }] };
  const updated = eq.setFoundationEquipmentCount(entry, { kind: 'attachment', id: 'att1', quantity: 3 });
  const row = (updated.attachments || []).find((a) => (a.id || a.inventory_id) === 'att1');
  assert.ok(row, 'the attachment row exists in the written shape');
  assert.equal(row.qty ?? row.quantity, 3, 'the count lands');
});

console.log(`foundation-scene-xform-equipment passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
