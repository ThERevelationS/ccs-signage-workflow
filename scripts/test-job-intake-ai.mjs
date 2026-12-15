// X5-01 synthetic test: describe-the-job gateway contract. No live AI spend —
// validates the registry wiring, D3 price stripping, module canonicalization,
// and input bounds against the shipping source plus the one exported pure fn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wire = readFileSync('base44/shared/estimatorAiGatewayWire.ts', 'utf8');
const entry = readFileSync('base44/functions/estimatorDesignAction/entry.ts', 'utf8');

// stripPriceFields is exported from the Deno entry; exercise the real logic
// by extracting the function body into an isolated module scope.
const fnMatch = entry.match(/export function stripPriceFields\(value\) \{[\s\S]*?\n\}/);
assert.ok(fnMatch, 'stripPriceFields export exists');
const stripPriceFields = new Function(
  'PRICE_KEY_PATTERN',
  `${fnMatch[0].replace('export function', 'function')}; return stripPriceFields;`
)(eval(entry.match(/const PRICE_KEY_PATTERN = (\/[^\n]+\/i);/)[1]));

test('registry declares job_brief as module-agnostic with file urls, no web', () => {
  const block = wire.match(/action: "job_brief"[\s\S]*?description:[^\n]*/)[0];
  assert.match(block, /moduleScoped: false/);
  assert.match(block, /allowFileUrls: true/);
  assert.match(block, /allowWebContext: false/);
});

test('registry declares job_plan with neither files nor web', () => {
  const block = wire.match(/action: "job_plan"[\s\S]*?description:[^\n]*/)[0];
  assert.match(block, /moduleScoped: false/);
  assert.match(block, /allowFileUrls: false/);
  assert.match(block, /allowWebContext: false/);
});

test('both actions are in the action-name type union', () => {
  assert.match(wire, /\| "job_brief"/);
  assert.match(wire, /\| "job_plan"/);
});

test('job_plan response schema satisfies structured-output required-field rules', () => {
  const schema = entry.slice(entry.indexOf('const JOB_PLAN_SCHEMA'), entry.indexOf('const jobBriefPrompt'));
  assert.match(schema, /draft_json: \{ type: "string"/);
  assert.match(schema, /required: \["module_key", "label", "draft_json", "assumptions"\]/);
  assert.match(schema, /required: \["products", "questions_remaining"\]/);
  assert.doesNotMatch(schema, /required: \["products"\]/);
});

test('job_brief requires text or photos — empty input is invalid', () => {
  assert.match(entry, /job_brief requires input\.text and\/or photo file_urls/);
});

test('job_brief caps questions at 8', () => {
  const block = entry.match(/if \(action === "job_brief"\) \{[\s\S]*?\n  \}/)[0];
  assert.match(block, /questions\.slice\(0, 8\)/);
});

test('job_plan requires the brief object', () => {
  assert.match(entry, /job_plan requires input\.brief/);
});

test('answers are bounded: 20 entries, 2000 chars each, empties dropped', () => {
  const block = entry.match(/if \(action === "job_plan"\) \{[\s\S]*?\n  \}/)[0];
  assert.match(block, /\.slice\(0, 20\)/);
  assert.match(block, /clean\(a\?\.answer, 2000\)/);
  assert.match(block, /\.filter\(\(a\) => a\.answer\)/);
});

test('phantom module keys are rejected loudly, never aliased in', () => {
  const block = entry.match(/if \(action === "job_plan"\) \{[\s\S]*?\n  \}/)[0];
  assert.match(block, /canonicalModuleKey\(prod\?\.module_key\)/);
  assert.match(block, /rejected\.push\(\{ module_key: .*reason: "unknown_module"/);
  assert.match(block, /rejected_products: rejected/);
});

test('every surviving draft is parsed from bounded JSON and passes through the D3 price stripper', () => {
  const block = entry.match(/if \(action === "job_plan"\) \{[\s\S]*?\n  \}/)[0];
  assert.match(block, /draftText\.length <= 20000/);
  assert.match(block, /JSON\.parse\(draftText\)/);
  assert.match(block, /reason: "invalid_draft_json"/);
  assert.match(block, /draft: stripPriceFields\(parsedDraft\)/);
});

test('stripPriceFields removes price-shaped keys recursively', () => {
  const input = {
    sign_type: 'channel letters',
    unit_cost: 42,
    nested: { labor_rate: 65, height_inches: 120, list: [{ total_price: 9, qty: 2 }] },
    margin: 0.4,
  };
  const out = stripPriceFields(input);
  assert.deepEqual(out, {
    sign_type: 'channel letters',
    nested: { height_inches: 120, list: [{ qty: 2 }] },
  });
  assert.equal('unit_cost' in out, false);
  assert.equal('margin' in out, false);
});

test('stripPriceFields keeps measurement fields ending in feet — fee(?!t) boundary', () => {
  // Regression (2026-12-15): bare /fee/ matched the "fee" inside "feet", stripping
  // installation_height_feet and raceway_length_feet from every maintenance and
  // channel-letters draft server-side and making those intake loops unreachable.
  const out = stripPriceFields({
    installation_height_feet: 10,
    raceway_length_feet: 24,
    height_inches: 120,
    permit_fee: 25,
    nested: { service_fee: 10, working_height_feet: 8 },
  });
  assert.deepEqual(out, {
    installation_height_feet: 10,
    raceway_length_feet: 24,
    height_inches: 120,
    nested: { working_height_feet: 8 },
  });
  // "substrate" ends in "rate" — same class of false positive (2026-12-15).
  const walls = stripPriceFields({
    mounting_substrate: 'brick',
    wall_substrate_type: 'eifs',
    linear_feet: 14,
    labor_rate: 65,
    hourly: 2,
    unit_rate_per_hour: 40,
  });
  assert.deepEqual(walls, { mounting_substrate: 'brick', wall_substrate_type: 'eifs', linear_feet: 14 });
});

test('stripPriceFields leaves scalars and arrays of scalars alone', () => {
  assert.equal(stripPriceFields('x'), 'x');
  assert.deepEqual(stripPriceFields([1, 'a']), [1, 'a']);
  assert.equal(stripPriceFields(null), null);
});

test('the plan prompt pins the canonical module keys, uses draft_json, and bans prices', () => {
  assert.match(entry, /Use ONLY these module keys/);
  assert.match(entry, /draft_json must be a string containing one compact JSON object/);
  assert.match(entry, /Never generate prices, rates, costs, totals/);
});

test('the brief prompt bans invention and prices', () => {
  const block = entry.match(/const jobBriefPrompt[\s\S]*?`;/)[0];
  assert.match(block, /mark unknowns in the unknowns list/);
  assert.match(block, /Never generate prices/);
});
