// test-review-recycling — controlled scratch-cwd proof that strike-limited
// offices enter guided research, user feedback resets the cap, adjudication
// boosts are reused as round 2, and only two failed rounds become final.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exhaustedProofDue, failureSummary, isFinalReviewFailure, latestOutcomeByBoost, proofExpectationForOffices, providerRecheckDue } from './lib/review-recycling.mjs';
import { buildReviewQueue } from './lib/review-queue.mjs';
import { RESEARCH_GEN } from './lib/research-claims.mjs';

assert.match(failureSummary({ reasons: ['zoning:no_quote'], missing_roles: ['zoning'] }), /clear responsibility quote/);
assert.match(proofExpectationForOffices([{ office_name: 'Office A', reasons: ['no_quote'], missing_roles: ['zoning'] }], 'Testville', 'look at trustee minutes'), /trustee minutes/);
assert.equal(isFinalReviewFailure({ recycle_count: 2, recycle_outcome: 'failed' }), true);
assert.equal(isFinalReviewFailure({ recycle_count: 1, recycle_outcome: 'failed' }), false);

{
  const crawl = { outcome_id: 'merged', locality_id: 'L', at: 1, tier: 2, boost_id: 'lead', boost_ids: ['lead', 'other'], phase: 'crawl', pending_extract: true };
  const extract = { outcome_id: 'merged', locality_id: 'L', at: 2, tier: 2, boost_id: 'lead', phase: 'extract', pending_extract: false };
  const pending = latestOutcomeByBoost([crawl]);
  assert.equal(pending.get('lead'), crawl);
  assert.equal(pending.get('other'), crawl);
  const settled = latestOutcomeByBoost([crawl, extract]);
  assert.equal(settled.get('lead'), extract);
  assert.equal(settled.get('other'), extract);
  assert.equal(latestOutcomeByBoost([crawl, { ...extract, boost_ids: ['lead'] }]).get('other').pending_extract, false);
}

{
  const office = { id: 'o', name: 'Desk', authority_roles: ['zoning'], authority_verification_status: 'needs_recheck' };
  const loc = { id: 'L', county_name: 'Test County', jurisdiction_type: 'township', jurisdiction_profile_id: 'p', offices: [office] };
  const rec = {
    status: 'needs_recheck', office_id: 'o', office_name: 'Desk', missing_roles: ['zoning'], recycle_count: 2, recycle_outcome: 'failed',
    recycle_history: ['b1', 'b2'].map((boost_id) => ({ event: 'recycle_failed', boost_id })),
  };
  const t2 = { tier: 2, locality_id: loc.id, pending_extract: false };
  const outcomes = new Map([['b1', t2], ['b2', t2]]);
  assert.equal(providerRecheckDue(rec, loc, outcomes), true);
  for (const invalid of [{ tier: 3 }, { locality_id: 'elsewhere' }, { pending_extract: true }]) {
    assert.equal(providerRecheckDue(rec, loc, new Map([['b1', t2], ['b2', { ...t2, ...invalid }]])), false);
  }
  assert.equal(providerRecheckDue({ ...rec, recycle_history: [rec.recycle_history[0], rec.recycle_history[0]] }, loc, outcomes), false);
  assert.equal(providerRecheckDue({ ...rec, office_name: 'Old Desk' }, loc, outcomes), false);
  assert.equal(providerRecheckDue({ ...rec, provider_recheck_bid: 'prior', provider_recheck_gen: RESEARCH_GEN }, loc, outcomes), false);
  assert.equal(providerRecheckDue({ ...rec, provider_recheck_bid: 'prior', provider_recheck_gen: RESEARCH_GEN - 1 }, loc, outcomes), true);
  assert.equal(providerRecheckDue(rec, loc, outcomes, { confirmed: true }), false);
}

{
  const o = { id: 'o', name: 'Desk', authority_roles: ['zoning'], authority_verification_status: 'needs_verification' };
  const rec = { locality_id: 'L', office_id: 'o', office_name: 'Desk', status: 'needs_verification', attempts: 0, verification_gaps: ['zoning:ai_judge_no'] };
  const loc = { id: 'L', offices: [o] };
  const cd = { 'gap-L': { tiers: [1, 2, 3, 4], gen: RESEARCH_GEN } };
  const eligible = (r = rec, c = cd, l = loc, a) => exhaustedProofDue(r, c, l, a);
  assert.equal(eligible(), true, 'judge no is eligible after all tiers without strikes');
  for (const reason of ['ai_judge_unclear', 'office_name_junk', 'office_name_absent_from_evidence']) {
    assert.equal(eligible({ ...rec, verification_gaps: [`zoning:${reason}`] }), true, reason);
  }
  assert.equal(eligible({ ...rec, verification_gaps: [], reasons: ['no_research'] }), true);
  assert.equal(eligible({ ...rec, status: 'needs_recheck' }, cd, { ...loc, offices: [{ ...o, authority_verification_status: 'needs_recheck' }] }), true);
  assert.equal(eligible(rec, { 'gap-L': { tiers: [1, 2, 3], gen: RESEARCH_GEN } }), false);
  assert.equal(eligible(rec, { 'gap-L': { ...cd['gap-L'], gen: RESEARCH_GEN - 1 } }), false);
  assert.equal(eligible({ ...rec, verification_gaps: [...rec.verification_gaps, 'zoning:awaiting_judge'] }), false);
  assert.equal(eligible({ ...rec, verification_gaps: ['building:ai_judge_no'] }), false);
  assert.equal(eligible(rec, cd, { ...loc, offices: [{ ...o, not_applicable_roles: { zoning: {} } }] }), false);
  assert.equal(eligible(rec, cd, { ...loc, offices: [{ ...o, name: 'New Desk' }] }), false);
  assert.equal(eligible(rec, cd, { ...loc, offices: [{ ...o, authority_verification_status: 'staff_verified' }] }), false);
  assert.equal(eligible(rec, cd, loc, { confirmed: true }), false);
  assert.equal(eligible({ ...rec, recycle_count: 1 }), false);
  assert.equal(eligible({ ...rec, recycle_active: { boost_id: 'active' } }), false);
  assert.equal(eligible({ ...rec, recycle_outcome: 'passed' }), false);
  assert.equal(eligible(rec, cd, null), false);
  assert.equal(eligible(rec, cd, { ...loc, duplicate_of: 'L2' }), false);
  assert.equal(eligible(rec, cd, { ...loc, offices: [o, o] }), false);
}

// Read-model shape: only terminal two-round failures are user-visible, and the
// row carries plain language plus research/adjudication context for feedback.
{
  const loc = { id: 'Lq', name: 'Queueville', state: 'OH', county_name: 'Queue County', offices: [{ id: 'o1', name: 'Office A', authority_roles: ['zoning'], authority_verification_status: 'needs_verification' }] };
  const key = 'Lq:o1';
  const state = { [key]: { locality_id: 'Lq', jurisdiction: 'Queueville, OH', office_id: 'o1', office_name: 'Office A', status: 'needs_verification', reasons: ['zoning:no_quote'], missing_roles: ['zoning'], attempts: 3, recycle_count: 2, recycle_outcome: 'failed', last_failed_at: new Date().toISOString() } };
  const queue = buildReviewQueue({ localities: [loc], officeState: state, profileForLocality: () => null, adjudication: { [key]: { verdict: 'exists_unproven', confirmed: true, proof_expectation: 'Find the zoning resolution.' } } });
  assert.equal(queue.total, 1);
  assert.equal(queue.items[0].review.state, 'failed_review');
  assert.match(queue.items[0].review.plain_reason, /could not prove/);
  assert.equal(queue.items[0].adjudication.proof_expectation, 'Find the zoning resolution.');
  const activeQueue = buildReviewQueue({ localities: [loc], officeState: { [key]: { ...state[key], recycle_count: 1 } } });
  assert.equal(activeQueue.total, 0, 'first-round failures stay internal while adjudication/recycling runs');
}

const scratch = mkdtempSync(join(tmpdir(), 'review-recycle-'));
mkdirSync(join(scratch, '.audit-work'), { recursive: true });
const harness = `
import fs from 'node:fs';
import { runReviewRecyclePass, writeReviewFeedback, REVIEW_RECYCLE_TYPE } from ${JSON.stringify(pathToFileURL(resolve('scripts/lib/review-recycling.mjs')).href)};
import { writeOfficeStateRecord, loadOfficeState } from ${JSON.stringify(pathToFileURL(resolve('scripts/lib/verify-office-state.mjs')).href)};
import { writeCooldown } from ${JSON.stringify(pathToFileURL(resolve('scripts/lib/research-claims.mjs')).href)};
import { RESEARCH_GEN } from ${JSON.stringify(pathToFileURL(resolve('scripts/lib/research-claims.mjs')).href)};

const loc = { id:'L1', name:'Testville', state:'OH', offices:[{ id:'o1', name:'Office A', authority_roles:['zoning'], authority_verification_status:'needs_verification' }] };
const key = 'L1:o1';
const now = Date.now();
writeCooldown('gap-L1', { result:'none', tier:4, tiers:[1,2,3,4], at:new Date(now).toISOString(), gen:RESEARCH_GEN });
writeOfficeStateRecord(key, { locality_id:'L1', jurisdiction:'Testville, OH', office_id:'o1', office_name:'Office A', status:'needs_verification', reasons:['zoning:no_quote'], missing_roles:['zoning'], attempts:20, last_at:new Date(now - 1000).toISOString() });
let out = {};
let summary = runReviewRecyclePass({ localities:[loc], now });
let rec = loadOfficeState({ force:true }).offices[key];
out.first = { summary, active:rec.recycle_active, attempts:rec.attempts };
out.boost = fs.readFileSync('.audit-work/research-boost.jsonl','utf8').trim().split('\\n').map(JSON.parse).find((b) => b.bid === rec.recycle_active.boost_id);
// Complete that boost without new proof; the office has been re-judged after the outcome.
const b1 = rec.recycle_active.boost_id;
fs.writeFileSync('.audit-work/research-outcomes.jsonl', JSON.stringify({ at:now + 1000, outcome_id:'o1', locality_id:'L1', boost:true, boost_id:b1, finding_type:'${'review_recycle'}', phase:'crawl', result:'no_evidence', pending_extract:false }) + '\\n');
writeOfficeStateRecord(key, { ...rec, last_at:new Date(now + 2000).toISOString() });
summary = runReviewRecyclePass({ localities:[loc], now:now + 3000 });
rec = loadOfficeState({ force:true }).offices[key];
out.afterFirstFailure = { count:rec.recycle_count, outcome:rec.recycle_outcome, active:rec.recycle_active || null, final:rec.recycle_count >= 2 && rec.recycle_outcome === 'failed' };
// Attach a confirmed adjudication boost; round two reuses it rather than duplicating research.
fs.writeFileSync('.audit-work/adjudication-state.json', JSON.stringify({ offices:{ [key]:{ verdict:'exists_unproven', confirmed:true, boost_id:'b-adj', proof_expectation:'Find the trustee minutes naming the zoning inspector.' } } }));
summary = runReviewRecyclePass({ localities:[loc], now:now + 4000 });
rec = loadOfficeState({ force:true }).offices[key];
out.adjudicationRound = { active:rec.recycle_active, outcome:rec.recycle_outcome };
fs.appendFileSync('.audit-work/research-outcomes.jsonl', JSON.stringify({ at:now + 5000, outcome_id:'o2', locality_id:'L1', boost:true, boost_id:'b-adj', finding_type:'exists_unproven', phase:'crawl', result:'no_evidence', pending_extract:false }) + '\\n');
writeOfficeStateRecord(key, { ...rec, last_at:new Date(now + 6000).toISOString() });
summary = runReviewRecyclePass({ localities:[loc], now:now + 7000 });
rec = loadOfficeState({ force:true }).offices[key];
out.finalFailure = { count:rec.recycle_count, outcome:rec.recycle_outcome, active:rec.recycle_active || null };
// The consumed adjudication boost must never re-attach after the final
// failure — that repeat is the non-converging loop the round cap exists for.
summary = runReviewRecyclePass({ localities:[loc], now:now + 7500 });
rec = loadOfficeState({ force:true }).offices[key];
out.noReattach = { active:rec.recycle_active || null, count:rec.recycle_count, outcome:rec.recycle_outcome };
// User feedback resets even the terminal failure and carries the exact guidance.
writeReviewFeedback({ locality_id:'L1', office_id:'o1', office_name:'Office A', office_key:key, text:'Look at the 2024 trustee minutes for the zoning inspector appointment.' });
summary = runReviewRecyclePass({ localities:[loc], now:now + 8000 });
rec = loadOfficeState({ force:true }).offices[key];
out.userRound = { count:rec.recycle_count, outcome:rec.recycle_outcome, active:rec.recycle_active, summaryFeedback:summary.feedback };
out.userBoost = fs.readFileSync('.audit-work/research-boost.jsonl','utf8').trim().split('\\n').map(JSON.parse).find((b) => b.bid === rec.recycle_active.boost_id);
console.log(JSON.stringify(out));
`;
writeFileSync(join(scratch, 'harness.mjs'), harness);
const raw = execFileSync(process.execPath, ['harness.mjs'], { cwd: scratch, encoding: 'utf8' }).trim().split('\n').pop();
const out = JSON.parse(raw);

assert.equal(out.first.active.round, 1);
assert.equal(out.first.attempts, 0, 'recycling never inherits legacy strikes');
assert.equal(out.boost.type, 'review_recycle');
assert.match(out.boost.finding.missing_proof, /clear responsibility quote/);
assert.equal(out.afterFirstFailure.count, 1);
assert.equal(out.afterFirstFailure.outcome, 'failed');
assert.equal(out.afterFirstFailure.final, false, 'one failed round is adjudication input, not user-visible hopeless work');
assert.equal(out.adjudicationRound.active.boost_id, 'b-adj');
assert.equal(out.adjudicationRound.active.source, 'adjudication');
assert.equal(out.adjudicationRound.active.round, 2);
assert.equal(out.finalFailure.count, 2);
assert.equal(out.finalFailure.outcome, 'failed');
assert.equal(out.finalFailure.active, null);
assert.equal(out.noReattach.active, null, 'a consumed adjudication boost never re-attaches after the final failure');
assert.equal(out.noReattach.count, 2, 'the anti-loop pass leaves the terminal count untouched');
assert.equal(out.userRound.count, 0, 'user feedback resets the terminal cap');
assert.equal(out.userRound.active.source, 'user');
assert.equal(out.userRound.summaryFeedback, 1);
assert.match(out.userBoost.finding.missing_proof, /2024 trustee minutes/);

const proofScratch = mkdtempSync(join(tmpdir(), 'review-recycle-proof-'));
mkdirSync(join(proofScratch, '.audit-work'), { recursive: true });
const proofHarness = harness
  .replace('attempts:20', "attempts:0, verification_gaps:['zoning:ai_judge_no']")
  .replace('console.log(JSON.stringify(out));', `
const autoLoc = { ...loc, id:'L2' };
const auto = { locality_id:'L2', office_id:'o1', office_name:'Office A', status:'needs_verification', attempts:20 };
writeCooldown('gap-L2', { result:'none', tiers:[1,2,3,4], at:new Date(now).toISOString(), gen:RESEARCH_GEN });
const staleStrike = { ...auto, office_name:'Former Office' };
const staleRetry = { ...auto, status:'needs_recheck', attempts:0, recycle_count:1, recycle_outcome:'failed' };
out.stale = runReviewRecyclePass({ localities:[autoLoc], state:{ staleStrike, staleRetry }, now });
const feedbackLoc = { ...loc, id:'L3' };
const feedback = { ...auto, locality_id:'L3', user_feedback_pending:{ text:'Try the charter.' } };
out.priority = runReviewRecyclePass({ localities:[autoLoc, feedbackLoc], state:{ 'L2:o1':auto, 'L3:o1':feedback }, maxNewBoosts:0, now });
out.prioritySource = feedback.recycle_active?.source;
const providerLoc = { ...loc, id:'L4', name:'County Test Township', county_name:'Test County', jurisdiction_type:'township', jurisdiction_profile_id:'p4', offices:[{ ...loc.offices[0], authority_verification_status:'needs_recheck' }] };
const provider = {
  locality_id:'L4', office_id:'o1', office_name:'Office A', status:'needs_recheck', missing_roles:['zoning'],
  recycle_count:2, recycle_outcome:'failed',
  recycle_history:['t2a','t2b'].map((boost_id)=>({ event:'recycle_failed', boost_id })),
};
for (const bid of ['t2a','t2b']) {
  fs.appendFileSync('.audit-work/research-outcomes.jsonl', JSON.stringify({ at:now, outcome_id:bid, locality_id:'L4', tier:2, boost_id:bid, pending_extract:false }) + '\\n');
}
const autoLocalities = Array.from({ length:10 }, (_,i)=>({ ...autoLoc, id:'auto-'+i }));
const providerState = { 'L4:o1':provider };
for (const {id} of autoLocalities) {
  providerState[id+':o1'] = { ...auto, locality_id:id };
  writeCooldown('gap-'+id, { tiers:[1,2,3,4], gen:RESEARCH_GEN });
}
out.providerPass = runReviewRecyclePass({ localities:[providerLoc,...autoLocalities], state:providerState, maxNewBoosts:10, now });
out.provider = loadOfficeState({ force:true }).offices['L4:o1'];
const orphan = { ...auto, locality_id:'L5', recycle_count:0, recycle_active:{ boost_id:'lost', round:1, queued_at:new Date(now-8*3600e3).toISOString() } };
fs.appendFileSync('.audit-work/research-outcomes.jsonl', JSON.stringify({ at:now-7*3600e3, outcome_id:'lost1', boost_id:'lost', locality_id:'L5', pending_extract:true }) + '\\n');
const checkOrphan = (rec = orphan) => runReviewRecyclePass({ localities:[], state:{ 'L5:o1':rec }, maxNewBoosts:0, now }).timeouts;
const queue = '.audit-work/extract-queue';
const extractOut = '.audit-work/extract-out';
out.extractUnknown = checkOrphan();
fs.mkdirSync(queue);
fs.mkdirSync(extractOut);
const queuedExtract = queue + '/loc-L5.json';
const claimedExtract = queuedExtract + '.claim-1';
const outputExtract = extractOut + '/loc-L5.json';
fs.writeFileSync(queuedExtract, '{}');
out.extractQueued = checkOrphan();
fs.renameSync(queuedExtract, claimedExtract);
out.extractClaimed = checkOrphan();
fs.renameSync(claimedExtract, outputExtract);
out.extractOutput = checkOrphan();
fs.renameSync(outputExtract, '.audit-work/removed-extract.json');
const recent = { ...orphan, recycle_active:{ ...orphan.recycle_active, boost_id:'recent' } };
fs.appendFileSync('.audit-work/research-outcomes.jsonl', JSON.stringify({ at:now-3600e3, outcome_id:'recent1', boost_id:'recent', locality_id:'L5', pending_extract:true }) + '\\n');
out.extractRecent = checkOrphan(recent);
out.extractRecentRound = checkOrphan({ ...orphan, recycle_active:{ ...orphan.recycle_active, queued_at:new Date(now-3600e3).toISOString() } });
out.extractMissing = checkOrphan();
out.orphan = loadOfficeState({ force:true }).offices['L5:o1'];
const absent = { ...auto, locality_id:'L4', recycle_active:{ boost_id:'t2a', round:1, queued_at:new Date(now).toISOString() } };
out.absent = runReviewRecyclePass({ localities:[], state:{ 'L4:o1':absent }, now, maxNewBoosts:0 });
out.incomplete = runReviewRecyclePass({ localities:[{ id:'L4' }], state:{ 'L4:o1':absent }, now, maxNewBoosts:0 });
out.absentActive = absent.recycle_active?.boost_id;
// Catch-up round: an office whose two rounds ran before adjudication ever
// answered (generic boosts, not the adjudication one) never received the
// precise guided round the design intends — it attaches exactly once, as the
// round after the count it already carries.
const adjFile = JSON.parse(fs.readFileSync('.audit-work/adjudication-state.json','utf8'));
adjFile.offices['L6:o1'] = { verdict:'exists_unproven', confirmed:true, boost_id:'b-catchup', proof_expectation:'Find the ordinance naming the zoning inspector.' };
fs.writeFileSync('.audit-work/adjudication-state.json', JSON.stringify(adjFile));
const catchup = { locality_id:'L6', office_id:'o1', office_name:'Office A', status:'needs_recheck', missing_roles:['zoning'], recycle_count:2, recycle_outcome:'failed', recycle_history:[{ event:'recycle_failed', boost_id:'gen1', round:1 },{ event:'recycle_failed', boost_id:'gen2', round:2 }] };
runReviewRecyclePass({ localities:[], state:{ 'L6:o1':catchup }, now:now + 9000, maxNewBoosts:0 });
out.catchup = { active:catchup.recycle_active || null, outcome:catchup.recycle_outcome };
// Cold-start round: a count-0 recheck office (demoted long ago, never entered
// recycling — the catch-22 population) receives its adjudication-gated
// precise boost as round one instead of waiting for a generic round that
// would never come.
adjFile.offices['L7:o1'] = { verdict:'exists_unproven', confirmed:true, boost_id:'b-cold', proof_expectation:'Find the resolution appointing the zoning inspector.' };
fs.writeFileSync('.audit-work/adjudication-state.json', JSON.stringify(adjFile));
const coldstart = { locality_id:'L7', office_id:'o1', office_name:'Office A', status:'needs_recheck', missing_roles:['zoning'], recycle_count:0, last_at:new Date(now - 9*86400e3).toISOString() };
runReviewRecyclePass({ localities:[], state:{ 'L7:o1':coldstart }, now:now + 9500, maxNewBoosts:0 });
out.coldstart = { active:coldstart.recycle_active || null, outcome:coldstart.recycle_outcome };
// Negative control: the same office without a confirmed adjudication verdict
// must never cold-start — precise guidance is the whole point of the round.
const coldNoAdj = { locality_id:'L8', office_id:'o1', office_name:'Office A', status:'needs_recheck', missing_roles:['zoning'], recycle_count:0, last_at:new Date(now - 9*86400e3).toISOString() };
runReviewRecyclePass({ localities:[], state:{ 'L8:o1':coldNoAdj }, now:now + 9600, maxNewBoosts:0 });
out.coldNoAdj = { active:coldNoAdj.recycle_active || null };
console.log(JSON.stringify(out));
`);
writeFileSync(join(proofScratch, 'harness.mjs'), proofHarness);
const proofRaw = execFileSync(process.execPath, ['harness.mjs'], { cwd: proofScratch, encoding: 'utf8' }).trim().split('\n').pop();
const proof = JSON.parse(proofRaw);
assert.equal(proof.first.summary.queued, 1);
assert.equal(proof.first.active.round, 1);
assert.match(proof.boost.finding.missing_proof, /zoning: the cited passage did not prove responsibility; find a different official passage/);
assert.equal(proof.afterFirstFailure.active, null);
assert.equal(proof.adjudicationRound.active.boost_id, 'b-adj');
assert.deepEqual(proof.finalFailure, { count: 2, outcome: 'failed', active: null });
assert.equal(proof.stale.queued, 0, 'stale strike and retry records cannot queue work');
assert.equal(proof.priority.queued, 1, 'feedback queues even behind due automatic work at a zero budget');
assert.equal(proof.prioritySource, 'user');
assert.equal(proof.providerPass.queued, 5, 'automatic reviews leave the reserved provider budget available');
assert.equal(proof.provider.provider_recheck_gen, RESEARCH_GEN);
assert.equal(proof.provider.recycle_count, 2);
assert.equal(proof.provider.recycle_outcome, 'failed');
assert.equal(proof.provider.status, 'needs_recheck');
assert.equal(proof.provider.recycle_active, undefined);
const proofBoosts = readFileSync(join(proofScratch, '.audit-work', 'research-boost.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
assert.deepEqual(proofBoosts.filter((b) => b.locality_id === 'L1' && b.type === 'review_recycle').map((b) => b.finding.source), ['automatic', 'user'], 'adjudication round adds no generic boost');
const providerBoost = proofBoosts.find((b) => b.bid === proof.provider.provider_recheck_bid);
assert.equal(providerBoost.type, 'recheck_provider');
assert.match(providerBoost.finding.missing_proof, /explicitly naming County Test Township, OH\. County location alone is not coverage/);
for (const key of ['extractUnknown', 'extractQueued', 'extractClaimed', 'extractOutput', 'extractRecent', 'extractRecentRound']) {
  assert.equal(proof[key], 0, `${key} must not time out`);
}
assert.equal(proof.extractMissing, 1);
assert.equal(proof.orphan.recycle_outcome, 'timeout');
assert.equal(proof.orphan.recycle_active, undefined);
assert.equal(proof.orphan.recycle_count, 0);
assert.equal(proof.orphan.recycle_history.at(-1).reason, 'missing_extract');
assert.equal(proof.absent.pending, 1);
assert.equal(proof.absent.passed, 0);
assert.equal(proof.incomplete.pending, 1);
assert.equal(proof.incomplete.passed, 0);
assert.equal(proof.absentActive, 't2a');
assert.equal(proof.catchup.active?.boost_id, 'b-catchup', 'final-failed office whose rounds predate adjudication receives the precise guided round');
assert.equal(proof.catchup.active?.round, 3, 'the catch-up round extends the cap by exactly one');
assert.equal(proof.catchup.active?.source, 'adjudication');
assert.equal(proof.catchup.outcome, 'in_progress');
assert.equal(proof.coldstart.active?.boost_id, 'b-cold', 'count-0 cold recheck cold-starts round one from its adjudication boost');
assert.equal(proof.coldstart.active?.round, 1, 'the cold-start round is round one');
assert.equal(proof.coldstart.active?.source, 'adjudication');
assert.equal(proof.coldstart.outcome, 'in_progress');
assert.equal(proof.coldNoAdj.active, null, 'count-0 office without confirmed adjudication never cold-starts');

console.log('PASS review-recycling');
