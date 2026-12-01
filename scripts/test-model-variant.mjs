import assert from 'node:assert/strict';
import { resolveConfigModel } from './lib/model-variant.mjs';

const config = (thoughtLevel) => [
  { id: 'model', currentValue: 'swe-2-flash-medium' },
  { id: 'thought_level', currentValue: thoughtLevel },
  { id: 'speed', currentValue: 'standard' },
];

const max = resolveConfigModel({ requested: 'swe-2-flash-max', configOptions: config('max') });
assert.equal(max.resolvedModel, 'swe-2-flash-medium');
assert.equal(max.effectiveModel, 'swe-2-flash-max');
assert.equal(max.matches, true);

const medium = resolveConfigModel({ requested: 'swe-2-flash-max', configOptions: config('medium') });
assert.equal(medium.effectiveModel, 'swe-2-flash-medium');
assert.equal(medium.matches, false);

const unknown = resolveConfigModel({
  requested: 'not-in-the-catalog',
  configOptions: [{ id: 'model', currentValue: 'swe-2-high' }],
});
assert.equal(unknown.effectiveModel, 'swe-2-high');
assert.equal(unknown.matches, false);

const withoutThoughtLevel = resolveConfigModel({
  requested: 'swe-2-flash-max',
  configOptions: [{ id: 'model', currentValue: 'swe-2-flash-max' }],
});
assert.equal(withoutThoughtLevel.matches, true);

const ultrafast = resolveConfigModel({
  requested: 'swe-2-flash-max-lightning',
  configOptions: [
    { id: 'model', currentValue: 'swe-2-flash-medium' },
    { id: 'thought_level', currentValue: 'max' },
    { id: 'speed', currentValue: 'ultrafast' },
  ],
});
assert.equal(ultrafast.effectiveModel, 'swe-2-flash-max-lightning');
assert.equal(ultrafast.matches, true);

console.log('PASS model-variant');
