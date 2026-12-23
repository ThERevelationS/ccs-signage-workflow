import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSignRule, scanSignRules, evaluateSign } from './lib/permit-sign-rules.mjs';

const ORDINANCE = [
  'Section 15.3 Wall Signs. Wall signs shall not exceed forty (40) square feet in area.',
  'Wall signs shall not exceed 40 square feet.',
  'The maximum area of a wall sign is 40 sq. ft.',
  'No freestanding sign shall exceed 25 feet in height.',
  'Freestanding signs shall not exceed a height of 20 feet.',
  'Wall sign area shall not exceed 10% of the wall area.',
  'Signs shall not exceed 1 square foot per linear foot of building frontage.',
  'Electronic message signs are prohibited in all residential districts.',
  'Billboards are not permitted within the corporate limits.',
  'Signs may be illuminated provided such illumination is not flashing or intermittent.',
  'No sign shall be illuminated in residential districts.',
  'One monument sign per lot shall be permitted.',
  'No more than two signs per establishment are permitted.',
  'Freestanding signs shall be set back at least 10 feet from any right-of-way line.',
  'A sign permit is required prior to the erection of any sign.',
  'Temporary signs not exceeding 32 square feet are exempted from permit requirements.',
  'Banner signs shall not exceed 32 square feet in area.',
];

test('ordinance-style language parses into structured rules', () => {
  const misses = ORDINANCE.filter((l) => !parseSignRule(l));
  assert.deepEqual(misses, [], `unparsed: ${misses.join(' | ')}`);
  assert.deepEqual(parseSignRule(ORDINANCE[0]), { rule: 'max_area', type: 'wall', value: 40, unit: 'sqft' });
  assert.deepEqual(parseSignRule(ORDINANCE[3]), { rule: 'max_height', type: 'freestanding', value: 25, unit: 'ft' });
  assert.equal(parseSignRule(ORDINANCE[5]).value, 10);
  assert.equal(parseSignRule(ORDINANCE[6]).rule, 'area_per_frontage');
  assert.equal(parseSignRule(ORDINANCE[7]).rule, 'prohibited');
  assert.equal(parseSignRule(ORDINANCE[8]).detail, 'billboard');
  assert.equal(parseSignRule(ORDINANCE[9]).value, true);
  assert.equal(parseSignRule(ORDINANCE[10]).value, false);
  assert.equal(parseSignRule(ORDINANCE[12]).value, 2);
  assert.equal(parseSignRule(ORDINANCE[13]).value, 10);
  assert.equal(parseSignRule(ORDINANCE[14]).value, true);
  assert.equal(parseSignRule(ORDINANCE[15]).value, false);
  assert.equal(parseSignRule(ORDINANCE[16]).type, 'temporary');
});

test('non-sign lines never produce rules and scoping filters noise', () => {
  assert.equal(parseSignRule('The fence shall not exceed 6 feet in height.'), null);
  assert.equal(parseSignRule('Parking lots shall have 1 space per 200 square feet.'), null);
  const rules = scanSignRules([{ url: 'https://x.gov/zoning', title: 'Zoning', text: ORDINANCE.join('\n') }]);
  assert(rules.length >= 12);
  assert.equal(new Set(rules.map((r) => r.quote)).size, rules.length);
  assert(rules.every((r) => r.url && r.quote.length >= 20));
});

test('evaluation verdicts: compliant/review, noncompliant, prohibited, unknown', () => {
  const rules = scanSignRules([{ url: 'https://x.gov/zoning', title: 'Zoning', text: ORDINANCE.join('\n') }]);
  const ok = evaluateSign(rules, { type: 'wall', area_sqft: 30, illuminated: true, wall_area_sqft: 400 });
  assert.equal(ok.verdict, 'review'); // compliant + permit required
  assert(ok.verdicts.find((v) => v.check === 'maximum area').verdict === 'compliant');
  const big = evaluateSign(rules, { type: 'wall', area_sqft: 50, wall_area_sqft: 1000 });
  assert.equal(big.verdict, 'noncompliant');
  const emc = evaluateSign(rules, { type: 'message_center', electronic: true });
  assert.equal(emc.verdict, 'noncompliant'); // prohibited
  const sb = evaluateSign(rules, { type: 'freestanding', height_ft: 18, setback_ft: 4 });
  assert.equal(sb.verdicts.find((v) => v.check === 'setback').verdict, 'violates');
  const temp = evaluateSign(rules, { type: 'temporary', area_sqft: 20 });
  assert(temp.verdicts.find((v) => v.check === 'permit')?.verdict === 'permit exempt');
  assert.equal(evaluateSign([], { type: 'wall' }).verdict, 'unknown');
});

test('type-specific rule wins over general; missing inputs are skipped', () => {
  const rules = [
    { rule: 'max_area', type: 'general', value: 100, unit: 'sqft', quote: 'Signs shall not exceed 100 square feet.', url: 'u' },
    { rule: 'max_area', type: 'wall', value: 40, unit: 'sqft', quote: 'Wall signs shall not exceed 40 square feet.', url: 'u' },
  ];
  const v = evaluateSign(rules, { type: 'wall', area_sqft: 50 });
  assert.equal(v.verdicts.find((x) => x.check === 'maximum area').limit, 40);
  assert.equal(v.verdict, 'noncompliant');
  const gen = evaluateSign(rules, { type: 'monument', area_sqft: 50 });
  assert.equal(gen.verdicts.find((x) => x.check === 'maximum area').limit, 100);
  assert.equal(gen.verdict, 'review');
});

test('table-of-contents dotted leaders never produce rules', () => {
  const toc = '12.06: Prohibited Signs ....................................................................... 45';
  assert.equal(scanSignRules([{ url: 'https://x.gov/zoning.pdf', title: 'Zoning', text: toc }]).length, 0);
});
