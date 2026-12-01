import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDevinModels, findModelInFamilies, validateModelSelection } from './lib/devin-models.mjs';

const fixture = readFileSync(new URL('./fixtures/devin-models-2026-12-01.txt', import.meta.url), 'utf8');
const footerAt = fixture.indexOf('\nPass a family slug');
const modelText = footerAt < 0 ? fixture : fixture.slice(0, footerAt);
const parsed = parseDevinModels(modelText);
const modelCount = parsed.families.reduce((sum, family) => sum + family.models.length, 0);
const fixtureModelCount = (fixture.match(/^\s{2}\S+\s{2,}.+?\s{2,}\[[^\]]*\]\s*$/gm) || []).length;
assert.equal(parsed.families.length, 56);
assert.equal(modelCount, fixtureModelCount);
assert.equal(parsed.unparsed.length, 0);
if (footerAt >= 0) {
  assert.deepEqual(parseDevinModels(fixture).unparsed, fixture.slice(footerAt + 1).trimEnd().split(/\r?\n/));
}

const flash = findModelInFamilies('swe-2-flash-medium', parsed.families);
assert.equal(flash.free, true);
assert.equal(flash.family_id, 'swe-2-flash');

const high = findModelInFamilies('swe-2-high', parsed.families);
assert.equal(high.free, false);
assert.deepEqual(high.pricing, { input: 0.5, cached_input: 0.05, output: 2.5 });

const adaptive = findModelInFamilies('adaptive', parsed.families);
assert.equal(adaptive.context, null);
assert.deepEqual(adaptive.pricing, { input: 0.5, cached_input: 0.1, output: 2 });

const swe2 = parsed.families.find((family) => family.id === 'swe-2');
assert.ok(swe2.aliases.includes('swe'));
assert.equal(validateModelSelection('missing-model', false, parsed.families).status, 404);
assert.equal(validateModelSelection('swe-2-high', false, parsed.families).status, 409);
assert.equal(validateModelSelection('swe-2-flash-medium', false, parsed.families).status, 200);

console.log('PASS devin-models');
