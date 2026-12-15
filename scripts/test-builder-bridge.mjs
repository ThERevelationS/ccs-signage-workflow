// X1-03 — builder bridge pure helpers: frameStatus transitions, runDone
// close-only-on-true semantics, and Guided-vs-Pro menu filtering.
// Bundles builderFrameModel.js under Node (pure — no React/SDK).
// Run: node scripts/test-builder-bridge.mjs  →  prints "PASS builder-bridge"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, '.tmp-builder-bridge.mjs');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/experience/builderFrameModel.js')],
  bundle: true, format: 'esm', outfile: outPath, logLevel: 'silent',
});
const { frameStatus, runBack, runDone, visibleMenuItems, sumAddedPartCost, breakdownWithAddedParts } = await import(pathToFileURL(outPath).href);

// --- frameStatus -------------------------------------------------------------
assert.equal(frameStatus({}), 'unsaved');
assert.equal(frameStatus({ lastSavedAt: '' }), 'unsaved');
assert.equal(frameStatus({ lastSavedAt: '2026-11-30T00:00:00Z' }), 'saved');
assert.equal(frameStatus({ saving: true }), 'saving');
assert.equal(frameStatus({ saving: true, saveError: 'x', lastSavedAt: 'd' }), 'saving', 'saving wins over error/saved');
assert.equal(frameStatus({ saveError: 'nope', lastSavedAt: 'd' }), 'error');
assert.equal(frameStatus({ saveError: 'x' }), 'error', 'error wins over unsaved');
assert.equal(frameStatus(), 'unsaved', 'no-arg default');

// --- runDone ------------------------------------------------------------------
{
  let closed = 0;
  const onClose = () => { closed += 1; };
  assert.equal(await runDone({ save: async () => true, onClose }), true, 'true save closes');
  assert.equal(closed, 1);

  assert.equal(await runDone({ save: async () => false, onClose }), false, 'false save stays open');
  assert.equal(closed, 1, 'no close on false');

  assert.equal(await runDone({ save: async () => { throw new Error('boom'); }, onClose }), false, 'throw stays open');
  assert.equal(closed, 1, 'no close on throw');

  assert.equal(await runDone({ save: async () => undefined, onClose }), false, 'undefined result does not close');
  assert.equal(closed, 1);

  assert.equal(await runDone({ save: async () => true }), true, 'missing onClose tolerated');
}

// --- runBack -------------------------------------------------------------------
{
  let backed = 0, closed = 0;
  const back = () => { backed += 1; };
  const onClose = () => { closed += 1; };
  runBack({ back, onClose });
  assert.equal(backed, 1, 'registered back handler wins');
  assert.equal(closed, 0, 'onClose not called when back registered');
  runBack({ onClose });
  assert.equal(closed, 1, 'no back → onClose');
  runBack({});
  assert.equal(closed + backed, 2, 'no handlers → no crash');
  // A back handler that vetoes (e.g. a declined confirm) is respected as-is.
  const veto = () => false;
  assert.equal(runBack({ back: veto, onClose }), false, 'back return passes through');
  assert.equal(closed, 1, 'vetoed back does not fall through to onClose');
}

// --- visibleMenuItems ----------------------------------------------------------
const menu = [
  { id: 'templates', label: 'Templates…' },
  { id: 'download', label: 'Download HTML', proOnly: true },
  { id: 'trash', label: 'Delete', proOnly: true, danger: true },
];
assert.deepEqual(visibleMenuItems(menu, true).map((m) => m.id), ['templates', 'download', 'trash'], 'Pro sees all');
assert.deepEqual(visibleMenuItems(menu, false).map((m) => m.id), ['templates'], 'Guided hides proOnly');
assert.deepEqual(visibleMenuItems(undefined, false), [], 'no menu → empty');
assert.deepEqual(visibleMenuItems([], true), [], 'empty menu → empty');

rmSync(outPath, { force: true });
console.log('PASS builder-bridge');