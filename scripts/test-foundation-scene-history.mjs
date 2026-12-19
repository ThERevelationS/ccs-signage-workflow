// scripts/test-foundation-scene-history.mjs
// Behavioral suite for foundationSceneHistory (O-040 / CMP-C09) — the
// stroke-level undo store. The correctness properties under test: one gesture
// is one command, undo is CAS-gated against the live scene anchor (an external
// write detaches the chain instead of resurrecting stale geometry over it —
// the data-loss guard), coalescing merges bursts and self-cancels round-trips,
// unanchored edits are refused once the store is anchored, and a refused
// consumer commit leaves the stacks untouched. Anchors here are controlled
// string tokens — the store treats them as opaque.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneHistory.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/scenehist', { recursive: true });
fs.writeFileSync('.audit-work/scenehist/hist.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/scenehist/hist.bundle.mjs')).href);
const { createSceneHistory, sceneLayoutAnchor } = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// A monotonic fake clock so coalesce windows are controlled exactly.
const makeClock = () => {
  let t = 1000;
  return { now: () => t, advance: (ms) => { t += ms; } };
};

// ─── atomic edit lifecycle ──────────────────────────────────────────────────
ok('SH1 a recorded edit undoes once and redoes once, in order', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 5 }, beforeAnchor: 'A', afterAnchor: 'B' });
  assert.equal(h.getState().canUndo, true);
  const u = h.undo('B');
  assert.equal(u.status, 'applied');
  assert.deepEqual(u.patch, { x: 0 }, 'undo payload is the before state');
  assert.equal(h.getState().canUndo, false, 'history exhausted after one undo');
  assert.equal(h.getState().canRedo, true);
  const r = h.redo('A');
  assert.equal(r.status, 'applied');
  assert.deepEqual(r.patch, { x: 5 }, 'redo payload is the after state');
});
ok('SH2 undo on empty history is honest empty, never a fabricated patch', () => {
  const h = createSceneHistory();
  h.observe('A');
  assert.equal(h.undo('A').status, 'empty');
  assert.equal(h.redo('A').status, 'empty');
});
ok('SH3 a refused consumer commit leaves the stacks untouched', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 5 }, beforeAnchor: 'A', afterAnchor: 'B' });
  const u = h.undo('B', () => false);
  assert.equal(u.status, 'rejected', 'a false apply rejects the transition');
  assert.equal(h.getState().canUndo, true, 'the entry stays on the past stack');
  assert.equal(h.getState().canRedo, false, 'no redo entry minted by a refused undo');
  // A throwing commit path is equally a refusal.
  const u2 = h.undo('B', () => { throw new Error('commit exploded'); });
  assert.equal(u2.status, 'rejected');
  assert.equal(h.getState().canUndo, true);
});

// ─── CAS gating — the data-loss guard ───────────────────────────────────────
ok('SH4 undo with a mismatched live anchor refuses as anchor-mismatch', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 5 }, beforeAnchor: 'A', afterAnchor: 'B' });
  // The live scene is at C — something outside the undo channel moved it.
  assert.equal(h.undo('C').status, 'anchor-mismatch');
  assert.equal(h.getState().canUndo, true, 'the entry survives the mismatch verdict');
});
ok('SH5 an external write detaches the chain — stale entries never resurrect', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 5 }, beforeAnchor: 'A', afterAnchor: 'B' });
  // External write lands: the observer reports the scene now anchors at X.
  const obs = h.observe('X');
  assert.equal(obs.status, 'detached', 'the observer honestly reports the detach');
  assert.equal(h.getState().canUndo, false, 'detached entries cannot apply');
  assert.equal(h.getState().detached, 1);
  // Contact with the dead tail prunes it as stale.
  const u = h.undo('X');
  assert.ok(['stale', 'empty'].includes(u.status), `dead tail refuses (${u.status})`);
});
ok('SH6 edits recorded after a detach chain freshly from the new base', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 5 }, beforeAnchor: 'A', afterAnchor: 'B' });
  h.observe('X'); // external write detaches entry 1
  h.recordEdit({ before: { x: 5 }, after: { x: 9 }, beforeAnchor: 'X', afterAnchor: 'Y' });
  assert.equal(h.getState().canUndo, true, 'the fresh edit is undoable');
  assert.equal(h.getState().undoDepth, 1, 'only the fresh edit counts — the detached one is unreachable');
  const u = h.undo('Y');
  assert.equal(u.status, 'applied');
  assert.deepEqual(u.patch, { x: 5 });
});

// ─── anchoring discipline ───────────────────────────────────────────────────
ok('SH7 unanchored edits are refused once the store is anchored', () => {
  const h = createSceneHistory();
  h.observe('A');
  const r = h.recordEdit({ before: { x: 0 }, after: { x: 5 } });
  assert.equal(r.status, 'ignored-unanchored', 'an unverifiable edit never enters a CAS chain');
  assert.equal(h.getState().canUndo, false);
});
ok('SH8 a provably-empty edit is never history', () => {
  const h = createSceneHistory();
  h.observe('A');
  const r = h.recordEdit({ before: { x: 1 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'A' });
  assert.equal(r.status, 'ignored-noop');
  assert.equal(h.getState().canUndo, false);
});

// ─── coalescing ─────────────────────────────────────────────────────────────
ok('SH9 same-key edits inside the window merge into one command', () => {
  const clock = makeClock();
  const h = createSceneHistory({ now: clock.now });
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B', coalesceKey: 'nudge:it1', at: clock.now() });
  clock.advance(300);
  h.recordEdit({ before: { x: 1 }, after: { x: 2 }, beforeAnchor: 'B', afterAnchor: 'C', coalesceKey: 'nudge:it1', at: clock.now() });
  clock.advance(300);
  h.recordEdit({ before: { x: 2 }, after: { x: 3 }, beforeAnchor: 'C', afterAnchor: 'D', coalesceKey: 'nudge:it1', at: clock.now() });
  assert.equal(h.getState().undoDepth, 1, 'a keyboard burst is ONE undoable command');
  const u = h.undo('D');
  assert.deepEqual(u.patch, { x: 0 }, 'the merged undo returns to the burst start, not one step');
});
ok('SH10 different keys or a lapsed window never merge', () => {
  const clock = makeClock();
  const h = createSceneHistory({ now: clock.now });
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B', coalesceKey: 'k1', at: clock.now() });
  clock.advance(100);
  h.recordEdit({ before: { x: 1 }, after: { x: 2 }, beforeAnchor: 'B', afterAnchor: 'C', coalesceKey: 'k2', at: clock.now() });
  assert.equal(h.getState().undoDepth, 2, 'distinct keys stay distinct commands');
  const h2 = createSceneHistory({ now: clock.now });
  h2.observe('A');
  h2.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B', coalesceKey: 'k1', at: clock.now() });
  clock.advance(5000); // beyond the 1200ms window
  h2.recordEdit({ before: { x: 1 }, after: { x: 2 }, beforeAnchor: 'B', afterAnchor: 'C', coalesceKey: 'k1', at: clock.now() });
  assert.equal(h2.getState().undoDepth, 2, 'a lapsed window breaks the burst');
});
ok('SH11 a burst returning to its start self-cancels — no no-op command', () => {
  const clock = makeClock();
  const h = createSceneHistory({ now: clock.now });
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B', coalesceKey: 'k', at: clock.now() });
  clock.advance(200);
  const r = h.recordEdit({ before: { x: 1 }, after: { x: 0 }, beforeAnchor: 'B', afterAnchor: 'A', coalesceKey: 'k', at: clock.now() });
  assert.equal(r.status, 'merged-noop', 'the round-trip burst cancels itself');
  assert.equal(h.getState().canUndo, false, 'no button that provably does nothing');
});

// ─── strokes ────────────────────────────────────────────────────────────────
ok('SH12 a multi-commit stroke records as one command with all sub-edits', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.beginStroke({ before: { cells: [] }, beforeAnchor: 'A', kind: 'paint' });
  h.extendStroke({ after: { cells: ['0,0'] }, afterAnchor: 'B' });
  h.extendStroke({ after: { cells: ['0,0', '1,0'] }, afterAnchor: 'C' });
  const c = h.commitStroke({ after: { cells: ['0,0', '1,0', '2,0'] }, afterAnchor: 'D' });
  assert.equal(c.status, 'recorded');
  assert.equal(h.getState().undoDepth, 1, 'the whole stroke is one command');
  const u = h.undo('D');
  assert.deepEqual(u.patch, { cells: [] }, 'undo restores the pre-stroke state');
});
ok('SH13 a stroke that lands nothing cancels empty — never a command', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.beginStroke({ before: { cells: [] }, beforeAnchor: 'A' });
  const c = h.commitStroke();
  assert.equal(c.status, 'cancelled-empty');
  assert.equal(h.getState().canUndo, false);
});
ok('SH14 traversal during an open stroke is honestly busy', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B' });
  h.beginStroke({ before: { x: 1 }, beforeAnchor: 'B' });
  assert.equal(h.undo('B').status, 'busy', 'mid-gesture undo never halves a stroke');
  h.cancelStroke();
  assert.equal(h.undo('B').status, 'applied', 'cancelling releases the gate');
});
ok('SH15 a new stroke never orphans a prior one — it commits first', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.beginStroke({ before: { x: 0 }, beforeAnchor: 'A' });
  h.extendStroke({ after: { x: 1 }, afterAnchor: 'B' });
  h.beginStroke({ before: { x: 1 }, beforeAnchor: 'B' }); // implicit commit of the first
  assert.equal(h.getState().undoDepth, 1, 'the first stroke landed as a command');
});

// ─── capacity + inspection ──────────────────────────────────────────────────
ok('SH16 the store bounds memory at capacity', () => {
  const h = createSceneHistory({ capacity: 5 });
  // Unanchored store (never observed) works as a plain undo stack.
  for (let i = 0; i < 12; i += 1) {
    h.recordEdit({ before: { x: i }, after: { x: i + 1 } });
  }
  assert.ok(h.getState().undoDepth <= 5, `bounded (got ${h.getState().undoDepth})`);
});
ok('SH17 redo is dropped when a new edit lands — no alternate timelines', () => {
  const h = createSceneHistory();
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B' });
  h.undo('B');
  assert.equal(h.getState().canRedo, true);
  h.recordEdit({ before: { x: 0 }, after: { x: 7 }, beforeAnchor: 'A', afterAnchor: 'C' });
  assert.equal(h.getState().canRedo, false, 'the stale redo timeline is gone');
});
ok('SH18 subscribers hear state transitions and listener faults never break the store', () => {
  const h = createSceneHistory();
  let calls = 0;
  h.subscribe(() => { calls += 1; });
  h.subscribe(() => { throw new Error('bad listener'); });
  h.observe('A');
  h.recordEdit({ before: { x: 0 }, after: { x: 1 }, beforeAnchor: 'A', afterAnchor: 'B' });
  assert.ok(calls >= 1, 'healthy listeners still fire despite the throwing one');
});

// ─── anchor semantics ───────────────────────────────────────────────────────
ok('SH19 sceneLayoutAnchor changes on geometry writes and ignores component-id minting', () => {
  const scene = {
    items: [{ component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 36, x_inches: 10, z_inches: 20, rotation_degrees: 0 }],
    walls: [], poles: [],
  };
  const a1 = sceneLayoutAnchor(scene);
  const moved = JSON.parse(JSON.stringify(scene));
  moved.items[0].x_inches = 15;
  assert.notEqual(sceneLayoutAnchor(moved), a1, 'a move yields a different anchor');
  const reminted = JSON.parse(JSON.stringify(scene));
  reminted.items[0].component_id = 'different-id';
  assert.equal(sceneLayoutAnchor(reminted), a1,
    'component-id minting is deliberately invisible — normalization never detaches the chain');
});

console.log(`foundation-scene-history passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
