// The audit boost lane — localities the ai-auditor routed to researchers.
// They lead target selection, interleaved two-to-one with ordinary tier/gap
// targets after strict user/demote work; the 2h tier cooldown does not apply,
// claim locks and host pacing still do. A boost clears once a researcher has
// worked it — merged same-locality boosts clear together.
import { readFileSync, appendFileSync, openSync, closeSync, readSync, statSync } from 'node:fs';
import { RESEARCH_GEN } from './research-claims.mjs';

export const AUDIT_DIR = process.env.PERMIT_AUDIT_DIR || '.audit-work';
export const BOOST_FILE = `${AUDIT_DIR}/research-boost.jsonl`;
export const DONE_FILE = `${AUDIT_DIR}/research-boost-done.jsonl`;
export const HYGIENE_REVIEW_FILE = `${AUDIT_DIR}/hygiene-review.jsonl`;

const readJsonl = (f) => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const append = (f, o) => { try { appendFileSync(f, JSON.stringify(o) + '\n'); return true; } catch { return false; } };

// Lane classes in priority order: verification-producing fixes first
// (demote/reproof/missing-proof/provider). Jurisdiction/contact remain
// classified here, but gapPass diverts those hygiene rows to human review
// instead of spending a crawl on them.
export const BOOST_CLASS = { demote: 0, user_review: 0.5, recheck: 1, exists_unproven: 2, review_recycle: 2.5, provider_resolution: 3, zoning_authority_proof: 3, judge_unclear: 4, jurisdiction: 5, contact: 6 };
export function boostClassFor(type) {
  if (type === 'demote') return 'demote';
  if (type === 'needs_recheck' || type === 'recheck') return 'recheck';
  if (type === 'exists_unproven') return 'exists_unproven';
  if (type === 'provider_resolution' || type === 'recheck_provider') return 'provider_resolution';
  if (type === 'judge_unclear') return 'judge_unclear';
  if (type === 'review_recycle') return 'review_recycle';
  if (type === 'zoning_authority_proof') return 'zoning_authority_proof';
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
  return append(BOOST_FILE, { bid, cls: boostClassFor(rec.finding?.type || rec.type || 'contact'), at: new Date().toISOString(), gen: RESEARCH_GEN, ...rec }) ? bid : null;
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
  // Adjudication exists_unproven boosts are emitted exactly once per confirmed
  // verdict, and verdicts are hash-gated plus lifetime-capped per office — the
  // precise guided round they carry is the designed completion of the
  // recycling pipeline, not blind re-crawling. The generic cap counted them
  // per locality, so a jurisdiction with several distinct unproven offices
  // exhausted its budget on whichever offices adjudicated first and the rest
  // never received the research the verdict prescribed (measured: 75% of a
  // live wave suppressed). The disease the cap exists for — verdict-driven
  // re-boosting every pass — lives in the judge lanes, which keep their caps.
  if (type === 'exists_unproven') return Number.MAX_SAFE_INTEGER;
  if (type === 'recheck_provider') return 1;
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
  return addBoostsOnce([rec])[0];
}

export function addBoostsOnce(records) {
  if (!records.length) return [];
  const done = boostDoneSet();
  const pendingByFingerprint = new Map();
  const repetitions = new Map();
  const repetitionKey = (id, type) => JSON.stringify([String(id), type]);
  const count = (rec, type) => {
    const key = repetitionKey(rec.locality_id, type);
    repetitions.set(key, (repetitions.get(key) || 0) + 1);
  };
  // A verifier pass can propose hundreds of boosts. Read the history once
  // and update both indexes as this batch appends new records.
  for (const row of readJsonl(BOOST_FILE)) {
    if ((row.gen || 1) === RESEARCH_GEN) count(row, row.finding?.type || row.type);
    if (!row.bid || done.has(row.bid)) continue;
    const fp = boostFingerprint(row);
    if (!pendingByFingerprint.has(fp)) pendingByFingerprint.set(fp, row.bid);
  }
  return records.map((rec) => {
    const fp = boostFingerprint(rec);
    if (pendingByFingerprint.has(fp)) return { bid: pendingByFingerprint.get(fp), already: true };
    const type = rec.finding?.type || rec.type || 'contact';
    const reps = repetitions.get(repetitionKey(rec.locality_id, type)) || 0;
    if (reps >= boostLoopCap(type)) return { bid: null, already: false, loop_capped: true, repetitions: reps };
    const bid = addBoost(rec);
    if (bid) {
      pendingByFingerprint.set(fp, bid);
      if ((Object.hasOwn(rec, 'gen') ? rec.gen || 1 : RESEARCH_GEN) === RESEARCH_GEN) count(rec, rec.finding?.type || rec.type);
    }
    return { bid, already: false };
  });
}

// Incremental done-set reader. The production done log is multi-megabyte and
// append-only; workers consult it under every claim, so cache the parsed bids
// and read only the bytes appended since the previous stat. A shrink means a
// rotation/truncation — fall back to a full reread. Incomplete trailing lines
// stay in `buf` until their newline arrives.
const doneCache = new Map();
export function boostDoneSet(doneFile = DONE_FILE) {
  let size = 0;
  try { size = statSync(doneFile).size; } catch {
    const empty = { size: 0, set: new Set(), buf: '' };
    doneCache.set(doneFile, empty);
    return empty.set;
  }
  let cache = doneCache.get(doneFile);
  if (!cache || size < cache.size) cache = { size: 0, set: new Set(), buf: '' };
  if (size > cache.size) {
    const want = size - cache.size;
    let got = 0, chunk = '';
    let fd = null;
    try {
      fd = openSync(doneFile, 'r');
      const buf = Buffer.alloc(want);
      got = readSync(fd, buf, 0, want, cache.size);
      chunk = buf.toString('utf8', 0, got);
    } catch {} finally { if (fd != null) try { closeSync(fd); } catch {} }
    const lines = (cache.buf + chunk).split('\n');
    cache.buf = lines.pop() || '';
    for (const line of lines) {
      if (!line) continue;
      try { const row = JSON.parse(line); if (row?.bid) cache.set.add(row.bid); } catch {}
    }
    cache.size += got;
  }
  doneCache.set(doneFile, cache);
  return cache.set;
}

export function pendingBoosts(doneFile = DONE_FILE) {
  const done = boostDoneSet(doneFile);
  return readJsonl(BOOST_FILE).filter((b) => b.bid && !done.has(b.bid));
}

export function markBoostDone(bid) {
  append(DONE_FILE, { bid, at: new Date().toISOString() });
}

// Hygiene findings are data-review work, not crawl work. Anything effective-
// classed as jurisdiction/contact (the explicit hygiene types plus the
// boostClassFor fallback) is diverted for human review instead of consuming a
// research crawl.
export function isHygieneBoost(b) {
  const cls = effectiveBoostClass(b);
  return cls === 'jurisdiction' || cls === 'contact';
}

// Move up to `limit` hygiene boosts into the human-review log and mark them
// done. Returns the crawlable remainder separately from deferred hygiene rows
// (still pending because the batch bound was reached).
export function divertHygieneBoosts(boosts, limit = 200, reviewFile = HYGIENE_REVIEW_FILE) {
  const crawlable = [], diverted = [], deferred = [];
  for (const b of boosts || []) {
    if (!isHygieneBoost(b)) { crawlable.push(b); continue; }
    if (diverted.length >= limit) { deferred.push(b); continue; }
    diverted.push(b);
  }
  for (const b of diverted) {
    const reviewed = append(reviewFile, {
      bid: b.bid, locality_id: b.locality_id || null,
      jurisdiction: b.jurisdiction || null, state: b.state || null,
      finding: b.finding || null, at: new Date().toISOString(),
    });
    if (reviewed) markBoostDone(b.bid);
  }
  return { crawlable, diverted, deferred };
}

// Ordered target objects for the researcher's claim loop. Boosted targets
// carry their finding so the crawl can aim at it; tier starts at whatever
// the locality hasn't tried (the boost only skips the COOLDOWN, not tiers).
// All crawlable boosts for one locality merge into ONE crawl: the highest-
// priority finding leads proof targeting, while boost_ids/missing_roles carry
// the whole batch so every merged bid clears after that single crawl. User
// review feedback and provider rechecks use separate targets.
export function boostTargets(boosts, locById, nextTierFor) {
  const byLoc = new Map();
  const isolated = [];
  for (const b of boosts || []) {
    const loc = locById.get(b.locality_id);
    if (!loc || loc.duplicate_of || isHygieneBoost(b)) continue;
    if (effectiveBoostClass(b) === 'user_review' || (b.finding?.type || b.type) === 'recheck_provider') {
      isolated.push({ lead: b, group: [b], loc });
      continue;
    }
    if (!byLoc.has(b.locality_id)) byLoc.set(b.locality_id, { items: [], loc });
    byLoc.get(b.locality_id).items.push(b);
  }
  const groups = [];
  for (const { items, loc } of byLoc.values()) {
    let lead = items[0];
    for (const b of items.slice(1)) {
      if (BOOST_CLASS[effectiveBoostClass(b)] < BOOST_CLASS[effectiveBoostClass(lead)]) lead = b;
    }
    groups.push({ lead, group: items, loc });
  }
  groups.push(...isolated);
  const targetFor = ({ lead, group, loc }) => {
    const roles = [...new Set(group.flatMap((b) => b.finding?.roles || []))];
    const types = [...new Set(group.map((b) => b.finding?.type || b.type).filter(Boolean))];
    const finding = { ...lead.finding };
    const proofs = [...new Set([lead, ...group].map((b) => b.finding?.missing_proof).filter(Boolean))];
    if (proofs.length) finding.missing_proof = proofs.join('\n');
    const failures = group.flatMap((b) => b.finding?.office_failures || []);
    if (failures.length) finding.office_failures = failures;
    return {
      boost: lead.bid, boost_ids: group.map((b) => b.bid).filter(Boolean), boostCls: effectiveBoostClass(lead), storedBoostCls: lead.cls, locality_id: loc.id, loc,
      offices: (loc.offices || []).filter((o) => o.authority_verification_status !== 'staff_verified').map((o) => o.id || o.name),
      // Counties inside the boost lane cascade-verify just like normal-lane
      // counties — surface them ahead of municipal boosts (class order kept
      // within each half). gap_offices feeds the event line instead of
      // rendering 'undefined office(s)'.
      county_provider: /county/i.test(String(loc?.name || '')),
      gap_offices: (loc.offices || []).filter((o) => o.authority_verification_status !== 'staff_verified').length,
      reasons: types.length ? types : ['audit_finding'], missing_roles: roles,
      finding,
      // Boosts re-research even tier-exhausted localities — that is their entire
      // purpose (a targeted proof expectation justifies another look). T2 is the
      // deep crawl; T1 would be a shallow repeat and null means never worked.
      tier: lead.finding?.type === 'recheck_provider' ? 3 : (typeof nextTierFor === 'function' ? nextTierFor(loc.id) || 2 : 2),
    };
  };
  return groups
    .sort((a, z) => BOOST_CLASS[effectiveBoostClass(a.lead)] - BOOST_CLASS[effectiveBoostClass(z.lead)])
    .map(targetFor);
}

// Boosts still lead the target list, but not monolithically: user/demote work
// is strictly first, then every two ordinary boosts admit one normal target.
// That keeps the audit lane responsive without starving evidence-producing
// tier/gap work behind a large boost backlog.
export function spliceBoosts(boosts, open) {
  if (!boosts || !boosts.length) return open;
  const rest = open || [];
  const strict = [], regular = [];
  for (const t of boosts) (t.boostCls === 'demote' || t.boostCls === 'user_review' ? strict : regular).push(t);
  if (!regular.length) return [...strict, ...rest];
  const out = [...strict];
  let bi = 0, oi = 0;
  while (bi < regular.length) {
    for (let n = 0; n < 2 && bi < regular.length; n++, bi++) out.push(regular[bi]);
    if (oi < rest.length) out.push(rest[oi++]);
  }
  return [...out, ...rest.slice(oi)];
}
