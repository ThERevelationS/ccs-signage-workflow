// X2-01a — shared estimator module registry contract. Bundles the pure shared
// module under Node and pins the additive-only compatibility surface.
// Run: node scripts/test-estimator-modules.mjs → prints "PASS estimator-modules"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, '.tmp-estimator-modules.mjs');
buildSync({
  entryPoints: [resolve(here, '../base44/shared/estimatorModules.js')],
  bundle: true,
  format: 'esm',
  outfile: outPath,
  logLevel: 'silent',
});

const {
  ESTIMATOR_MODULES,
  PERMITTING_MODULE,
  MODULE_KEYS,
  canonicalModuleKey,
  isEstimatorModule,
} = await import(pathToFileURL(outPath).href);

// Exactly the ten existing project-backed modules, plus the separate
// forward-registered permitting product.
assert.equal(ESTIMATOR_MODULES.length, 10, 'exactly ten canonical modules');
assert.equal(PERMITTING_MODULE?.key, 'permitting', 'permitting module exported');
assert.equal(MODULE_KEYS.length, 10, 'exactly ten canonical module keys');
assert.equal(MODULE_KEYS.includes('permitting'), false, 'permitting stays separate in X2-01a');
assert.deepEqual(MODULE_KEYS, [
  'foundation',
  'channel_letters',
  'vinyl',
  'cnc',
  'laser',
  'metal',
  'brick_stone',
  'maintenance',
  'painting',
  'custom_items',
], 'canonical key order matches the current module registry');

// Every module record is fully declared.
for (const mod of [...ESTIMATOR_MODULES, PERMITTING_MODULE]) {
  assert.ok(mod.key.trim(), `module ${mod.key} has a key`);
  assert.ok(mod.label.trim(), `${mod.key} has a label`);
  assert.ok(mod.builderPath.trim(), `${mod.key} has a builder path`);
  assert.ok(mod.builderPath.startsWith('/'), `${mod.key} builder path is route-shaped`);
  assert.ok(mod.projectEntity.trim(), `${mod.key} has a project entity`);
  assert.ok(Array.isArray(mod.lineModuleValues), `${mod.key} lineModuleValues is an array`);
  assert.ok(Array.isArray(mod.aliases), `${mod.key} aliases is an array`);
}

// Canonical keys are unique; aliases are unique across modules and never
// collide with another canonical key.
assert.equal(new Set(MODULE_KEYS).size, MODULE_KEYS.length, 'no duplicate canonical keys');
const normalized = (v) => String(v || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const seenAliases = new Map();
for (const mod of ESTIMATOR_MODULES) {
  assert.equal(new Set(mod.lineModuleValues).size, mod.lineModuleValues.length, `${mod.key} line values unique`);
  assert.equal(new Set(mod.aliases).size, mod.aliases.length, `${mod.key} aliases unique`);
  for (const alias of mod.aliases) {
    const norm = normalized(alias);
    assert.ok(norm, `${mod.key} alias is non-empty`);
    assert.equal(MODULE_KEYS.includes(norm), false, `${alias} is not another canonical key`);
    assert.equal(seenAliases.has(norm), false, `${alias} is not duplicated across modules (first seen on ${seenAliases.get(norm) || 'none'})`);
    seenAliases.set(norm, mod.key);
  }
}

// Canonical keys, documented line values, and documented aliases all resolve
// back to their owning canonical key.
for (const mod of ESTIMATOR_MODULES) {
  assert.equal(canonicalModuleKey(mod.key), mod.key, `${mod.key} canonical input resolves`);
  assert.equal(isEstimatorModule(mod.key), true, `${mod.key} is an estimator module`);
  for (const value of mod.lineModuleValues) {
    assert.equal(canonicalModuleKey(value), mod.key, `${mod.key} line value ${value} resolves`);
    assert.equal(isEstimatorModule(value), true, `${mod.key} line value ${value} is recognized`);
  }
  for (const alias of mod.aliases) {
    assert.equal(canonicalModuleKey(alias), mod.key, `${mod.key} alias ${alias} resolves`);
    assert.equal(isEstimatorModule(alias), true, `${mod.key} alias ${alias} is recognized`);
  }
}
assert.equal(canonicalModuleKey('permitting'), 'permitting', 'permitting resolves');
assert.equal(isEstimatorModule('permitting'), true, 'permitting is recognized');

// Documented drift/compatibility spot checks.
assert.equal(canonicalModuleKey('channel'), 'channel_letters', 'channel drift resolves');
assert.equal(canonicalModuleKey('channel_letter_installation'), 'channel_letters', 'legacy customer-summary channel key resolves');
assert.equal(canonicalModuleKey('paint'), 'painting', 'legacy paint key resolves');
assert.equal(canonicalModuleKey('metal_fabrication'), 'metal', 'legacy metal key resolves');
assert.equal(canonicalModuleKey('sign_maintenance'), 'maintenance', 'legacy maintenance key resolves');
assert.equal(canonicalModuleKey('vinyl_estimator'), 'vinyl', 'legacy vinyl key resolves');
assert.equal(canonicalModuleKey('custom'), 'custom_items', 'blank/imported custom line value resolves');
assert.equal(canonicalModuleKey(' CHANNEL-letters '), 'channel_letters', 'normalization accepts case/space/hyphen input');

// Unknowns and lookalikes fail closed. These are documented in the registry
// header as phantom, non-module, or ambiguous spellings — they must not be
// guessed into a real module.
for (const input of [
  undefined,
  null,
  '',
  'not_a_module',
  'neon',
  'cabinet',
  'monument',
  'pylon',
  'sign_hardware',
  'digital_print',
  'dimensional',
  'dimensional_letters',
  'masonry',
]) {
  assert.equal(canonicalModuleKey(input), null, `${String(input)} does not resolve`);
  assert.equal(isEstimatorModule(input), false, `${String(input)} is not an estimator module`);
}

const moduleRegistrySource = readFileSync(resolve(here, '../src/components/estimator/moduleRegistry.js'), 'utf8');
const addProductGridSource = readFileSync(resolve(here, '../src/components/estimator/aio/AddProductGrid.jsx'), 'utf8');
assert.match(moduleRegistrySource, /export const PERMITTING_MODULE = \{/, 'module registry exports the permitting tile metadata');
assert.match(addProductGridSource, /const ADD_PRODUCT_MODULES = \[\.\.\.ESTIMATOR_MODULES, PERMITTING_MODULE\];/, 'Add Product includes the verified permitting module');
assert.match(addProductGridSource, /permitting: \{\s*icon: FileKey2/, 'Add Product has permitting tile metadata');
assert.match(addProductGridSource, /return ADD_PRODUCT_MODULES\.filter\(\(mod\) => \{/, 'Add Product search results include permitting');
assert.match(addProductGridSource, /ADD_PRODUCT_MODULES\.length\} builders/, 'Add Product builder count includes permitting');

rmSync(outPath, { force: true });
console.log('PASS estimator-modules');
