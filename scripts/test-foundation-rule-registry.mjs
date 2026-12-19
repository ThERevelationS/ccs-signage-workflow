// scripts/test-foundation-rule-registry.mjs
// Behavioral suite for foundationRuleRegistry (O-113 / O-120) — the
// engineering-governance data layer. The correctness properties under test:
// citation integrity (no active rule without a verified cited source),
// fail-closed gating (missing actuals are unverified and unverified fails),
// held rules document gaps but never gate, deterministic comparators,
// domain-subtree matching, and immutability of the seeded corpus.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationRuleRegistry.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/rreg', { recursive: true });
fs.writeFileSync('.audit-work/rreg/rr.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/rreg/rr.bundle.mjs')).href);
const {
  FOUNDATION_RULE_REGISTRY, FOUNDATION_RULE_SEEDS, createFoundationRuleRegistry,
  lookupFoundationRule, foundationRulesForDomain, assertFoundationRuleParams,
  foundationBarSizeClass, foundationSourceAuthorityClass, foundationSourceClassLabel,
  FOUNDATION_SOURCE_INDEX, FOUNDATION_METHOD_DOMAIN, FOUNDATION_SOURCE_LICENSE_POLICY,
} = mod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ─── corpus integrity ───────────────────────────────────────────────────────
ok('RR1 the seed corpus registers with zero errors', () => {
  assert.equal(FOUNDATION_RULE_REGISTRY.errors.length, 0,
    `seed errors: ${JSON.stringify(FOUNDATION_RULE_REGISTRY.errors.slice(0, 2))}`);
  assert.ok(FOUNDATION_RULE_REGISTRY.size > 10, 'a real corpus exists');
});
ok('RR2 no ACTIVE rule lacks a verified citation — the license policy holds', () => {
  const uncited = FOUNDATION_RULE_REGISTRY.allRules().filter((r) => (
    r.status === 'active' && (!r.source_ref || r.source_ref.verified !== true)
  ));
  assert.deepEqual(uncited.map((r) => r.rule_id), [],
    'an active rule with an unverified source would be adopted-code laundering');
});
ok('RR3 every active rule carries a complete register-shaped citation', () => {
  const broken = FOUNDATION_RULE_REGISTRY.allRules({ includeHeld: false }).filter((r) => (
    !r.source_ref
    || !/^[A-Z]{2,}(?:-[A-Z0-9]+)*-\d{3,}$/.test(r.source_ref.register_id)
    || !r.source_ref.authority || !r.source_ref.title
  ));
  assert.deepEqual(broken.map((r) => r.rule_id), []);
});
ok('RR4 the corpus is deeply immutable — mutation never corrupts the registry', () => {
  const rule = FOUNDATION_RULE_REGISTRY.allRules()[0];
  assert.throws(() => { rule.statement = 'corrupted'; }, TypeError, 'frozen');
  assert.throws(() => { rule.params.max_test = 1; }, TypeError, 'nested records frozen too');
});

// ─── gating: fail-closed determinism ────────────────────────────────────────
const seedRegistry = () => createFoundationRuleRegistry([{
  rule_id: 'TEST-SPACING-001', domain: 'support.placement.spacing',
  statement: 'test spacing ceiling', params: { max_spacing_inches: 24, note_text: 'informational' },
  source_ref: { register_id: 'CMP-SUP-001', authority: 'Test', title: 'Test source', verified: true },
  rule_version: '1.0.0', status: 'active',
}]);
ok('RR5 gated max comparator passes at/below the ceiling and fails above', () => {
  const reg = seedRegistry();
  const pass = reg.assertParamsAgainstRule('TEST-SPACING-001', { spacing_inches: 20 });
  assert.equal(pass.verdict, 'pass');
  const atLimit = reg.assertParamsAgainstRule('TEST-SPACING-001', { spacing_inches: 24 });
  assert.equal(atLimit.verdict, 'pass', 'at the ceiling is inside it');
  const fail = reg.assertParamsAgainstRule('TEST-SPACING-001', { spacing_inches: 25 });
  assert.equal(fail.verdict, 'fail');
  assert.equal(fail.ok, false);
});
ok('RR6 a missing actual is unverified — and unverified fails closed', () => {
  const reg = seedRegistry();
  const r = reg.assertParamsAgainstRule('TEST-SPACING-001', {});
  assert.equal(r.verdict, 'fail', 'unknown spacing can never certify');
  assert.ok(r.violations.some((v) => v.verdict === 'unverified'), 'the violation is honestly unverified');
});
ok('RR7 informational (bare) param keys never gate', () => {
  const reg = seedRegistry();
  const r = reg.assertParamsAgainstRule('TEST-SPACING-001', { spacing_inches: 10, note_text: 'wrong' });
  assert.equal(r.verdict, 'pass', 'note_text mismatches are documentation, never violations');
});
ok('RR8 a held rule can never gate — the gap documents but does not certify', () => {
  const reg = createFoundationRuleRegistry([{
    rule_id: 'TEST-HELD-001', domain: 'support.placement', statement: 'gap documentation',
    params: null, source_ref: null, rule_version: '1.0.0', status: 'held',
  }]);
  const r = reg.assertParamsAgainstRule('TEST-HELD-001', { anything: 1 });
  assert.equal(r.verdict, 'rule_not_active');
  assert.equal(r.ok, false);
});
ok('RR9 an unverified source coerces a would-be active rule to held', () => {
  const reg = createFoundationRuleRegistry([{
    rule_id: 'TEST-CANDIDATE-001', domain: 'support.placement', statement: 'candidate claim',
    params: { max_x: 5 },
    source_ref: { register_id: 'CMP-SUP-002', authority: 'Blog', title: 'A blog', verified: 'candidate' },
    rule_version: '1.0.0', status: 'active',
  }]);
  const rule = reg.lookupRule('TEST-CANDIDATE-001');
  assert.equal(rule.status, 'held', 'coerced — the gap stays documented but cannot gate');
  assert.equal(reg.assertParamsAgainstRule('TEST-CANDIDATE-001', { x: 1 }).verdict, 'rule_not_active');
});

// ─── registration integrity ─────────────────────────────────────────────────
ok('RR10 malformed rules fail registration closed with honest errors', () => {
  const reg = createFoundationRuleRegistry([]);
  const base = {
    rule_id: 'TEST-OK-001', domain: 'support.x', statement: 'fine', params: { max_x: 1 },
    source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true },
    rule_version: '1.0.0', status: 'active',
  };
  assert.equal(reg.registerRule({ ...base, rule_id: 'lowercase-bad' }).ok, false, 'id shape enforced');
  assert.equal(reg.registerRule({ ...base, rule_version: 'v1' }).ok, false, 'semver enforced');
  assert.equal(reg.registerRule({ ...base, source_ref: null }).ok, false, 'active rules must cite');
  assert.equal(reg.registerRule({ ...base, source_ref: { register_id: 'bad-shape', authority: 'A', title: 'T', verified: true } }).ok, false,
    'register-id shape enforced');
  assert.equal(reg.registerRule(base).ok, true, 'a valid rule registers');
  assert.equal(reg.registerRule(base).ok, false, 'duplicates refuse — versioning is deliberate, not accidental overwrite');
});
ok('RR11 invalid seeds never silently activate — they record as errors', () => {
  const reg = createFoundationRuleRegistry([
    { rule_id: 'bad id', domain: 'x', statement: 'broken' },
    { rule_id: 'TEST-GOOD-001', domain: 'support.x', statement: 'ok', params: { max_x: 1 },
      source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true }, rule_version: '1.0.0' },
  ]);
  assert.equal(reg.errors.length, 1, 'the broken seed is honestly recorded');
  assert.equal(reg.lookupRule('bad id'), null, 'and never registered');
  assert.ok(reg.lookupRule('TEST-GOOD-001'), 'valid neighbors unaffected');
});

// ─── lookup + applicability ─────────────────────────────────────────────────
ok('RR12 domain lookup matches subtrees exactly', () => {
  const reg = createFoundationRuleRegistry([
    { rule_id: 'TEST-A-001', domain: 'support.placement', statement: 'a', params: { max_x: 1 },
      source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true }, rule_version: '1.0.0' },
    { rule_id: 'TEST-B-001', domain: 'support.placement.spacing', statement: 'b', params: { max_x: 1 },
      source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true }, rule_version: '1.0.0' },
    { rule_id: 'TEST-C-001', domain: 'method.shaft', statement: 'c', params: { max_x: 1 },
      source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true }, rule_version: '1.0.0' },
  ]);
  const support = reg.rulesForDomain('support').map((r) => r.rule_id);
  assert.deepEqual(support, ['TEST-A-001', 'TEST-B-001'], 'subtree prefix matches children');
  const exact = reg.rulesForDomain('method.shaft').map((r) => r.rule_id);
  assert.deepEqual(exact, ['TEST-C-001']);
  const none = reg.rulesForDomain('support.sp');
  assert.deepEqual(none, [], 'partial segments never match');
});
ok('RR13 applicability contradiction excludes; missing context never excludes', () => {
  const reg = createFoundationRuleRegistry([{
    rule_id: 'TEST-APP-001', domain: 'support.x', statement: 's', params: { max_x: 1 },
    applicability: { bar_sizes: ['#4'] },
    source_ref: { register_id: 'CMP-SUP-001', authority: 'A', title: 'T', verified: true }, rule_version: '1.0.0',
  }]);
  assert.equal(reg.rulesForDomain('support.x', { bar_size: '#4' }).length, 1, 'matching context includes');
  assert.equal(reg.rulesForDomain('support.x', { bar_size: '#5' }).length, 0, 'contradicting context excludes');
  assert.equal(reg.rulesForDomain('support.x', {}).length, 1, 'missing context is advisory-inclusive');
});
ok('RR14 bar-size classes map per the documented boundary', () => {
  assert.equal(foundationBarSizeClass('#4'), 'le_#5');
  assert.equal(foundationBarSizeClass('#5'), 'le_#5');
  assert.equal(foundationBarSizeClass('#6'), 'gt_#5');
  assert.equal(foundationBarSizeClass('4'), 'le_#5', 'bare numbers parse');
  assert.equal(foundationBarSizeClass('bogus'), null, 'unknown sizes honestly null');
  assert.equal(foundationBarSizeClass(null), null);
});

// ─── corpus surface honesty ─────────────────────────────────────────────────
ok('RR15 the source index carries a class on every entry — no open holes', () => {
  assert.ok(FOUNDATION_SOURCE_INDEX.length > 0);
  const hole = FOUNDATION_SOURCE_INDEX.filter((e) => !e.authority_class);
  assert.deepEqual(hole, [], 'an unclassed entry would read as a covered claim');
  for (const entry of FOUNDATION_SOURCE_INDEX) {
    assert.ok(foundationSourceClassLabel(entry.authority_class), `${entry.rule_id} label resolves`);
  }
});
ok('RR16 every method domain has a seed — the open-hole enumeration is honest', () => {
  for (const domain of FOUNDATION_METHOD_DOMAIN) {
    const seeds = FOUNDATION_RULE_REGISTRY.allRules().filter((r) => r.domain === domain || r.domain.startsWith(domain + '.'));
    assert.ok(seeds.length > 0, `${domain} carries at least one seed (held counts — it documents the gap)`);
  }
});
ok('RR17 the license policy forbids paid-standard content reproduction', () => {
  assert.equal(FOUNDATION_SOURCE_LICENSE_POLICY.paid_standards_no_content_reproduction, true);
  assert.equal(FOUNDATION_SOURCE_LICENSE_POLICY.candidate_source_cannot_gate, true);
  assert.ok(FOUNDATION_SOURCE_LICENSE_POLICY.paid_standards_list.includes('ACI 318'));
});
ok('RR18 authority-class lookup resolves honestly for known and unknown ids', () => {
  const known = FOUNDATION_SOURCE_INDEX[0];
  assert.equal(foundationSourceAuthorityClass(known.rule_id), known.authority_class);
  assert.equal(foundationSourceAuthorityClass('NONEXISTENT'), null, 'unknown ids null, never a fabricated class');
  assert.equal(foundationSourceAuthorityClass(42), null);
});
ok('RR19 held rules are visible by default in allRules but excluded from gating lookups', () => {
  const stats = FOUNDATION_RULE_REGISTRY.stats();
  assert.ok(stats.total === stats.active + stats.held, 'the tally is exact');
  const withHeld = FOUNDATION_RULE_REGISTRY.allRules({ includeHeld: true }).length;
  const activeOnly = FOUNDATION_RULE_REGISTRY.allRules({ includeHeld: false }).length;
  assert.ok(withHeld >= activeOnly, 'held inclusion is monotonic');
  const domainHeld = foundationRulesForDomain('*', {}, { includeHeld: false });
  assert.ok(domainHeld.every((r) => r.status === 'active'), 'gating lookups exclude held rules');
});

console.log(`foundation-rule-registry passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
