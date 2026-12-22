#!/usr/bin/env node
// research-boost merge/merge-fairness tests — runs the module in a scratch
// PERMIT_AUDIT_DIR so the live fleet's boost/done logs are never touched.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log(`  ok  ${label}`); } else { fail++; console.log(`  FAIL ${label}`); } };

const scratch = mkdtempSync(join(tmpdir(), 'boostmerge-'));
const audit = join(scratch, '.audit-work');
mkdirSync(audit, { recursive: true });
const boostUrl = pathToFileURL(resolve('scripts/lib/research-boost.mjs')).href;
const harness = `
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
const boost = await import(${JSON.stringify(boostUrl)});
const out = {};
const loc = (id, name = 'Alpha') => ({ id, name, state: 'OH', offices: [{ id: 'o1' }] });
const locMap = new Map([['L1', loc('L1')], ['L2', loc('L2', 'Beta')]]);
const rows = [
  { bid: 'b-demote', cls: 'demote', locality_id: 'L1', jurisdiction: 'Alpha', state: 'OH', finding: { type: 'demote', roles: ['zoning'], missing_proof: 'lead proof', office_failures: [{ office: 'Desk A' }] } },
  { bid: 'b-recheck', cls: 'recheck', locality_id: 'L1', jurisdiction: 'Alpha', state: 'OH', finding: { type: 'needs_recheck', roles: ['building', 'zoning'] } },
  { bid: 'b-auto-review', cls: 'review_recycle', locality_id: 'L1', jurisdiction: 'Alpha', state: 'OH', finding: { type: 'review_recycle', roles: ['sign'], missing_proof: 'automatic round', office_failures: [{ office: 'Desk B' }] } },
  { bid: 'b-user-review', cls: 'review_recycle', locality_id: 'L1', jurisdiction: 'Alpha', state: 'OH', finding: { type: 'review_recycle', source: 'user', roles: ['electric'], missing_proof: 'user guidance' } },
  { bid: 'b-hygiene', cls: 'contact', locality_id: 'L1', jurisdiction: 'Alpha', state: 'OH', finding: { type: 'contact_mismatch', roles: ['contact'] } },
  { bid: 'b-other', cls: 'recheck', locality_id: 'L2', jurisdiction: 'Beta', state: 'OH', finding: { type: 'needs_recheck', roles: ['right_of_way'] } },
];
const targets = boost.boostTargets(rows, locMap, () => 2);
const merged = targets.find((t) => t.boost === 'b-demote');
const provider = { bid: 'b-provider', locality_id: 'L1', type: 'recheck_provider', finding: { type: 'recheck_provider', roles: ['planning'], missing_proof: 'explicit provider quote' } };
const withProvider = boost.boostTargets([...rows, provider], locMap, () => 2);
const providerTarget = withProvider.find((t) => t.boost === provider.bid);
out.providerSeparate = providerTarget?.boostCls === 'provider_resolution' && providerTarget.tier === 3 && providerTarget.boost_ids.join(',') === provider.bid
  && withProvider.find((t) => t.boost === 'b-demote')?.tier === 2 && withProvider.filter((t) => t.boost_ids.includes(provider.bid)).length === 1;
out.providerLoopCap = boost.boostLoopCap(provider.type);
out.mergedIds = merged?.boost_ids || [];
out.mergedRoles = merged?.missing_roles || [];
out.mergedLeadFinding = merged?.finding?.type || null;
out.mergedProofs = merged?.finding?.missing_proof?.split(String.fromCharCode(10));
out.mergedFailures = merged?.finding?.office_failures?.map((f) => f.office);
const user = targets.find((t) => t.boost === 'b-user-review');
out.userSeparate = !!user && user.boost_ids.length === 1 && user.missing_roles.join(',') === 'electric' && user.finding?.missing_proof === 'user guidance';
out.userNotAbsorbed = !merged?.boost_ids?.includes('b-user-review') && !merged?.missing_roles?.includes('electric');
out.hygieneExcluded = targets.every((t) => !t.boost_ids.includes('b-hygiene')) && rows.filter((r) => boost.isHygieneBoost(r)).length === 1;
out.autoMerged = merged?.boost_ids?.includes('b-auto-review') === true;

// Incremental done-set refresh: first parse, then append one more line and
// confirm the cached reader sees only the new state without a module reload.
writeFileSync(boost.DONE_FILE, JSON.stringify({ bid: 'done-1', at: new Date().toISOString() }) + String.fromCharCode(10));
out.doneFirst = boost.boostDoneSet().has('done-1') && !boost.boostDoneSet().has('done-2');
appendFileSync(boost.DONE_FILE, JSON.stringify({ bid: 'done-2', at: new Date().toISOString() }) + String.fromCharCode(10));
out.doneIncremental = boost.boostDoneSet().has('done-1') && boost.boostDoneSet().has('done-2');

// Hygiene diversion: crawlable work remains, hygiene rows land in the review
// log and are marked done rather than becoming crawl targets.
writeFileSync(boost.BOOST_FILE, rows.map((r) => JSON.stringify(r)).join(String.fromCharCode(10)) + String.fromCharCode(10));
const divert = boost.divertHygieneBoosts(rows, 10);
out.divertCrawlable = divert.crawlable.map((r) => r.bid);
out.reviewRows = existsSync(boost.HYGIENE_REVIEW_FILE) ? readFileSync(boost.HYGIENE_REVIEW_FILE, 'utf8').trim().split(String.fromCharCode(10)).map(JSON.parse) : [];
out.reviewedHygiene = out.reviewRows.length === 1 && out.reviewRows[0].bid === 'b-hygiene' && out.reviewRows[0].locality_id === 'L1' && out.reviewRows[0].finding?.type === 'contact_mismatch';
out.hygieneDone = boost.boostDoneSet().has('b-hygiene');
out.pendingAfterDiversion = boost.pendingBoosts().map((r) => r.bid);
const capRows = ['cap-1', 'cap-2', 'cap-3'].map((bid) => ({ bid, cls: 'contact', locality_id: 'L9', jurisdiction: 'Gamma', state: 'OH', finding: { type: 'duplicate_office' } }));
const capped = boost.divertHygieneBoosts(capRows, 2);
out.capDiverted = capped.diverted.length;
out.capDeferred = capped.deferred.length;

// Loop-cap exemption: adjudication exists_unproven boosts carry verdict-guided
// rounds bounded by adjudication hash-gating and the per-office lifetime cap —
// the generic per-locality cap must never suppress them, however many sibling
// offices already consumed boosts. Judge-lane types keep their caps.
const claims = await import(${JSON.stringify(pathToFileURL(resolve('scripts/lib/research-claims.mjs')).href)});
const GEN = claims.RESEARCH_GEN;
writeFileSync(boost.BOOST_FILE, ['eu-1', 'eu-2', 'eu-3'].map((bid, i) => JSON.stringify({ bid, locality_id: 'L7', gen: GEN, finding: { type: 'exists_unproven', offices: ['office-' + i], roles: ['zoning'] } })).join(String.fromCharCode(10)) + String.fromCharCode(10));
out.euCap = boost.boostLoopCap('exists_unproven') === Number.MAX_SAFE_INTEGER;
out.judgeCapKept = boost.boostLoopCap('judge_unclear') === 3;
out.needsRecheckCapKept = boost.boostLoopCap('needs_recheck') === 3;
const euResult = boost.addBoostsOnce([{ locality_id: 'L7', type: 'exists_unproven', finding: { type: 'exists_unproven', offices: ['office-9'], roles: ['building'], missing_proof: 'Find exactly the building permit issuer.' } }]);
out.euEmitted = Boolean(euResult[0]?.bid) && !euResult[0]?.loop_capped;
writeFileSync(boost.BOOST_FILE, readFileSync(boost.BOOST_FILE, 'utf8') + ['j-1', 'j-2', 'j-3'].map((bid) => JSON.stringify({ bid, locality_id: 'L8', gen: GEN, finding: { type: 'judge_unclear', roles: ['zoning'] } })).join(String.fromCharCode(10)) + String.fromCharCode(10));
const judgeCapped = boost.addBoostsOnce([{ locality_id: 'L8', type: 'judge_unclear', finding: { type: 'judge_unclear', roles: ['building'] } }]);
out.judgeStillCapped = judgeCapped[0]?.loop_capped === true && !judgeCapped[0]?.bid;

// Fair interleave: demote/user_review stay strictly ahead, then two ordinary
// boosts alternate with one normal target.
const strictDemote = { boost: 'sd', boostCls: 'demote', locality_id: 'sd' };
const strictUser = { boost: 'su', boostCls: 'user_review', locality_id: 'su' };
const regular = ['r1', 'r2', 'r3', 'r4', 'r5'].map((id) => ({ boost: id, boostCls: 'recheck', locality_id: id }));
const normal = ['n1', 'n2', 'n3'].map((id) => ({ locality_id: id }));
out.interleave = boost.spliceBoosts([strictDemote, strictUser, ...regular], normal).map((t) => t.locality_id);
console.log('BOOSTMERGE:' + JSON.stringify(out));
`;
writeFileSync(join(scratch, 'harness.mjs'), harness);
let res = {};
try {
  const line = execFileSync(process.execPath, ['harness.mjs'], {
    cwd: scratch,
    env: { ...process.env, PERMIT_AUDIT_DIR: audit },
    encoding: 'utf8',
    timeout: 30000,
  }).trim().split('\n').find((l) => l.startsWith('BOOSTMERGE:'));
  res = line ? JSON.parse(line.slice('BOOSTMERGE:'.length)) : {};
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

ok(JSON.stringify(res.mergedIds) === JSON.stringify(['b-demote', 'b-recheck', 'b-auto-review']), `one locality crawl carries all automatic boost ids (got ${JSON.stringify(res.mergedIds)})`);
ok(JSON.stringify([...(res.mergedRoles || [])].sort()) === JSON.stringify(['building', 'sign', 'zoning']), `merged target unions roles across boosts (got ${JSON.stringify(res.mergedRoles)})`);
ok(res.mergedLeadFinding === 'demote', 'highest-priority boost remains the proof/finding lead');
ok(JSON.stringify(res.mergedProofs) === JSON.stringify(['lead proof', 'automatic round']), 'merged guidance keeps the lead and automatic proofs, not separate user feedback');
ok(JSON.stringify(res.mergedFailures) === JSON.stringify(['Desk A', 'Desk B']), 'merged guidance keeps all office failure objects');
ok(res.userSeparate && res.userNotAbsorbed, 'user feedback boost remains its own target and is never absorbed');
ok(res.providerSeparate && res.providerLoopCap === 1, 'provider rechecks use an isolated T3 target and a one-pass loop cap');
ok(res.autoMerged, 'automatic review_recycle rounds may merge with the locality batch');
ok(res.hygieneExcluded, 'hygiene boosts are excluded from crawl targets');
ok(res.doneFirst && res.doneIncremental, 'incremental done-set cache sees bids appended after the first read');
ok(res.reviewedHygiene && res.hygieneDone, 'hygiene boost is written to hygiene-review.jsonl and marked done');
ok(JSON.stringify(res.divertCrawlable) === JSON.stringify(['b-demote', 'b-recheck', 'b-auto-review', 'b-user-review', 'b-other']), 'diversion returns only crawlable boosts');
ok((res.pendingAfterDiversion || []).includes('b-demote') && !(res.pendingAfterDiversion || []).includes('b-hygiene'), 'pendingBoosts uses the done cache after diversion');
ok(res.capDiverted === 2 && res.capDeferred === 1, 'hygiene diversion honors the per-pass batch bound');
ok(res.euCap, 'exists_unproven is exempt from the generic loop cap — adjudication hash-gating is its bound');
ok(res.euEmitted, 'a fourth distinct exists_unproven boost still emits in a saturated locality');
ok(res.judgeCapKept && res.needsRecheckCapKept, 'judge-lane types keep the verification loop cap');
ok(res.judgeStillCapped, 'judge boost is still suppressed after three repetitions');
ok(JSON.stringify(res.interleave) === JSON.stringify(['sd', 'su', 'r1', 'r2', 'n1', 'r3', 'r4', 'n2', 'r5', 'n3']), `strict boosts first, then 2 boosts : 1 normal interleave (got ${JSON.stringify(res.interleave)})`);

console.log(`\n${fail ? 'FAIL' : 'PASS'} research-boost-merge — ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
