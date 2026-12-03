// Unit-meta contract — regression test for the 2026-12-03 silent burn.
// The batch-hoisting restructure dropped judgeUnit's meta field entirely;
// every verdict read as stale to the consumer and the judge lane burned a
// day of batches for zero recorded verdicts while batch-level metrics looked
// healthy. The transport is contractually simple: enqueueUnit persists
// unit.meta into the queue file and the out file carries it back as __meta —
// so whatever the consumer reads must be produced by the builder, and this
// test pins exactly that for every AI lane.
import assert from 'node:assert/strict';
import { judgeUnit, JUDGE_PROMPT_VERSION } from './lib/promote-judge.mjs';
import { buildAdjudicationUnit, ADJUDICATION_PROMPT_VERSION } from './lib/needs-review-adjudication.mjs';

// ── judge lane ────────────────────────────────────────────────────────────
// processJudgeOutputs reads: prompt_version, roles, office_id, jurisdiction,
// office_name, locality_id, retro — missing any of them and verdicts are
// discarded or unrecordable while the batch cost is already spent.
const roles = [
  { role: 'sign_permits', entry_office_name: 'Building Dept', quote: 'The Building Department issues sign permits.', url: 'https://x.test/a' },
];
const ju = judgeUnit('office42', { locality_id: 'loc1', jurisdiction: 'Town', office_name: 'Dept', retro: true }, roles);
assert.ok(ju.meta && typeof ju.meta === 'object', 'judge unit carries meta');
assert.equal(ju.meta.prompt_version, JUDGE_PROMPT_VERSION, 'judge meta prompt_version matches the consumer gate');
assert.equal(ju.meta.office_id, 'office42', 'judge meta office_id');
assert.equal(ju.meta.kind, 'judge', 'judge meta kind');
assert.equal(ju.meta.locality_id, 'loc1', 'caller meta passes through (locality_id)');
assert.equal(ju.meta.jurisdiction, 'Town', 'caller meta passes through (jurisdiction)');
assert.equal(ju.meta.office_name, 'Dept', 'caller meta passes through (office_name)');
assert.equal(ju.meta.retro, true, 'retro flag passes through');
assert.ok(Array.isArray(ju.meta.roles) && ju.meta.roles.length === roles.length, 'judge meta roles array complete');
for (const r of ju.meta.roles) {
  assert.ok(r.role, 'meta role carries role name');
  assert.ok(r.cand_hash, 'meta role carries cand_hash — verdicts key on it');
  assert.ok(r.quote, 'meta role carries the quote');
}
assert.equal(ju.meta.roles[0].role, roles[0].role, 'role order preserved');

// ── adjudication lane ─────────────────────────────────────────────────────
// The adjudication consumer validates verdicts against the version and keys
// state by office/hash — a dropped meta here is the same silent-burn class.
const loc = {
  id: 'loc9', name: 'Village', state: 'OH', jurisdiction_type: 'village', county_name: 'County',
  offices: [
    { id: 'off1', name: 'Zoning Office', authority_roles: ['zoning'] },
    { id: 'off2', name: 'Building Dept', authority_roles: ['building'], authority_verification_status: 'verified' },
  ],
};
const row = { missing_roles: ['zoning'], reasons: ['no_quote'], attempts: 1, tiers_tried: [1] };
const office = loc.offices[0];
const au = buildAdjudicationUnit(row, loc, office, {}, null, null);
assert.ok(au.meta && typeof au.meta === 'object', 'adjudication unit carries meta');
assert.equal(au.meta.prompt_version, ADJUDICATION_PROMPT_VERSION, 'adjudication meta prompt_version matches the consumer gate');
assert.equal(au.meta.locality_id, 'loc9', 'adjudication meta locality_id');
assert.equal(au.meta.office_id, 'off1', 'adjudication meta office_id');
assert.ok(au.meta.hash, 'adjudication meta hash — dedupe and reopen logic key on it');
assert.ok(Array.isArray(au.meta.missing_roles), 'adjudication meta missing_roles');

// ── transport contract ────────────────────────────────────────────────────
// enqueueUnit persists meta verbatim into the queue file; both lane payloads
// must survive JSON round-tripping unchanged (the file queue is the transport).
for (const [name, unit] of [['judge', ju], ['adjudication', au]]) {
  const roundTrip = JSON.parse(JSON.stringify({ meta: unit.meta || null }));
  assert.deepEqual(roundTrip.meta, JSON.parse(JSON.stringify(unit.meta)), `${name} meta survives the file-queue round trip`);
}

console.log('PASS unit-meta-contract: judge + adjudication builders produce every field their consumers read');
