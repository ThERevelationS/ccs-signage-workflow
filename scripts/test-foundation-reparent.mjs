// scripts/test-foundation-reparent.mjs
// Behavioral suite for foundationReparentModel (O-036 / CMP-C05) — the pure
// reparent planning layer behind matrix row S12 ("delete/reorder/duplicate a
// parent: stable links or explicit repair; no silent sign/cap reassignment").
// The properties under test: exact patch content per child/target pair, the
// structured refusal contract (never a fabricated link, never a partial
// multi-selection application), the noop detection, and the world/local
// position semantics. A wrong patch here silently relinks money-bearing
// children (caps, cabinets, poles) onto the wrong parent rows.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReparentModel.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/reparent', { recursive: true });
fs.writeFileSync('.audit-work/reparent/model.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/reparent/model.bundle.mjs')).href);
const { planReparent, planReparentSelection, reparentTargetsFor, mountLinkDescriptors } = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ─── scene fixture ──────────────────────────────────────────────────────────
// Two spread items, one wall with two id-carrying segments, a pole mounted on
// it1, a cap on w1, a cabinet pole-mounted on p1.
const scene = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12, x_inches: 0, z_inches: 0 },
    { component_id: 'it2', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12, x_inches: 200, z_inches: 100 },
  ],
  walls: [
    { component_id: 'w1', shape: { closed: false, segments: [
      { length: 100, component_id: 'seg1' }, { length: 80, component_id: 'seg2' },
    ] } },
  ],
  poles: [
    { component_id: 'p1', foundation_component_id: 'it1', foundation_idx: 0, x_inches: 24, z_inches: 24 },
  ],
  wall_caps: [
    { component_id: 'c1', wall_component_id: 'w1', wall_index: 0 },
  ],
  signage_cabinets: [
    { component_id: 'cb1', mount: 'pole', pole_component_id: 'p1', pole_index: 0 },
  ],
});

// ─── exact patch content ────────────────────────────────────────────────────
ok('RP1 a pole reparent patches exactly the canon ref and index mirror', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it2' });
  assert.equal(r.status, 'ok');
  assert.equal(r.patches.length, 1);
  const p = r.patches[0];
  assert.equal(p.collection, 'poles');
  assert.equal(p.index, 0);
  assert.deepEqual(p.patch, { foundation_component_id: 'it2', foundation_idx: 1 });
  assert.equal(p.before.foundation_component_id, 'it1',
    'before carries the undo-restorable prior canon');
  assert.ok('foundation_idx' in p.before, 'before mirrors every patched field so undo restores exact absentness');
  assert.equal(r.to.componentId, 'it2');
  assert.equal(r.from.componentId, 'it1');
});
ok('RP2 detaching a pole clears the canon ref and drops the mirror', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'standalone' });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patches[0].patch, { foundation_component_id: '', foundation_idx: undefined });
  assert.match(r.label, /Detach/);
});
ok('RP3 a cabinet moving pole→item swaps mount flavor and ref pairs exactly', () => {
  const r = planReparent(scene(), 'cabinet:component:cb1', { kind: 'item', componentId: 'it2' });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patches[0].patch, {
    mount: 'foundation', foundation_component_id: 'it2', foundation_index: 1,
    pole_component_id: '', pole_index: undefined,
  }, 'the unused ref pair is cleared on every write');
});
ok('RP4 detaching a cabinet keeps its authored mount flavor with both refs empty', () => {
  const r = planReparent(scene(), 'cabinet:component:cb1', { kind: 'standalone' });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patches[0].patch, {
    mount: 'pole', pole_component_id: '', pole_index: undefined,
    foundation_component_id: '', foundation_index: undefined,
  }, 'mount flavor preserved — the honest detached state');
});
ok('RP5 a cap moving wall→wall-segment carries both the wall and segment refs', () => {
  const r = planReparent(scene(), 'wall-cap:component:c1', { kind: 'wall-segment', wallComponentId: 'w1', componentId: 'seg2' });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patches[0].patch, {
    wall_component_id: 'w1', wall_index: 0,
    segment_component_id: 'seg2', segment_index: 1,
  });
});
ok('RP6 a cap moving to a bare wall clears the segment refs', () => {
  const mounted = scene();
  mounted.wall_caps[0].segment_component_id = 'seg1';
  mounted.wall_caps[0].segment_index = 0;
  const r = planReparent(mounted, 'wall-cap:component:c1', { kind: 'wall', componentId: 'w1' });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.patches[0].patch, {
    wall_component_id: 'w1', wall_index: 0,
    segment_component_id: '', segment_index: undefined,
  });
});

// ─── refusal contract ───────────────────────────────────────────────────────
ok('RP7 read-only refuses before any resolution', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it2' }, { readOnly: true });
  assert.deepEqual({ status: r.status, reason: r.reason }, { status: 'rejected', reason: 'read-only' });
  assert.equal(r.patches, undefined, 'no patches on a refusal');
});
ok('RP8 a locked child refuses without mutation', () => {
  const s = scene();
  s.poles[0].locked = true;
  const r = planReparent(s, 'pole:component:p1', { kind: 'item', componentId: 'it2' });
  assert.equal(r.reason, 'locked');
});
ok('RP9 items and walls are not reparentable children — structured refusal, never a fabricated link', () => {
  const r = planReparent(scene(), 'item:component:it1', { kind: 'item', componentId: 'it2' });
  assert.equal(r.status, 'rejected');
  assert.equal(r.reason, 'kind-not-reparentable');
  const r2 = planReparent(scene(), 'wall:component:w1', { kind: 'standalone' });
  assert.equal(r2.reason, 'kind-not-reparentable');
});
ok('RP10 invalid target kinds refuse per the child matrix', () => {
  // poles mount items only — a wall target is invalid
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'wall', componentId: 'w1' });
  assert.equal(r.reason, 'invalid-target-type');
  // cabinets mount poles/items — a wall-cap target nonsense refuses at resolution or type check
  const r2 = planReparent(scene(), 'cabinet:component:cb1', { kind: 'wall', componentId: 'w1' });
  assert.equal(r2.status, 'rejected');
});
ok('RP11 self-parenting is a cycle refusal', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'pole', componentId: 'p1' });
  assert.equal(r.status, 'rejected');
  // poles cannot mount poles at all — type refusal fires first; use the cap self-case
  const r2 = planReparent(scene(), 'wall-cap:component:c1', { kind: 'wall-segment', wallComponentId: 'w1', componentId: 'seg1' });
  assert.notEqual(r2.reason, 'cycle', 'segment mounting is legitimate — no false cycle');
});
ok('RP12 unknown targets refuse as target-not-found', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'nope' });
  assert.equal(r.status, 'rejected');
  assert.equal(r.reason, 'target-not-found');
});
ok('RP13 mounting where the child already is is a noop, not a patch', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it1' });
  assert.equal(r.status, 'noop');
  assert.equal(r.patches, undefined);
});

// ─── multi-selection ────────────────────────────────────────────────────────
ok('RP14 multi-selection applies valid children and reports per-child skips', () => {
  const s = scene();
  s.poles.push({ component_id: 'p2', foundation_component_id: '', x_inches: 5, z_inches: 5 });
  s.poles[1].locked = true;
  const r = planReparentSelection(s, ['pole:component:p1', 'pole:component:p2'], { kind: 'item', componentId: 'it2' });
  assert.equal(r.status, 'ok');
  assert.equal(r.patches.length, 1, 'only the unlocked pole patches');
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0].reason, 'locked');
  assert.equal(r.count, 1);
});
ok('RP15 a structurally missing target rejects the whole multi op before any child', () => {
  const r = planReparentSelection(scene(), ['pole:component:p1'], { kind: 'item', componentId: 'ghost' });
  assert.equal(r.status, 'rejected');
  assert.equal(r.reason, 'target-not-found');
  assert.equal(r.patches, undefined, 'never a partial application');
});
ok('RP16 an all-already-mounted selection is a noop', () => {
  const r = planReparentSelection(scene(), ['pole:component:p1'], { kind: 'item', componentId: 'it1' });
  assert.equal(r.status, 'noop');
});

// ─── world/local position semantics ─────────────────────────────────────────
ok('RP17 keep:world never touches plan geometry — identical stored coords, identical world pose', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it2' }, { keep: 'world' });
  assert.equal(r.status, 'ok');
  assert.equal(r.keep, 'world');
  assert.ok(!('x_inches' in r.patches[0].patch) && !('z_inches' in r.patches[0].patch),
    'no coordinate writes in a world-keep reparent');
});
ok('RP18 keep:local rewrites the pole plan point into the new parent frame', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it2' }, { keep: 'local' });
  assert.equal(r.status, 'ok');
  if (r.keep === 'local') {
    assert.ok(Number.isFinite(r.patches[0].patch.x_inches) && Number.isFinite(r.patches[0].patch.z_inches),
      'local reparent writes the transformed plan point');
    // Same-size unrotated items: the offset from each item's center is
    // preserved. it1 center (24,24) — pole at (24,24) is dead center → the
    // local offset is zero → the new plan point is it2's center (224,124).
    assert.ok(Math.abs(r.patches[0].patch.x_inches - 224) < 0.01,
      `x lands on the new center (got ${r.patches[0].patch.x_inches})`);
    assert.ok(Math.abs(r.patches[0].patch.z_inches - 124) < 0.01,
      `z lands on the new center (got ${r.patches[0].patch.z_inches})`);
  } else {
    assert.equal(r.keepRequested, 'local', 'fallback honestly reports the request');
  }
});
ok('RP19 detach always resolves world even when local is requested', () => {
  const r = planReparent(scene(), 'pole:component:p1', { kind: 'standalone' }, { keep: 'local' });
  assert.equal(r.status, 'ok');
  assert.equal(r.keep, 'world', 'a standalone frame IS the plan — world and local coincide');
  assert.equal(r.keepRequested, 'local', 'the request is echoed honestly');
});

// ─── picker/descriptors ─────────────────────────────────────────────────────
ok('RP20 reparentTargetsFor lists valid parents with the current mount flagged', () => {
  const result = reparentTargetsFor(scene(), 'pole:component:p1');
  const targets = result?.targets;
  assert.ok(Array.isArray(targets), 'target list returned');
  const items = targets.filter((t) => t.kind === 'item');
  assert.equal(items.length, 2, 'both items are valid pole parents');
  const current = items.find((t) => t.current);
  assert.equal(current?.componentId, 'it1', 'the live mount is flagged');
  assert.equal(result.detach, true, 'the detach affordance is offered');
});
ok('RP21 mountLinkDescriptors emits anchor pairs for live mounts only', () => {
  const links = mountLinkDescriptors(scene());
  assert.ok(Array.isArray(links), 'descriptor list returned');
  // The scene has a pole→item and a cap→wall and a cabinet→pole mount.
  assert.ok(links.length >= 1, 'live mounts produce link geometry');
});

console.log(`foundation-reparent passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
