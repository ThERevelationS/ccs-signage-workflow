// test-review-recycling — controlled scratch-cwd proof that strike-limited
// offices enter guided research, user feedback resets the cap, adjudication
// boosts are reused as round 2, and only two failed rounds become final.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { failureSummary, isFinalReviewFailure, proofExpectationForOffices } from './lib/review-recycling.mjs';
import { buildReviewQueue } from './lib/review-queue.mjs';

assert.match(failureSummary({ reasons: ['zoning:no_quote'], missing_roles: ['zoning'] }), /clear responsibility quote/);
assert.match(proofExpectationForOffices([{ office_name: 'Office A', reasons: ['no_quote'], missing_roles: ['zoning'] }], 'Testville', 'look at trustee minutes'), /trustee minutes/);
assert.equal(isFinalReviewFailure({ recycle_count: 2, recycle_outcome: 'failed' }), true);
assert.equal(isFinalReviewFailure({ recycle_count: 1, recycle_outcome: 'failed' }), false);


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
assert.equal(out.userRound.count, 0, 'user feedback resets the terminal cap');
assert.equal(out.userRound.active.source, 'user');
assert.equal(out.userRound.summaryFeedback, 1);
assert.match(out.userBoost.finding.missing_proof, /2024 trustee minutes/);

console.log('PASS review-recycling');
