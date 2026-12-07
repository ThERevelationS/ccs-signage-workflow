#!/usr/bin/env node
// ai-auditor tests — routing KAT (the model proposes, code decides), the
// audit-lane queue ordering, the memory cull order, and a mocked-ACP loop
// over the real claim→prompt→out-file→consume cycle (fake session object,
// no devin.exe spawned).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decideAction, isStrictEraVerified, actionAlreadyApplied, overlayPendingLocality, STRICT_VERIFY_ERA_AT } from './permitting-ai-auditor.mjs';
import { boostTargets, boostClassFor, spliceBoosts, BOOST_CLASS } from './lib/research-boost.mjs';
import { cullPlan } from './lib/ai-sessions.mjs';
import { answerChunk, queueLaneRank, adjudicationSessionCap, adjudicationReservedSessions } from './lib/devin-llm.mjs';
import { EXTRACT_PROMPT_VERSION } from './lib/extract-unit.mjs';
import { judgePendingGroups, matchJudgeResults, vkey } from './lib/promote-judge.mjs';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log(`  ok  ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };
const streamedAnswer = [
  { sessionUpdate: 'agent_thought_chunk', content: { text: 'Maybe {role, quote}' } },
  { sessionUpdate: 'agent_message_chunk', content: { text: '{"results":' } },
  { sessionUpdate: 'agent_message_chunk', content: { text: '[]}' } },
].map(answerChunk).join('');
ok(streamedAnswer === '{"results":[]}', 'ACP does not mix reasoning text into the JSON answer');

const set = { demote_cap_hr: 50, breaker_pct: 5 };
// Pending full-array writes must overlay the pre-write point read, otherwise
// two quick actions on one locality each derive from the stale baseline and
// the later outbox update clobbers the first.
{
  const live = { id: 'l1', offices: [{ id: 'a' }, { id: 'b' }], untouched: 'live' };
  const pending = { at: Date.now(), data: { offices: [{ id: 'a', renamed: true }, { id: 'b' }] } };
  const merged = overlayPendingLocality(live, pending);
  ok(merged.offices[0].renamed === true && merged.untouched === 'live', 'pending write overlays offices while preserving unrelated live fields');
  ok(overlayPendingLocality(live, { at: Date.now() - 11 * 60e3, data: pending.data }) === live, 'expired pending write overlay falls back to the live read');
}
const meta = { offices: [
  { office_id: 'o1', name: 'Zoning Inspector', status: 'staff_verified', evidence: [{ quote: 'The Zoning Inspector issues all sign permits.', url: 'https://cityofexample.gov/zoning' }] },
  { office_id: 'o2', name: 'HALL RENTALS Zoning Office', status: 'needs_verification', evidence: [] },
  { office_id: 'o3', name: 'Police Department', status: 'staff_verified', evidence: [] },
  { office_id: 'o4', name: 'Building Department', status: 'needs_verification', evidence: [] },
] };

console.log('routing — demote gate:');
// The model says demote but the deterministic check still passes → no demotion.
ok(decideAction(meta, { office_id: 'o1', type: 'role_not_supported_by_quote', field: 'sign_permit' }, { set, demoteAgreed: false, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 1, cleanerOutput: null }) === 'discarded_check_passed', 'model says demote, deterministic check passes → discarded, NOT demoted');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: false, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 1, cleanerOutput: null }) === 'discarded_check_passed', 'wrong_jurisdiction on verified office → discarded when check passes');
ok(decideAction(meta, { office_id: 'o1', type: 'role_not_supported_by_quote', field: 'sign_permit' }, { set, demoteAgreed: true, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 1, cleanerOutput: null }) === 'demote', 'check agrees → demote');
// The demote gate only applies to VERIFIED offices — unverified offices fall through to normal types.
ok(decideAction(meta, { office_id: 'o4', type: 'role_not_supported_by_quote', field: 'x' }, { set, demoteAgreed: false }) === 'logged', 'role finding on unverified office → logged, never demoted');

console.log('routing — cap + breaker:');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 50, verifiedAudited: 100, verifiedFlagged: 1, cleanerOutput: null }) === 'cap_limited', '50/hr demote cap blocks the 51st');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 6, cleanerOutput: null }) === 'breaker_tripped', 'breaker trips over 5% of verified flagged');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 5, cleanerOutput: null }) === 'demote', 'exactly 5% flagged does not trip (strictly greater)');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 0, verifiedAudited: 10, verifiedFlagged: 10, cleanerOutput: null }) === 'demote', 'breaker needs >20 verified audited before it can trip');
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 0, verifiedAudited: 100, verifiedFlagged: 1, breakerTripped: true, cleanerOutput: null }) === 'breaker_tripped', 'an already-tripped breaker stays tripped');
// breaker beats the cap: tripped → breaker_tripped even when the cap is also full
ok(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction', field: 'x' }, { set, demoteAgreed: true, demoteTokens: 50, verifiedAudited: 100, verifiedFlagged: 6, cleanerOutput: null }) === 'breaker_tripped', 'breaker outranks the hourly cap');

console.log('routing — cleaner-only renames:');
ok(decideAction(meta, { office_id: 'o2', type: 'junk_name', suggested: 'Whatever The Model Said' }, { set, cleanerOutput: 'Zoning Office' }) === 'name_cleaned', 'junk_name applies the CLEANER output, not the model suggestion');
ok(decideAction(meta, { office_id: 'o3', type: 'junk_name' }, { set, cleanerOutput: 'Police Department' }) === 'discarded_cleaner_noop', 'cleaner returning the same name discards the finding');
ok(decideAction(meta, { office_id: 'o2', type: 'junk_name' }, { set, cleanerOutput: null }) === 'discarded_cleaner_noop', 'no cleaner output → discard (model text never applied)');

console.log('routing — non-permit + boosts + fallthrough:');
ok(decideAction(meta, { office_id: 'o3', type: 'non_permit_body' }, { set }) === 'retire_non_permit', 'non_permit_body retires when the tightened rule agrees (police)');
ok(decideAction(meta, { office_id: 'o1', type: 'non_permit_body' }, { set }) === 'review_rule_disagrees', 'non_permit_body the rule rejects → human review, never applied');
for (const t of ['contact_mismatch', 'wrong_county_or_type', 'duplicate_office', 'wrong_jurisdiction']) {
  ok(decideAction(meta, { office_id: 'o2', type: t }, { set }) === 'sent_to_researchers', `${t} → researcher boost lane (never auto-written)`);
}
ok(decideAction(meta, { office_id: 'o2', type: 'stale_or_placeholder' }, { set }) === 'logged', 'stale_or_placeholder → findings list');
ok(decideAction(meta, { office_id: 'o2', type: 'other' }, { set }) === 'logged', 'other → findings list');

console.log('strict-era breaker population + repeat suppression:');
ok(isStrictEraVerified({ authority_verified_at: '2026-11-27T00:00:00.000Z' }) === true, 'authority_verified_at after judge go-live is strict-era');
ok(isStrictEraVerified({ authority_verified_at: STRICT_VERIFY_ERA_AT }) === true, 'the strict-era boundary itself counts');
ok(isStrictEraVerified({ authority_verified_at: '2026-11-26T21:59:59.000Z' }) === false, 'pre-go-live verification is legacy');
ok(isStrictEraVerified({ authority_verified_at: null, verified_at: '2026-11-27T00:00:00.000Z' }) === true, 'strict verifier rows stamped with the deployed verified_at field count');
ok(isStrictEraVerified({ authority_verified_at: null, verified_at: '2026-11-26T21:00:00.000Z' }) === false, 'pre-go-live verified_at remains legacy');
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
ok(actionAlreadyApplied([{ at: iso(now - 3600e3), action: 'rename', office_id: 'o2', before_name: 'Planning Planning Commission', after_name: 'Planning Commission' }], { action: 'rename', office_id: 'o2', before_name: 'Planning Planning Commission', after_name: 'Planning Commission' }, now) === true, 'identical rename inside 7 days is already_applied');
ok(actionAlreadyApplied([{ at: iso(now - 3600e3), action: 'rename', office_id: 'o2', before_name: 'Planning Planning Commission', after_name: 'Planning Commission' }], { action: 'rename', office_id: 'o2', before_name: 'Planning Commission', after_name: 'Commission' }, now) === false, 'different before→after rename is not suppressed');
ok(actionAlreadyApplied([{ at: iso(now - 8 * 24 * 3600e3), action: 'rename', office_id: 'o2', before_name: 'A', after_name: 'B' }], { action: 'rename', office_id: 'o2', before_name: 'A', after_name: 'B' }, now) === false, 'rename suppression expires after 7 days');
ok(actionAlreadyApplied([{ at: iso(now - 3600e3), action: 'demote', office_id: 'o1', before_status: 'staff_verified', after_status: 'needs_recheck' }], { action: 'demote', office_id: 'o1', before_status: 'staff_verified', after_status: 'needs_recheck' }, now) === true, 'identical demote transition inside 7 days is already_applied');
ok(actionAlreadyApplied([{ at: iso(now - 3600e3), action: 'demote', office_id: 'o1' }], { action: 'demote', office_id: 'o1', before_status: 'staff_verified', after_status: 'needs_recheck' }, now) === false, 'legacy demote rows without a before→after transition do not suppress');

console.log('queue order — audit lane:');
ok(queueLaneRank('judge-x.json') < queueLaneRank('audit-x.json') && queueLaneRank('audit-x.json') < queueLaneRank('adjudicate-x.json'), 'judge units run before audit units, adjudication last');
ok(adjudicationReservedSessions(8) === 2 && adjudicationSessionCap(8) === 6, 'an eight-session pool reserves two sessions from the adjudication flood');
ok(adjudicationReservedSessions(2) === 1 && adjudicationSessionCap(2) === 1 && adjudicationSessionCap(1) === 1, 'small pools reserve one session while a one-session pool can still drain adjudication');
ok(boostClassFor('demote') === 'demote' && boostClassFor('needs_recheck') === 'recheck' && boostClassFor('exists_unproven') === 'exists_unproven' && boostClassFor('provider_resolution') === 'provider_resolution' && boostClassFor('judge_unclear') === 'judge_unclear' && boostClassFor('wrong_jurisdiction') === 'jurisdiction' && boostClassFor('wrong_county_or_type') === 'jurisdiction' && boostClassFor('contact_mismatch') === 'contact' && boostClassFor('duplicate_office') === 'contact', 'finding types map to verification → jurisdiction → contact classes');
ok(BOOST_CLASS.demote < BOOST_CLASS.recheck && BOOST_CLASS.recheck < BOOST_CLASS.exists_unproven && BOOST_CLASS.exists_unproven < BOOST_CLASS.provider_resolution && BOOST_CLASS.provider_resolution < BOOST_CLASS.judge_unclear && BOOST_CLASS.judge_unclear < BOOST_CLASS.jurisdiction && BOOST_CLASS.jurisdiction < BOOST_CLASS.contact, 'class order is verification-producing first, jurisdiction second, contact hygiene last');
const locMap = new Map([
  ['L1', { id: 'L1', offices: [{ id: 'oA' }] }],
  ['L2', { id: 'L2', offices: [{ id: 'oB' }] }],
  ['L3', { id: 'L3', offices: [{ id: 'oC' }] }],
  ['L4', { id: 'L4', duplicate_of: 'x', offices: [] }],
  ['L5', { id: 'L5', offices: [{ id: 'oE' }] }],
  ['L6', { id: 'L6', offices: [{ id: 'oF' }] }],
  ['L7', { id: 'L7', offices: [{ id: 'oG' }] }],
  ['L8', { id: 'L8', offices: [{ id: 'oH' }] }],
]);
const boosts = [
  { bid: 'b1', cls: 'contact', locality_id: 'L1', finding: { type: 'contact_mismatch' } },
  { bid: 'b2', cls: 'demote', locality_id: 'L2', finding: { type: 'demote' } },
  { bid: 'b3', cls: 'jurisdiction', locality_id: 'L3', finding: { type: 'wrong_county_or_type' } },
  { bid: 'b4', cls: 'contact', locality_id: 'L4', finding: { type: 'duplicate_office' } },
  { bid: 'b5', cls: 'contact', locality_id: 'L2', finding: { type: 'contact_mismatch' } },
  // Pre-rebalance rows filed verification-producing types in coarse buckets;
  // effective classification must still put them ahead of jurisdiction/contact.
  { bid: 'b6', cls: 'contact', locality_id: 'L5', finding: { type: 'exists_unproven' } },
  { bid: 'b7', cls: 'contact', locality_id: 'L6', finding: { type: 'provider_resolution' } },
  { bid: 'b8', cls: 'recheck', locality_id: 'L7', finding: { type: 'needs_recheck' } },
  { bid: 'b9', cls: 'recheck', locality_id: 'L8', finding: { type: 'judge_unclear' } },
];
const bt = boostTargets(boosts, locMap, () => 3);
ok(bt.length === 5, 'one crawlable boost target per live locality (tombstone dropped, same-loc merged, hygiene diverted)');
ok(bt[0].locality_id === 'L2' && bt[0].boostCls === 'demote', 'demoted verified offices lead the lane');
ok(bt[1].locality_id === 'L7' && bt[1].boostCls === 'recheck', 'needs_recheck re-proofs are second');
ok(bt[2].locality_id === 'L5' && bt[2].boostCls === 'exists_unproven', 'legacy exists_unproven rows jump ahead despite their stale contact bucket');
ok(bt[3].locality_id === 'L6' && bt[3].boostCls === 'provider_resolution', 'provider-resolution boosts follow missing-proof boosts');
ok(bt[4].locality_id === 'L8' && bt[4].boostCls === 'judge_unclear', 'judge-unclear boosts finish the verification-producing crawl group');
ok(bt.every((t) => t.boostCls !== 'jurisdiction' && t.boostCls !== 'contact'), 'jurisdiction/contact hygiene never occupies a crawl slot');
ok(bt[0].tier === 3 && bt[0].boost === 'b2' && bt[0].boost_ids.includes('b2'), 'boost target keeps its untried tier plus merged boost ids');
// The lane itself: strict user/demote work stays first, then two ordinary
// boosts admit one normal tier/gap target.
const open = [{ locality_id: 'T1', tier: 1 }, { locality_id: 'T2', tier: 2 }];
const merged = spliceBoosts(bt, open);
ok(merged.map((t) => t.locality_id).join(',') === 'L2,L7,L5,T1,L6,L8,T2', 'audit boosts interleave 2:1 with normal targets after strict-priority work');
ok(spliceBoosts([], open) === open, 'empty boost list leaves the open list untouched');

console.log('cull order — memory pressure:');
const GB = 1024 ** 3;
let cp = cullPlan({ deficitBytes: 0.6 * GB, researchers: 5, extractSessions: 2, auditSessions: 3, avgResRssBytes: 0.5 * GB, avgDevinRssBytes: 0.4 * GB });
ok(cp.resCuts === 2 && cp.extCuts === 0 && cp.audCuts === 0, 'researchers are culled before any AI session');
cp = cullPlan({ deficitBytes: 2.2 * GB, researchers: 3, extractSessions: 2, auditSessions: 3, avgResRssBytes: 0.5 * GB, avgDevinRssBytes: 0.4 * GB });
ok(cp.resCuts === 3 && cp.extCuts === 2 && cp.audCuts === 0, 'extractor sessions are cut once researchers run out');
cp = cullPlan({ deficitBytes: 4.0 * GB, researchers: 4, extractSessions: 2, auditSessions: 3, avgResRssBytes: 0.5 * GB, avgDevinRssBytes: 0.4 * GB });
ok(cp.resCuts === 4 && cp.extCuts === 2 && cp.audCuts >= 1 && cp.audCuts <= 3, 'auditor sessions are the LAST to be culled');

{
  const old = { office_id: 'office', role: 'zoning', cand_hash: 'old', at: '2026-12-01' };
  const fresh = { ...old, cand_hash: 'new', at: '2026-12-02' };
  const building = { ...fresh, role: 'building' };
  const key = (r) => vkey(r.office_id, r.role, r.cand_hash);
  const candidates = new Map([old, fresh, building].map((r) => [key(r), r]));
  const groups = judgePendingGroups(candidates, new Map());
  const roles = [...groups.get('office').roles.values()];
  ok(roles.length === 2 && roles[0] === fresh, 'one evidence version per role, newest first');
  const verdicts = new Map([[key(fresh), true]]);
  ok(judgePendingGroups(candidates, verdicts).get('office').roles.get('zoning') === old, 'other evidence remains eligible after the first verdict');
  const good = { role: 'zoning', verdict: 'yes' };
  const result = matchJudgeResults({ office_id: 'office', roles }, [good, good, { ...good, role: 'other' }, { role: 'building' }], new Map());
  ok(result.matches[0]?.entry === fresh && result.matches.length === 1 && result.duplicate === 1 && result.invalid === 2, 'only the valid, unique, attached reply is written');
  ok(matchJudgeResults({ office_id: 'office', roles }, [good], verdicts).duplicate === 1, 'already-recorded reply is counted as a duplicate');
  ok(matchJudgeResults({ office_id: 'office', roles: [old, fresh] }, [good], new Map()).invalid === 1, 'legacy ambiguous reply cannot attach to the wrong evidence');
}

console.log('mocked ACP batch loop (subprocess, real claim/out files):');
// devin-llm binds its queue dir at module load — run in a clean subprocess
// with DEVIN_LLM_QUEUE set, driving runBatch() with a fake session object.
const cwd = mkdtempSync(join(tmpdir(), 'permitting-mock-acp-'));
const llmUrl = new URL('./lib/devin-llm.mjs', import.meta.url).href;
const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
  import { spawnSync } from 'node:child_process';
  import { writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
  const llm = await import(${JSON.stringify(llmUrl)});
  const out = {};
  // Happy path: fake worker answers all 3 units.
  llm.enqueueUnit({ id: 'm1', prompt: 'p1', schema: {}, meta: { jurisdiction: 'A' } });
  llm.enqueueUnit({ id: 'm2', prompt: 'p2', schema: {}, meta: { jurisdiction: 'B' } });
  llm.enqueueUnit({ id: 'm3', prompt: 'p3', schema: {}, meta: { jurisdiction: 'C' } });
  const fake = { busy: false, sessionId: 'mock-sess', reply: '',
    async prompt() { return { ok: true, reply: JSON.stringify({ results: [
      { id: 'm1', output: { findings: [] } },
      { id: 'm2', output: { findings: [{ type: 'other' }] } },
      { id: 'm3', output: { error: 'none' } },
      { id: 'm1', output: { overwritten: true } },
    ] }), stopReason: 'end_turn' }; } };
  const res1 = await llm.runBatch(fake);
  out.produced = res1.produced;
  out.queueEmpty = llm.queueDepth() === 0;
  out.outFiles = ['m1','m2','m3'].every((id) => existsSync('.audit-work/test-mockacp-out/' + id + '.json'));
  out.metaRides = llm.outputFor('m1')?.meta?.jurisdiction === 'A';
  out.firstOutputPreserved = Array.isArray(llm.outputFor('m1')?.output?.findings);
  const archive = readFileSync('.audit-work/devin-llm-archive/mock-sess.jsonl', 'utf8').trim().split('\\n').map(JSON.parse);
  out.archived = archive.filter((r) => r.kind === 'output').length === 3 && archive.at(-1).kind === 'batch_done';
  out.sessionTracked = llm.sessionFor('m2') === -1; // fake worker isn't in the pool — claims use idx -1
  // Failure path: a cancelled prompt must UNCLAIM the units back to the queue.
  llm.enqueueUnit({ id: 'm4', prompt: 'p4', schema: {} });
  const res2 = await llm.runBatch({ busy: false, sessionId: 'mock2', reply: '', async prompt() { return { ok: false, error: 'cancelled' }; } });
  out.failProduced = res2.produced;
  out.unclaimed = llm.queueDepth() === 1 && existsSync('.audit-work/test-mockacp-queue/m4.json');
  llm.clearUnit('m4');
  // Lane isolation: judges batch together and never share a model response
  // with the effectively-infinite adjudication backlog.
  llm.enqueueUnit({ id: 'judge-j1', prompt: 'j1', schema: {}, meta: { jurisdiction: 'J1' } });
  llm.enqueueUnit({ id: 'judge-j2', prompt: 'j2', schema: {}, meta: { jurisdiction: 'J2' } });
  llm.enqueueUnit({ id: 'adjudicate-a1', prompt: 'a1', schema: {}, meta: { jurisdiction: 'A1' } });
  const res3 = await llm.runBatch({ busy: false, sessionId: 'mock3', reply: '', async prompt() { return { ok: true, reply: JSON.stringify({ results: [
    { id: 'judge-j1', output: { results: [] } },
    { id: 'judge-j2', output: { results: [] } },
    { id: 'adjudicate-a1', output: { verdict: 'invalid' } },
  ] }), stopReason: 'end_turn' }; } });
  out.judgeProduced = res3.produced;
  out.judgeLaneOnly = res3.produced === 2 && existsSync('.audit-work/test-mockacp-out/judge-j1.json') && existsSync('.audit-work/test-mockacp-out/judge-j2.json') && !existsSync('.audit-work/test-mockacp-out/adjudicate-a1.json');
  out.adjudicateRemains = existsSync('.audit-work/test-mockacp-queue/adjudicate-a1.json');
  // ACP sessions are serial: a second runBatch on the same worker must be
  // rejected synchronously even while the first call is still in its auth/claim
  // prelude. Without this the drain loop can interleave prompts on one session.
  llm.clearUnit('adjudicate-a1');
  llm.enqueueUnit({ id: 'm5', prompt: 'p5', schema: {} });
  let releaseSlow;
  const slowGate = new Promise((resolve) => { releaseSlow = resolve; });
  const slow = { busy: false, sessionId: 'mock-slow', reply: '', async prompt() { await slowGate; return { ok: true, reply: JSON.stringify({ results: [{ id: 'm5', output: { ok: true } }] }), stopReason: 'end_turn' }; } };
  const slowRun = llm.runBatch(slow);
  await new Promise((resolve) => setTimeout(resolve, 25));
  out.marksBusySynchronously = slow.busy === true;
  const producer = spawnSync(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(`await import(${JSON.stringify(llmUrl)})`)}]);
  out.producerLeavesClaim = producer.status === 0 && llm.queueDepth() === 0;
  const overlap = await llm.runBatch(slow);
  out.overlapRejected = overlap.lane === 'busy' && overlap.spawned === false;
  releaseSlow();
  await slowRun;
  writeFileSync('.audit-work/test-mockacp-queue/orphan.json.claim-0', '{}');
  writeFileSync('.audit-work/test-mockacp-queue/m5.json.claim-1', '{}');
  llm.recoverQueueClaims();
  out.recovered = existsSync('.audit-work/test-mockacp-queue/orphan.json') && !existsSync('.audit-work/test-mockacp-queue/m5.json');
  llm.clearUnit('orphan');
  const quote = 'The Building Department issues building permits for new construction.';
  llm.enqueueUnit({ id: 'loc-legacy', kind: 'ai-extract', prompt: 'old instructions', meta: {
    locality_id: 'legacy', jurisdiction: 'Example', state: 'OH', outcome_id: 'correlation',
    offices: [{ roles_missing: ['building'] }], proof_expectation: 'Confirm the issuing department.',
    pages: [{ url: 'https://example.gov/building', text: 'Building permit fees', full_text: quote }],
  } });
  let promptText = '';
  const legacyWorker = { busy: false, async prompt(text) {
    promptText = text;
    return { ok: true, reply: JSON.stringify({ results: [{ id: 'loc-legacy', output: { answers: [] } }] }) };
  } };
  await llm.runBatch(legacyWorker);
  const upgraded = llm.outputFor('loc-legacy')?.meta;
  out.upgraded = promptText.includes(quote) && promptText.includes('institutional name') && promptText.includes('Confirm the issuing department.')
    && !promptText.includes('old instructions') && !promptText.includes('full_text') && upgraded?.prompt_version === ${EXTRACT_PROMPT_VERSION}
    && upgraded.outcome_id === 'correlation' && upgraded.pages[0].full_text === quote;
  llm.clearUnit('loc-legacy');
  for (const id of ['m1','m2','m3','m4','m5','judge-j1','judge-j2','adjudicate-a1']) llm.clearUnit(id);
  rmSync('.audit-work/test-mockacp-queue', { recursive: true, force: true });
  rmSync('.audit-work/test-mockacp-out', { recursive: true, force: true });
  console.log('MOCKRES:' + JSON.stringify(out));
`], { env: { ...process.env, DEVIN_LLM_QUEUE: 'test-mockacp', CCS_FLEET_SESSIONS_DIR: join(cwd, 'sessions') }, encoding: 'utf8', cwd, timeout: 60000 });
rmSync(cwd, { recursive: true, force: true });
const line = (r.stdout || '').trim().split('\n').find((l) => l.startsWith('MOCKRES:'));
const mr = line ? JSON.parse(line.slice(8)) : {};
ok(mr.produced === 3 && mr.outFiles && mr.queueEmpty, 'all 3 mocked answers land as out-files and leave the queue');
ok(mr.metaRides === true, 'unit meta rides inside the out-file for the consumer');
ok(mr.firstOutputPreserved && mr.archived, 'repeated unit reply does not overwrite the first result, and batch outputs reach the archive');
ok(mr.failProduced === 0 && mr.unclaimed === true, 'a cancelled prompt unclaims the unit back to the queue (never lost)');
ok(mr.judgeProduced === 2 && mr.judgeLaneOnly === true && mr.adjudicateRemains === true, 'judge units batch together lane-isolated while adjudication stays queued');
ok(mr.marksBusySynchronously === true && mr.overlapRejected === true, 'runBatch serialises one ACP session before the first await');
ok(mr.producerLeavesClaim === true, 'an independent producer importing the queue cannot requeue an active claim');
ok(mr.recovered === true, 'explicit consumer recovery requeues an orphan but never replays an existing output');
ok(mr.upgraded === true, 'legacy extraction claim uses current prompt and round-trips the actual evidence metadata');
if (!line) console.log('   (mock subprocess output:', (r.stdout || '').slice(-300), (r.stderr || '').slice(-300), ')');
else if (!(mr.judgeProduced === 2 && mr.judgeLaneOnly === true && mr.adjudicateRemains === true)) console.log('   (mock lane detail:', JSON.stringify(mr), ')');


console.log('judge bare-array output regression (subprocess):');
const auditorUrl = new URL('./permitting-ai-auditor.mjs', import.meta.url).href;
const judgeScratch = mkdtempSync(join(tmpdir(), 'judge-bare-array-'));
const judgeHarness = `
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
const auditor = await import(${JSON.stringify(auditorUrl)});
const out = {};
mkdirSync('.audit-work/audit-out', { recursive: true });
const meta = {
  prompt_version: 'judge_prompt_v2', office_id: 'office-j', locality_id: 'loc-j', office_name: 'Zoning Inspector',
  jurisdiction: { name: 'Alpha', state: 'OH', county: 'Beta' },
  roles: [{ role: 'zoning', entry_office_name: 'Zoning Inspector', url: 'https://alpha.gov/zoning', quote: 'The Zoning Inspector issues zoning permits in Alpha.', cand_hash: 'hash-z', at: '2026-12-01T00:00:00.000Z' }],
};
writeFileSync('.audit-work/audit-out/judge-bare.json', JSON.stringify({
  __meta: meta, __model: 'mock',
  output: [
    { role: 'zoning', verdict: 'yes', provider: 'Zoning Inspector', same_jurisdiction: true, reason: 'issues zoning permits' },
    { role: 'building', verdict: 'yes', provider: 'Building Department', same_jurisdiction: true, reason: 'not an attached role' },
  ],
}));
await auditor.processJudgeOutputs();
out.verdicts = existsSync('.audit-work/judge-verdicts.jsonl') ? readFileSync('.audit-work/judge-verdicts.jsonl', 'utf8').trim().split(String.fromCharCode(10)).filter(Boolean).map(JSON.parse) : [];
out.outCleared = !existsSync('.audit-work/audit-out/judge-bare.json');
out.events = existsSync(process.env.PERMIT_EVENTS_PATH) ? readFileSync(process.env.PERMIT_EVENTS_PATH, 'utf8').trim().split(String.fromCharCode(10)).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
console.log('JUDGERES:' + JSON.stringify(out));
`;
writeFileSync(join(judgeScratch, 'harness.mjs'), judgeHarness);
const jr = spawnSync(process.execPath, ['harness.mjs'], {
  cwd: judgeScratch,
  env: {
    ...process.env,
    DEVIN_LLM_QUEUE: 'audit',
    PERMIT_AUDIT_DIR: join(judgeScratch, '.audit-work'),
    PERMIT_EVENTS_PATH: join(judgeScratch, 'events.jsonl'),
    DEVIN_LLM_EVENTS_PATH: join(judgeScratch, 'events.jsonl'),
    CCS_FLEET_SESSIONS_DIR: join(judgeScratch, 'sessions'),
  },
  encoding: 'utf8', timeout: 30000,
});
rmSync(judgeScratch, { recursive: true, force: true });
const jline = (jr.stdout || '').trim().split(String.fromCharCode(10)).find((l) => l.startsWith('JUDGERES:'));
const jres = jline ? JSON.parse(jline.slice('JUDGERES:'.length)) : {};
ok(jres.verdicts?.length === 1 && jres.verdicts[0].role === 'zoning' && jres.verdicts[0].verdict === 'yes', 'bare role-array judge output writes the attached role verdict');
ok(jres.outCleared === true, 'consumed bare-array judge output clears the out file');
ok(jres.events?.some((e) => e.stage === 'ai_judge_result_skipped' && /0 duplicate, 1 invalid/.test(e.detail || '')), 'mismatched role in a bare array is counted invalid');
if (!jline) console.log('   (judge subprocess output:', (jr.stdout || '').slice(-300), (jr.stderr || '').slice(-300), ')');

console.log(`\n${fail ? 'FAIL' : 'PASS'} ai-auditor — ${pass} checks, ${fail} failures`);
process.exit(fail ? 1 : 0);
