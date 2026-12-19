// scripts/test-foundation-ai-review.mjs
// Behavioral suite for foundationAiReview — the AI-honesty boundary. The
// context builder never sends pricing snapshots or unapplied proposals,
// bounds every input, and names exactly what the model cannot know; the
// response validator rejects anything unexpected wholesale and hardcodes
// engineering_approved false — no AI output can ever self-certify.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationAiReview.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/airev', { recursive: true });
fs.writeFileSync('.audit-work/airev/ai.bundle.mjs', bundle.outputFiles[0].text);
const { prepareFoundationAiReview, foundationAiReviewPatch, FOUNDATION_AI_REVIEW_POLICY } = await import(
  pathToFileURL(path.resolve('.audit-work/airev/ai.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const project = (extra = {}) => ({
  id: 'p1', updated_date: '2026-12-19T00:00:00.000Z',
  items: [{
    component_id: 'cmp-1', foundation_type: 'spread_foot', quantity: 1,
    length_inches: 96, width_inches: 96, depth_inches: 12, include_rebar: true,
  }],
  poles: [], ...extra,
});

// ─── context preparation ────────────────────────────────────────────────────
ok('AI1 a well-formed project prepares bounded structured context', () => {
  const r = prepareFoundationAiReview(project());
  assert.ok(r.key && r.context, 'key + context');
  assert.equal(r.context.foundations.length, 1);
  assert.equal(r.context.foundations[0].length_inches, 96);
  assert.equal(r.context.units, 'Dimensions are provided in inches; missing values are unknown.',
    'the units contract is explicit — the model never guesses scale');
});
ok('AI2 the unverified-information disclosure is always present and honest', () => {
  const r = prepareFoundationAiReview(project());
  const gaps = r.context.information_not_verified;
  assert.ok(gaps.some((g) => g.includes('wind')), 'wind criteria disclosed');
  assert.ok(gaps.some((g) => g.includes('Soil bearing')), 'soil disclosed');
  assert.ok(gaps.some((g) => g.includes('Engineering-reviewed')), 'engineering review disclosed');
});
ok('AI3 pricing snapshots and unapplied proposals never reach the model', () => {
  const p = project();
  p.items[0].reinforcement_proposal = { schema_version: 1, design: {} };
  p.items[0].pricing_basis_snapshot = { frozen: 'money' };
  p.items[0].total_cost = 5000;
  const r = prepareFoundationAiReview(p);
  const serialized = JSON.stringify(r.context);
  assert.ok(!serialized.includes('pricing_basis_snapshot'), 'no frozen money in context');
  assert.ok(!serialized.includes('reinforcement_proposal'), 'no unapplied proposals');
  assert.ok(!serialized.includes('total_cost'), 'no pricing at all — the review is geometric, never financial');
});
ok('AI4 the active v2 design is included but stripped to structural fields only', () => {
  const p = project();
  p.items[0].reinforcement_calculation_version = 2;
  p.items[0].reinforcement_design = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24, catalog_id: 'secret-sku-pricing' },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  };
  const r = prepareFoundationAiReview(p);
  const design = r.context.foundations[0].reinforcement_design;
  assert.ok(design, 'the active design rides');
  assert.equal(design.bar_diameter_inches, 0.5);
  assert.equal(design.supports.mode, 'auto');
  assert.ok(!('spacing_inches' in design.supports) || design.supports.spacing_inches === null,
    'supports strip to mode/reason only');
});
ok('AI5 empty projects refuse — never a review of nothing', () => {
  assert.throws(() => prepareFoundationAiReview({ items: [], poles: [] }), /Add a foundation or pole/);
  assert.throws(() => prepareFoundationAiReview(null), /unavailable/);
  assert.throws(() => prepareFoundationAiReview({}), /Add a foundation or pole/);
});
ok('AI6 malformed inputs throw — never coerced into review context', () => {
  const p = project();
  p.items[0].length_inches = { nested: 'object' };
  assert.throws(() => prepareFoundationAiReview(p), /cannot be included/);
  const p2 = project({ items: 'not-array' });
  assert.throws(() => prepareFoundationAiReview(p2), /valid records/);
});
ok('AI7 oversized designs refuse with an honest size bound', () => {
  const p = project();
  // 100 items each carrying a large caption field pushes past 64k.
  p.items = Array.from({ length: 100 }, (_, i) => ({
    component_id: `c${i}`, foundation_type: 'spread_foot', quantity: 1,
    length_inches: 96, width_inches: 96, depth_inches: 12,
    description: 'x'.repeat(900),
  }));
  // description is not a selected field, so instead stuff rebar_size labels.
  p.items.forEach((it) => { it.rebar_size = `#4-${'y'.repeat(1800)}`; });
  assert.throws(() => prepareFoundationAiReview(p), /too large/);
});

// ─── response validation ────────────────────────────────────────────────────
const validResponse = () => ({
  recommendation_markdown: 'Consider verifying soil bearing capacity.',
  information_gaps: ['soil bearing unknown'],
});
ok('AI8 a well-formed response patches with engineering approval hardcoded false', () => {
  const patch = foundationAiReviewPatch(validResponse(), { sourceKey: 'k1', generatedAt: '2026-12-19T01:00:00.000Z' });
  assert.equal(patch.ai_engineering_recommendation, 'Consider verifying soil bearing capacity.');
  assert.equal(patch.ai_engineering_data.engineering_approved, false, 'no AI output can ever self-certify');
  assert.equal(patch.ai_engineering_data.review_status, 'preliminary_only');
  assert.equal(patch.ai_engineering_data.policy_version, FOUNDATION_AI_REVIEW_POLICY);
  assert.deepEqual(patch.ai_engineering_data.information_gaps, ['soil bearing unknown']);
});
ok('AI9 unexpected response fields reject the WHOLE patch — no partial application', () => {
  const evil = { ...validResponse(), engineering_approved: true, apply_these_changes: { items: [] } };
  assert.throws(() => foundationAiReviewPatch(evil, { sourceKey: 'k1', generatedAt: '2026-12-19T01:00:00.000Z' }),
    /unexpected fields/, 'an AI response carrying instructions or self-approval is rejected wholesale');
});
ok('AI10 malformed responses never apply — missing key, bad dates, empty markdown', () => {
  assert.throws(() => foundationAiReviewPatch({ recommendation_markdown: '', information_gaps: [] }, { sourceKey: 'k', generatedAt: '2026-12-19T01:00:00.000Z' }), /could not be verified/);
  assert.throws(() => foundationAiReviewPatch(validResponse(), { sourceKey: '', generatedAt: '2026-12-19T01:00:00.000Z' }), /could not be verified/);
  assert.throws(() => foundationAiReviewPatch(validResponse(), { sourceKey: 'k', generatedAt: 'not-a-date' }), /could not be verified/);
  assert.throws(() => foundationAiReviewPatch(null, { sourceKey: 'k', generatedAt: '2026-12-19T01:00:00.000Z' }), /unexpected fields/);
  const tooManyGaps = { recommendation_markdown: 'ok', information_gaps: Array.from({ length: 13 }, (_, i) => `gap ${i}`) };
  assert.throws(() => foundationAiReviewPatch(tooManyGaps, { sourceKey: 'k', generatedAt: '2026-12-19T01:00:00.000Z' }), /could not be verified/);
});

console.log(`foundation-ai-review passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
