// X1-01 — estimator Guided/Pro mode resolution + field-help registry.
// Bundles the pure modules (no React/SDK) under Node.
// Run: node scripts/test-estimator-mode.mjs  →  prints "PASS estimator-mode"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outMode = resolve(here, '.tmp-estimator-mode.mjs');
const outHelp = resolve(here, '.tmp-field-help.mjs');
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/experience/estimatorModeModel.js')],
  bundle: true, format: 'esm', outfile: outMode, logLevel: 'silent',
});
buildSync({
  entryPoints: [resolve(here, '../src/components/estimator/experience/fieldHelp.js')],
  bundle: true, format: 'esm', outfile: outHelp, logLevel: 'silent',
});
const { resolveEstimatorMode } = await import(pathToFileURL(outMode).href);
const { getFieldHelp, FIELD_HELP } = await import(pathToFileURL(outHelp).href);

// --- mode resolution ---------------------------------------------------------
{
  // Explicit pref wins over role.
  assert.equal(resolveEstimatorMode({ estimator: { mode: 'pro' } }, { role: 'staff' }), 'pro', 'explicit pro for non-admin');
  assert.equal(resolveEstimatorMode({ estimator: { mode: 'guided' } }, { role: 'admin' }), 'guided', 'explicit guided for admin');
  // Role defaults: admin → pro, everyone else → guided.
  assert.equal(resolveEstimatorMode({ estimator: { mode: '' } }, { role: 'admin' }), 'pro', 'admin defaults pro');
  assert.equal(resolveEstimatorMode({ estimator: {} }, { role: 'admin' }), 'pro', 'admin + missing mode → pro');
  assert.equal(resolveEstimatorMode({}, { role: 'admin' }), 'pro');
  assert.equal(resolveEstimatorMode(null, { role: 'admin' }), 'pro');
  assert.equal(resolveEstimatorMode({ estimator: { mode: '' } }, { role: 'staff' }), 'guided', 'staff defaults guided');
  assert.equal(resolveEstimatorMode({}, { role: 'estimator' }), 'guided', 'non-admin role → guided');
  assert.equal(resolveEstimatorMode({}, {}), 'guided', 'no role → guided');
  assert.equal(resolveEstimatorMode({}, null), 'guided', 'no user → guided');
  // Garbage pref never resolves to it — falls to role default.
  assert.equal(resolveEstimatorMode({ estimator: { mode: 'expert' } }, { role: 'admin' }), 'pro',
    'garbage mode → role default (admin)');
  assert.equal(resolveEstimatorMode({ estimator: { mode: 'expert' } }, { role: 'staff' }), 'guided',
    'garbage mode → role default (staff)');
}

// --- field help registry ------------------------------------------------------
{
  const setupPct = getFieldHelp('cnc.setup_time_percentage');
  assert.ok(setupPct, 'cnc setup % registered');
  assert.equal(setupPct.what, "Adds this percent of each item's machine time as setup labor.");
  assert.ok(setupPct.typical.includes('20'), 'typical cites the real CNC default (20)');
  assert.equal(setupPct.safeDefault, true);
  const fixed = getFieldHelp('cnc.fixed_setup_hours');
  assert.ok(fixed, 'cnc fixed setup registered');
  assert.ok(fixed.typical.includes('0'), 'typical cites the real CNC default (0)');
  assert.equal(getFieldHelp('nope.nothing'), null, 'unknown id → null');
  assert.equal(getFieldHelp(''), null);
  for (const [id, entry] of Object.entries(FIELD_HELP)) {
    // safeDefault is optional (omitted == false); the rest are required keys.
    for (const key of ['plain', 'what', 'typical']) {
      assert.ok(key in entry, `${id} has ${key}`);
    }
    // typicalSource is required only when a typical value is asserted.
    if (entry.typical !== '' && entry.typical != null) {
      assert.ok(/\S+\.(jsx?|mjs|ts):\d+/.test(entry.typicalSource || ''), `${id} typical cites file:line`);
    }
  }
}

rmSync(outMode, { force: true });
rmSync(outHelp, { force: true });
console.log('PASS estimator-mode');
