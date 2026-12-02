// The audit boost lane — localities the ai-auditor routed to researchers.
// They go to the FRONT of target selection, ahead of every tier/gap target;
// the 2h tier cooldown does not apply, claim locks and host pacing still do.
// A boost clears once a researcher has worked it — one boost per finding.
import { readFileSync, writeFileSync, openSync, existsSync } from 'node:fs';
import { RESEARCH_GEN } from './research-claims.mjs';

export const BOOST_FILE = '.audit-work/research-boost.jsonl';
export const DONE_FILE = '.audit-work/research-boost-done.jsonl';

const readJsonl = (f) => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const append = (f, o) => { try { writeFileSync(openSync(f, 'a'), JSON.stringify(o) + '\n', { flag: 'a' }); } catch {} };

// Lane classes in priority order — the audit tab's ordering contract:
// verification-producing fixes first (demote/reproof/missing-proof/provider),
// jurisdiction corrections next, contact/duplicate hygiene last. The boost
// lane as a whole still runs ahead of normal tier/gap work.
export const BOOST_CLASS = { demote: 0, user_review: 0.5, recheck: 1, exists_unproven: 2, review_recycle: 2.5, provider_resolution: 3, judge_unclear: 4, jurisdiction: 5, contact: 6 };
export function boostClassFor(type) {
  if (type === 'demote') return 'demote';
  if (type === 'needs_recheck' || type === 'recheck') return 'recheck';
  if (type === 'exists_unproven') return 'exists_unproven';
  if (type === 'provider_resolution') return 'provider_resolution';
  if (type === 'judge_unclear') return 'judge_unclear';
  if (type === 'review_recycle') return 'review_recycle';
  if (type === 'wrong_jurisdiction' || type === 'wrong_county_or_type') return 'jurisdiction';
  return 'contact'; // contact_mismatch, duplicate_office, anything else routed
}

// Boost rows written before the rebalance carry the old coarse `cls` bucket
// (exists_unproven/provider_resolution were filed as contact, judge_unclear as
// recheck). Always derive the effective class from the finding type so the
// existing 9k-row backlog is reordered without a migration.
export function effectiveBoostClass(b) {
  const type = b?.finding?.type || b?.type;
  if (type === 'review_recycle' && (b?.finding?.source === 'user' || b?.finding?.user_feedback)) return 'user_review';
  return type ? boostClassFor(type) : (b?.cls || 'contact');
}

export function addBoost(rec) {
  const bid = `b${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  append(BOOST_FILE, { bid, cls: boostClassFor(rec.finding?.type || rec.type || 'contact'), at: new Date().toISOString(), gen: RESEARCH_GEN, ...rec });
  return bid;
}

// ── Loop memory ──────────────────────────────────────────────────────────
// A boost clears when worked, so nothing stopped the same locality+type from
// re-boosting the very next verifier pass — forever. Measured in production:
// one locality re-researched 138 times for needs_recheck with zero status
// change, and 1,309 locality+type keys looped 3+ times — the fleet spent
// ~100% of research budget re-crawling evidence that cannot exist (wrong
// provider, genuinely absent) while unworked targets starved. Repetition is
// counted PER RESEARCH GENERATION: a pipeline upgrade reopens capped loops
// because what was unfindable under old extraction may now be found.
// Verification-producing classes get a few rounds (evidence genuinely varies
// across tiers); hygiene classes get one — a duplicate/contact/jurisdiction
// finding is a data action, not something a deeper crawl can fix.
export const BOOST_LOOP_CAP = { verification: 3, hygiene: 1 };
const HYGIENE_TYPES = new Set(['contact_mismatch', 'duplicate_office', 'wrong_jurisdiction', 'wrong_county_or_type']);
export function boostLoopCap(type) {
  // Review recycling has its own per-office round cap; the generic
  // locality-level cap must not reject user feedback because sibling offices
  // in that jurisdiction already consumed boosts.
  if (type === 'review_recycle') return Number.MAX_SAFE_INTEGER;
  return HYGIENE_TYPES.has(type) ? BOOST_LOOP_CAP.hygiene : BOOST_LOOP_CAP.verification;
}
export function boostRepetitionCount(localityId, type, gen = RESEARCH_GEN) {
  let n = 0;
  for (const b of readJsonl(BOOST_FILE)) {
    if ((b.finding?.type || b.type) !== type) continue;
    if (String(b.locality_id) !== String(localityId)) continue;
    if ((b.gen || 1) !== gen) continue;
    n++;
  }
  return n;
}

// Judge verdicts are re-evaluated every verifier pass. The boost they create
// must not multiply while it is still waiting for a researcher — same
// locality + finding type + role/office target is one pending boost.
const boostFingerprint = (b) => JSON.stringify({
  locality_id: b.locality_id || null,
  type: b.finding?.type || b.type || null,
  roles: [...(b.finding?.roles || [])].sort(),
  offices: [...(b.finding?.offices || [])].sort(),
  cand_hash: b.finding?.cand_hash || null,
  // Review-recycle guidance is part of the work itself: user feedback must
  // not dedupe into an older automatic round with different instructions.
  proof: (b.finding?.type || b.type) === 'review_recycle' ? String(b.finding?.missing_proof || '') : null,
});
export function addBoostOnce(rec) {
  const fp = boostFingerprint(rec);
  for (const b of pendingBoosts()) {
    if (boostFingerprint(b) === fp) return { bid: b.bid, already: true };
  }
  // Loop memory: the same locality+type may only re-boost a bounded number of
  // times per research generation. Beyond the cap the loop has proven it does
  // not converge — the office stays visible in its honest state (needs_recheck
  // / ledger tallies) for the adjudication path instead of burning the fleet.
  const type = rec.finding?.type || rec.type || 'contact';
  const reps = boostRepetitionCount(rec.locality_id, type);
  if (reps >= boostLoopCap(type)) return { bid: null, already: false, loop_capped: true, repetitions: reps };
  return { bid: addBoost(rec), already: false };
}

export function pendingBoosts(doneFile = DONE_FILE) {
  const done = new Set(readJsonl(doneFile).map((r) => r.bid));
  return readJsonl(BOOST_FILE).filter((b) => b.bid && !done.has(b.bid));
}

export function markBoostDone(bid) {
  append(DONE_FILE, { bid, at: new Date().toISOString() });
}

// Ordered target objects for the researcher's claim loop. Boosted targets
// carry their finding so the crawl can aim at it; tier starts at whatever
// the locality hasn't tried (the boost only skips the COOLDOWN, not tiers).
export function boostTargets(boosts, locById, nextTierFor) {
  const byLoc = new Map();
  for (const b of boosts) {
    const loc = locById.get(b.locality_id);
    if (!loc || loc.duplicate_of) continue;
    const prev = byLoc.get(b.locality_id);
    if (!prev || BOOST_CLASS[effectiveBoostClass(b)] < BOOST_CLASS[effectiveBoostClass(prev)]) byLoc.set(b.locality_id, { b, loc });
  }
  return [...byLoc.values()].sort((a, z) => BOOST_CLASS[effectiveBoostClass(a.b)] - BOOST_CLASS[effectiveBoostClass(z.b)]).map(({ b, loc }) => ({
    boost: b.bid, boostCls: effectiveBoostClass(b), storedBoostCls: b.cls, locality_id: loc.id, loc,
    offices: (loc.offices || []).filter((o) => o.authority_verification_status !== 'staff_verified').map((o) => o.id || o.name),
    // Counties inside the boost lane cascade-verify just like normal-lane
    // counties — surface them ahead of municipal boosts (class order kept
    // within each half). gap_offices feeds the event line instead of
    // rendering 'undefined office(s)'.
    county_provider: /county/i.test(String(loc?.name || '')),
    gap_offices: (loc.offices || []).filter((o) => o.authority_verification_status !== 'staff_verified').length,
    reasons: [b.finding?.type || 'audit_finding'], missing_roles: b.finding?.roles || [],
    finding: b.finding || null,
    // Boosts re-research even tier-exhausted localities — that is their entire
    // purpose (a targeted proof expectation justifies another look). T2 is the
    // deep crawl; T1 would be a shallow repeat and null means never worked.
    tier: typeof nextTierFor === 'function' ? nextTierFor(loc.id) || 2 : 2,
  }));
}

// The audit lane leads every target list — boosts splice AHEAD of tier/gap
// targets. Kept as a function so the ordering contract is testable.
export function spliceBoosts(boosts, open) {
  return boosts && boosts.length ? [...boosts, ...open] : open;
}
