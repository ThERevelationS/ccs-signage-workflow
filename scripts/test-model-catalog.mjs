import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { curateModels, modelEffort, validateCuratedModelSelection } from './lib/model-catalog.mjs';

const policy = JSON.parse(readFileSync('scripts/lib/model-catalog.json', 'utf8'));
const fixture = readFileSync('scripts/fixtures/devin-models-2026-12-01.txt', 'utf8');
const { parseDevinModels } = await import('./lib/devin-models.mjs');
const raw = parseDevinModels(fixture).families;
const curated = curateModels(raw, policy);
assert.equal(Object.values(policy.families).filter((family) => family.keep).length, 17);
assert.equal(curated.families.filter((family) => !family.new_not_reviewed).length, 17);
assert.ok(!curated.families.some((family) => /astra|fable|fusion|adaptive/i.test(family.id)));
for (const family of curated.families) {
  assert.ok(family.models.every((model) => model.pricing?.output == null || model.pricing.output <= 25));
  assert.ok(family.models.every((model) => !/(?:^|-)priority(?:-|$)/i.test(model.id)));
}
const flash = curated.families.find((family) => family.id === 'swe-2-flash');
assert.deepEqual(flash.models.map((model) => model.effort).sort(), ['high', 'max', 'medium']);
assert.ok(flash.models.every((model) => model.free));
assert.equal(modelEffort('swe-2-1', 'swe-2-1'), 'default');
assert.equal(modelEffort('deepseek-v4-1-flash-1017-high', 'deepseek-v4-1-flash-1017'), 'high');
assert.equal(validateCuratedModelSelection('unknown-model', true, raw, policy).status, 404);
assert.equal(validateCuratedModelSelection('adaptive', true, raw, policy).status, 403);
assert.equal(validateCuratedModelSelection('swe-2-high', false, raw, policy).status, 409);
assert.equal(validateCuratedModelSelection('swe-2-flash-medium', false, raw, policy).status, 200);
console.log('PASS model-catalog');
