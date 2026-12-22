// needs_review recycling pipeline.
//
// Strike-limited offices are not a terminal parking lot anymore. Instance 0 of
// the authority verifier runs this pass after verification: it queues a
// proof-guided research boost carrying the exact failure reasons, watches the
// structured research outcome, and only after the office has been re-judged
// does it count the round as passed or failed. Two failed automatic rounds make
// the office user-visible in /review-queue. User feedback resets that counter
// and always queues a fresh guided round.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { addBoostOnce, addBoostsOnce, pendingBoosts } from './research-boost.mjs';
import { readCooldowns, tierExhausted, RESEARCH_GEN } from './research-claims.mjs';
import { collapseOutcomes } from './research-outcomes.mjs';
import { getMirror } from './entity-mirror.mjs';
import { loadOfficeState, writeOfficeStateRecord, officeKeyFor } from './verify-office-state.mjs';

export const REVIEW_RECYCLE_TYPE = 'review_recycle';
export const REVIEW_RECYCLE_MAX_ROUNDS = 2;
export const REVIEW_RECYCLE_STRIKES = 20;
export const REVIEW_RECYCLE_ACTIVE_TIMEOUT_MS = 6 * 3600e3;
export const REVIEW_ADJUDICATION_WAIT_MS = 24 * 3600e3;
// Backlog protection: review boosts outrank ordinary hygiene work, so the
// recycler must not convert the entire historic needs-review backlog into an
// unbounded boost flood in one afternoon. Additional offices become due as
// earlier rounds are worked and cleared.
export const REVIEW_RECYCLE_MAX_OUTSTANDING = Number(process.env.REVIEW_RECYCLE_MAX_OUTSTANDING || 150);
export const REVIEW_FEEDBACK_INBOX = '.audit-work/review-feedback-inbox';
export const REVIEW_FEEDBACK_PROCESSED = '.audit-work/review-feedback-processed';
export const REVIEW_FEEDBACK_LOG = '.audit-work/review-feedback-log.jsonl';
export const RESEARCH_OUTCOMES_FILE = '.audit-work/research-outcomes.jsonl';
export const ADJUDICATION_STATE_FILE = '.audit-work/adjudication-state.json';

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
const uniq = (arr) => [...new Set((arr || []).map(clean).filter(Boolean))];
const iso = (ms = Date.now()) => new Date(ms).toISOString();

export const REVIEW_REASON_TEXT = {
  no_research: 'research has not yet found usable official evidence',
  no_quote: 'the official pages do not contain a clear responsibility quote',
  no_role_match: 'the evidence does not connect the office to the required permitting role',
  unofficial_source: 'the available evidence is not on an official government source',
  county_scope: 'the evidence does not prove that the office serves this jurisdiction',
  non_permit_body: 'the office appears to be the wrong public body for permitting work',
  ai_judge_no: 'the cited passage did not prove responsibility; find a different official passage',
  ai_judge_unclear: 'the evidence is ambiguous; find explicit wording naming the responsible office',
  office_name_junk: 'find the official office name instead of the scraped label',
  office_name_absent_from_evidence: 'the quote does not name this office; find a passage naming the responsible provider',
  other: 'the evidence did not satisfy the verification checks',
};

export function officeReviewKey(rec = {}) {
  return rec.key || `${rec.locality_id || ''}:${rec.office_id || rec.office_name || rec.office || ''}`;
}

export function reasonText(reason) {
  const base = String(reason || '').split(':').pop() || reason;
  return REVIEW_REASON_TEXT[base] || clean(base).replace(/_/g, ' ');
}

export function failureSummary(rec = {}) {
  const reasons = uniq(rec.verification_gaps?.length ? rec.verification_gaps : rec.reasons || []);
  const roles = uniq(rec.missing_roles || rec.roles || []);
  const bits = reasons.map((r) => {
    const [role, reason] = String(r).includes(':') ? String(r).split(/:(.*)/s).slice(0, 2) : [null, r];
    const text = reasonText(reason);
    return role ? `${role}: ${text}` : text;
  });
  if (!bits.length) bits.push('verification reached the strike limit without usable proof');
  return `${bits.join('; ')}${roles.length ? `. Missing proof for: ${roles.join(', ')}.` : ''}`;
}

export function proofExpectationForOffices(rows, jurisdiction = 'this jurisdiction', userFeedback = '') {
  const parts = [
    `Find official government evidence naming the office responsible for the required permitting role(s) in ${jurisdiction}.`,
    'Use only official municipal, township, county, or state government pages, ordinances/resolutions, permit applications, fee schedules, or meeting minutes.',
    'Capture a verbatim quote that names the office or provider and states its permitting responsibility; do not rely on directories, home-rule-only text, or unrelated pages.',
  ];
  for (const rec of rows || []) parts.push(`Office ${rec.office_name || rec.office_id || 'unknown'} failed because: ${failureSummary(rec)}`);
  for (const rec of rows || []) if (clean(rec.adjudication_proof_expectation)) parts.push(`AI adjudication says the exact proof to seek is: ${clean(rec.adjudication_proof_expectation)}`);
  if (clean(userFeedback)) parts.push(`User guidance: ${clean(userFeedback)}`);
  return parts.join(' ');
}

export function isReviewAttemptsExhausted(rec, cooldowns = {}) {
  const attempts = Number(rec?.attempts) || 0;
  return attempts >= REVIEW_RECYCLE_STRIKES && tierExhausted(cooldowns[`gap-${rec?.locality_id}`], true, RESEARCH_GEN);
}

function currentReviewOffice(rec, loc) {
  const identity = rec?.office_id || rec?.office_name;
  if (!identity || !loc || loc.duplicate_of || !['needs_verification', 'needs_recheck'].includes(rec.status)) return null;
  const matches = (loc.offices || []).filter((o) => (o.id || o.name) === identity);
  const o = matches[0];
  if (matches.length !== 1 || clean(o.name) !== clean(rec.office_name) || o.authority_verification_status !== rec.status || !o.authority_roles?.length) return null;
  return o;
}

export function exhaustedProofDue(rec, cooldowns, loc, adj) {
  if (!rec || rec.recycle_active || rec.recycle_count > 0 || rec.recycle_outcome === 'passed' || adj?.confirmed) return false;
  if (!tierExhausted(cooldowns[`gap-${rec.locality_id}`], false, RESEARCH_GEN)) return false;
  const o = currentReviewOffice(rec, loc);
  if (!o) return false;
  const gaps = rec.verification_gaps || [];
  if (!gaps.length) return rec.reasons?.length === 1 && rec.reasons[0] === 'no_research';
  return gaps.every((gap) => {
    const [role, reason] = String(gap).split(':');
    return o.authority_roles.includes(role) && !o.not_applicable_roles?.[role]
      && ['ai_judge_no', 'ai_judge_unclear', 'office_name_junk', 'office_name_absent_from_evidence'].includes(reason);
  });
}

export function isFinalReviewFailure(rec) {
  return !rec?.recycle_active && (Number(rec?.recycle_count) || 0) >= REVIEW_RECYCLE_MAX_ROUNDS && rec?.recycle_outcome === 'failed';
}

export function providerRecheckDue(rec, loc, byBoost, adj) {
  if (rec?.status !== 'needs_recheck' || !isFinalReviewFailure(rec) || rec.user_feedback_pending
    || (rec.provider_recheck_bid && rec.provider_recheck_gen === RESEARCH_GEN) || adj?.confirmed
    || !loc?.county_name || !['city', 'township', 'village'].includes(loc.jurisdiction_type) || !loc.jurisdiction_profile_id) return false;
  const o = currentReviewOffice(rec, loc);
  if (!o || !rec.missing_roles?.length || !rec.missing_roles.every((r) => o.authority_roles.includes(r) && !o.not_applicable_roles?.[r])) return false;
  const failed = (rec.recycle_history || []).filter((h) => h.event === 'recycle_failed').slice(-2);
  return failed.length === 2 && new Set(failed.map((h) => h.boost_id)).size === 2 && failed.every((h) => {
    const v = byBoost.get(h.boost_id);
    return v?.tier === 2 && !v.pending_extract && v.locality_id === loc.id;
  });
}

export function recycleDisplayState(rec) {
  if (rec?.recycle_active) return 'recycling';
  if (isFinalReviewFailure(rec)) return 'failed_review';
  if ((Number(rec?.recycle_count) || 0) > 0) return 'awaiting_recycle';
  return 'not_recycled';
}

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function pushHistory(rec, entry) {
  rec.recycle_history = [...(Array.isArray(rec.recycle_history) ? rec.recycle_history : []), entry].slice(-12);
}

export function buildReviewBoost(records, loc, { source = 'automatic', userFeedback = '', round = 1 } = {}) {
  const roles = uniq(records.flatMap((r) => r.missing_roles || []));
  const offices = uniq(records.map((r) => r.office_name || r.office_id));
  const jurisdiction = loc?.name || records[0]?.jurisdiction || 'this jurisdiction';
  const feedbackText = clean(userFeedback || records.map((r) => r.user_feedback_pending?.text).filter(Boolean).join('\n'));
  return {
    locality_id: records[0]?.locality_id || loc?.id,
    type: REVIEW_RECYCLE_TYPE,
    finding: {
      type: REVIEW_RECYCLE_TYPE,
      roles,
      offices,
      office_failures: records.map((r) => ({
        office_id: r.office_id || null,
        office: r.office_name || r.office_id || null,
        roles: r.missing_roles || [],
        reasons: r.reasons || [],
        attempts: r.attempts || 0,
        recycle_round: round,
      })),
      source,
      user_feedback: feedbackText || null,
      missing_proof: proofExpectationForOffices(records, jurisdiction, feedbackText),
    },
  };
}

export function readResearchOutcomeRows(file = RESEARCH_OUTCOMES_FILE) {
  const rows = [];
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t.startsWith('{')) continue;
      try { rows.push(JSON.parse(t)); } catch {}
    }
  } catch {}
  return rows;
}

export function latestOutcomeByBoost(rows) {
  const out = new Map();
  const idsByOutcome = new Map();
  for (const row of rows || []) {
    if (!row?.outcome_id || !row.boost_ids?.length) continue;
    const ids = idsByOutcome.get(row.outcome_id);
    idsByOutcome.set(row.outcome_id, ids ? [...new Set([...ids, ...row.boost_ids])] : row.boost_ids);
  }
  for (const row of collapseOutcomes(rows || [])) {
    for (const bid of new Set([row.boost_id, ...(idsByOutcome.get(row.outcome_id) || row.boost_ids || [])])) {
      if (!bid) continue;
      const prev = out.get(bid);
      if (!prev || Number(row.at || 0) >= Number(prev.at || 0)) out.set(bid, row);
    }
  }
  return out;
}

export function writeReviewFeedback(feedback) {
  const id = feedback.id || `rf-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const rec = { ...feedback, id, at: feedback.at || iso() };
  fs.mkdirSync(REVIEW_FEEDBACK_INBOX, { recursive: true });
  const file = path.join(REVIEW_FEEDBACK_INBOX, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(rec, null, 2) + '\n');
  try { fs.appendFileSync(REVIEW_FEEDBACK_LOG, JSON.stringify(rec) + '\n'); } catch {}
  return rec;
}

function readFeedbackInbox() {
  const rows = [];
  try {
    for (const file of fs.readdirSync(REVIEW_FEEDBACK_INBOX)) {
      if (!file.endsWith('.json')) continue;
      const full = path.join(REVIEW_FEEDBACK_INBOX, file);
      try {
        const rec = JSON.parse(fs.readFileSync(full, 'utf8'));
        if (rec?.locality_id) rows.push({ rec, file: full, name: file });
      } catch {}
    }
  } catch {}
  return rows.sort((a, b) => String(a.rec.at || '').localeCompare(String(b.rec.at || '')));
}

function completeFeedback(item, result = {}) {
  try {
    fs.mkdirSync(REVIEW_FEEDBACK_PROCESSED, { recursive: true });
    const done = { ...item.rec, processed_at: iso(), ...result };
    fs.writeFileSync(path.join(REVIEW_FEEDBACK_PROCESSED, item.name), JSON.stringify(done, null, 2) + '\n');
    fs.unlinkSync(item.file);
  } catch {}
}

function findLiveOffice(loc, rec) {
  const offices = Array.isArray(loc?.offices) ? loc.offices : [];
  return offices.find((o) => (rec.office_id && o?.id === rec.office_id) || clean(o?.name) === clean(rec.office_name)) || null;
}

function localityLookup(localities) {
  const map = new Map();
  for (const loc of localities || []) if (loc?.id) map.set(String(loc.id), loc);
  return map;
}

function extractStillPresent(localityId) {
  if (!localityId) return true;
  const file = `loc-${localityId}.json`;
  try {
    const queued = fs.readdirSync('.audit-work/extract-queue');
    if (queued.some((f) => f === file || f.startsWith(`${file}.claim-`))) return true;
    return fs.readdirSync('.audit-work/extract-out').includes(file);
  } catch { return true; }
}

// One pass: ingest user feedback, settle active rounds whose research outcomes
// are complete and whose offices have since been re-judged, then queue due
// locality-level boosts. All state writes are shard writes; the pass never
// touches the entity mirror directly.
export function runReviewRecyclePass({ localities, emit = () => {}, maxNewBoosts = Number(process.env.REVIEW_RECYCLE_MAX_NEW_BOOSTS || 60), now = Date.now(), state = null } = {}) {
  const officeState = state || loadOfficeState({ force: true }).offices || {};
  const cooldowns = readCooldowns();
  const locMap = localityLookup(localities ?? getMirror('localities')?.rows ?? []);
  const dirty = new Set();
  const summary = { feedback: 0, queued: 0, offices_queued: 0, passed: 0, failed: 0, final_failures: 0, timeouts: 0, pending: 0 };

  // 1. User feedback always resets the cap and forces a fresh guided round.
  for (const item of readFeedbackInbox()) {
    const fb = item.rec;
    const loc = locMap.get(String(fb.locality_id)) || null;
    const office = fb.office_id || fb.office_name ? findLiveOffice(loc, fb) : null;
    const key = fb.office_key || officeKeyFor(fb.locality_id, office || { id: fb.office_id, name: fb.office_name });
    const rec = officeState[key] || {
      locality_id: fb.locality_id,
      jurisdiction: loc?.name || fb.jurisdiction || '',
      office_id: fb.office_id || office?.id || null,
      office_name: fb.office_name || office?.name || '',
      status: office?.authority_verification_status || 'needs_verification',
      attempts: 0,
      reasons: [],
      missing_roles: office?.authority_roles || fb.roles || [],
    };
    rec.user_feedback_pending = { id: fb.id, text: clean(fb.text || fb.feedback || fb.guidance), at: fb.at || iso() };
    rec.recycle_count = 0;
    rec.recycle_outcome = null;
    delete rec.recycle_active;
    rec.attempts = 0;
    pushHistory(rec, { at: iso(now), event: 'user_feedback', feedback_id: fb.id, text: clean(fb.text || fb.feedback || fb.guidance).slice(0, 300) });
    officeState[key] = rec;
    dirty.add(key);
    completeFeedback(item, { office_key: key, accepted: true });
    summary.feedback++;
  }

  // 2. Settle active rounds. A completed research outcome is not enough by
  // itself: recordOffice must have re-judged the office after that outcome.
  const outcomeByBoost = latestOutcomeByBoost(readResearchOutcomeRows());
  for (const [key, rec] of Object.entries(officeState)) {
    const active = rec?.recycle_active;
    if (!active?.boost_id) continue;
    const activeAt = Date.parse(active.queued_at || 0) || now;
    const outcome = outcomeByBoost.get(active.boost_id);
    const orphanedExtract = outcome?.pending_extract && outcome.locality_id === rec.locality_id
      && now - Math.max(activeAt, Number(outcome.at || 0)) > REVIEW_RECYCLE_ACTIVE_TIMEOUT_MS
      && !extractStillPresent(rec.locality_id);
    if (!outcome || orphanedExtract) {
      if (now - activeAt > REVIEW_RECYCLE_ACTIVE_TIMEOUT_MS) {
        delete rec.recycle_active;
        rec.recycle_outcome = 'timeout';
        rec.attempts = Math.max(Number(rec.attempts) || 0, REVIEW_RECYCLE_STRIKES);
        pushHistory(rec, { at: iso(now), event: 'recycle_timeout', boost_id: active.boost_id, round: active.round || 1, ...(orphanedExtract ? { reason: 'missing_extract' } : {}) });
        dirty.add(key);
        summary.timeouts++;
      } else summary.pending++;
      continue;
    }
    if (outcome.pending_extract) { summary.pending++; continue; }

    const loc = locMap.get(String(rec.locality_id));
    if (!loc || !Array.isArray(loc.offices)) { summary.pending++; continue; }
    const office = findLiveOffice(loc, rec);
    const outcomeAt = Number(outcome.at || Date.parse(outcome.at || 0) || 0);
    const judgedAt = Date.parse(rec.last_at || 0) || 0;
    const verified = office?.authority_verification_status === 'staff_verified';
    const resolvedAway = !office; // archived/removed by adjudication or seed cleanup
    if (!verified && !resolvedAway && judgedAt + 1000 < outcomeAt) { summary.pending++; continue; }

    const round = Number(active.round) || 1;
    if (verified || resolvedAway) {
      rec.recycle_outcome = 'passed';
      rec.recycle_count = Math.max(Number(rec.recycle_count) || 0, round);
      pushHistory(rec, { at: iso(now), event: 'recycle_passed', boost_id: active.boost_id, round, result: verified ? 'staff_verified' : 'resolved' });
      summary.passed++;
    } else {
      rec.recycle_count = Math.max(Number(rec.recycle_count) || 0, round);
      rec.recycle_outcome = 'failed';
      rec.last_failure_reasons = rec.reasons || [];
      rec.last_failed_at = iso(now);
      pushHistory(rec, { at: iso(now), event: 'recycle_failed', boost_id: active.boost_id, round, reasons: rec.reasons || [] });
      summary.failed++;
      if (isFinalReviewFailure(rec)) summary.final_failures++;
    }
    delete rec.user_feedback_pending;
    delete rec.recycle_active;
    dirty.add(key);
  }

  // 3. Reuse the adjudication lane after the FIRST failed recycling round.
  // When the adjudicator proves the office is real-but-unproven it already
  // emits a precise exists_unproven research boost. Attach that same boost as
  // round 2 instead of duplicating it; only if adjudication cannot answer in
  // a day do we fall back to one final generic guided round.
  const adjudication = readJson(ADJUDICATION_STATE_FILE, { offices: {} })?.offices || {};
  for (const [key, rec] of Object.entries(officeState)) {
    if (!rec?.locality_id || rec.recycle_active) continue;
    const count = Number(rec.recycle_count) || 0;
    // Count-0 rechecks cold-start here: their adjudication-gated precise boost
    // IS their first round. The original count>=1 requirement assumed every
    // office enters recycling through a generic round one, but demoted
    // rechecks never get one — without this branch the cold-gated
    // adjudication verdicts would answer into a void.
    const coldStart = count === 0 && rec.recycle_outcome !== 'passed' && rec.recycle_outcome !== 'in_progress';
    if (!coldStart && (count < 1 || count > REVIEW_RECYCLE_MAX_ROUNDS || rec.recycle_outcome !== 'failed')) continue;
    const adj = adjudication[key];
    if (adj?.proof_expectation) rec.adjudication_proof_expectation = adj.proof_expectation;
    if (adj?.verdict === 'exists_unproven' && adj?.confirmed && adj?.boost_id) {
      // Never re-run a boost this office already consumed: for offices that
      // reached round two through the designed path the adjudication boost IS
      // round two, and re-attaching it after failure is the non-converging
      // loop the round cap exists to prevent. The catch-up below exists for
      // offices whose earlier rounds ran before adjudication ever answered
      // (generic fallback rounds) — they never received the precise guided
      // round the design intends, so the cap extends by exactly one.
      const alreadyUsed = (rec.recycle_history || []).some((h) => h.boost_id === adj.boost_id
        && ['recycle_queued', 'recycle_passed', 'recycle_failed'].includes(h.event));
      if (!alreadyUsed) {
        const round = count + 1;
        rec.recycle_active = {
          boost_id: adj.boost_id,
          round,
          source: 'adjudication',
          queued_at: iso(now),
          guidance: adj.proof_expectation || null,
        };
        rec.recycle_outcome = 'in_progress';
        rec.attempts = 0;
        pushHistory(rec, { at: iso(now), event: 'recycle_queued', boost_id: adj.boost_id, round, source: 'adjudication', reused_existing_boost: true });
        dirty.add(key);
        summary.offices_queued++;
      }
    }
  }

  // 4. Queue due work. Group offices by locality because research boosts are
  // locality-level; one boost carries every failed office's exact guidance.
  const pending = pendingBoosts();
  const outstandingReviewBoosts = pending.filter((b) => (b.finding?.type || b.type) === REVIEW_RECYCLE_TYPE).length;
  const providerCapacity = Math.max(0, 30 - pending.filter((b) => b.type === 'recheck_provider').length);
  const providerReserve = maxNewBoosts >= 10 ? Math.min(5, providerCapacity) : 0;
  const newBoostBudget = Math.max(0, Math.min(maxNewBoosts - providerReserve, REVIEW_RECYCLE_MAX_OUTSTANDING - outstandingReviewBoosts));
  const dueByLoc = new Map();
  for (const [key, rec] of Object.entries(officeState)) {
    if (!rec?.locality_id || rec.recycle_active) continue;
    const count = Number(rec.recycle_count) || 0;
    const final = isFinalReviewFailure(rec);
    const feedback = Boolean(rec.user_feedback_pending?.text);
    const firstFailureAge = now - (Date.parse(rec.last_failed_at || 0) || 0);
    const awaitingAdjudication = count === 1 && rec.recycle_outcome === 'failed' && firstFailureAge < REVIEW_ADJUDICATION_WAIT_MS;
    const retryAfterFailure = count > 0 && count < REVIEW_RECYCLE_MAX_ROUNDS && rec.recycle_outcome !== 'passed' && !awaitingAdjudication;
    const strikeDue = isReviewAttemptsExhausted(rec, cooldowns);
    const loc = locMap.get(String(rec.locality_id));
    const proofDue = exhaustedProofDue(rec, cooldowns, loc, adjudication[key]);
    if (!feedback && (awaitingAdjudication || count >= REVIEW_RECYCLE_MAX_ROUNDS || rec.recycle_outcome === 'passed' || adjudication[key]?.confirmed)) continue;
    if (final || !(feedback || retryAfterFailure || strikeDue || proofDue)) continue;
    if (!feedback && !proofDue && !currentReviewOffice(rec, loc)) continue;
    if (!dueByLoc.has(rec.locality_id)) dueByLoc.set(rec.locality_id, []);
    dueByLoc.get(rec.locality_id).push([key, rec]);
  }

  // Prepare all boosts first, then append them in ONE batched journal pass.
  // Per-item addBoostOnce re-read the multi-megabyte journal on every locality
  // (measured ~0.25s + a fresh 44MB parse each) — a 60-locality recycling pass
  // churned gigabytes of allocations and contributed to the verifier's
  // out-of-memory crashes.
  const prepared = [];
  const due = [...dueByLoc].map(([localityId, rows]) => ({
    localityId, rows, feedbackText: rows.map(([, r]) => r.user_feedback_pending?.text).filter(Boolean).join('\n'),
  })).sort((a, b) => Number(Boolean(b.feedbackText)) - Number(Boolean(a.feedbackText)));
  for (const { localityId, rows, feedbackText } of due) {
    // User guidance is a direct request and always gets a fresh round, even
    // when the automatic recycling backlog is at its protective cap.
    if (!feedbackText && summary.queued + prepared.length >= newBoostBudget) break;
    const loc = locMap.get(String(localityId));
    if (!loc || loc.duplicate_of) continue;
    const source = feedbackText ? 'user' : 'automatic';
    const round = feedbackText ? 1 : Math.max(...rows.map(([, r]) => (Number(r.recycle_count) || 0) + 1));
    const boostRec = buildReviewBoost(rows.map(([, r]) => r), loc, { source, userFeedback: feedbackText, round });
    prepared.push({ localityId, rows, loc, source, round, feedbackText, boostRec });
  }
  const results = addBoostsOnce(prepared.map((p) => p.boostRec));
  prepared.forEach(({ rows, loc, source, round, boostRec }, i) => {
    const added = results[i];
    if (!added?.bid) return;
    for (const [key, rec] of rows) {
      const recRound = source === 'user' ? 1 : (Number(rec.recycle_count) || 0) + 1;
      rec.recycle_active = {
        boost_id: added.bid,
        round: recRound,
        source,
        queued_at: iso(now),
        guidance: boostRec.finding.missing_proof,
        feedback_id: rec.user_feedback_pending?.id || null,
      };
      rec.recycle_outcome = 'in_progress';
      rec.attempts = 0; // a fresh round must never inherit legacy strikes
      pushHistory(rec, { at: iso(now), event: 'recycle_queued', boost_id: added.bid, round: recRound, source, already_pending: Boolean(added.already) });
      dirty.add(key);
      summary.offices_queued++;
    }
    summary.queued++;
    emit({ stage: 'review_recycle_queued', ok: true, detail: `${loc.name}, ${loc.state}: ${rows.length} office(s), round ${round}${source === 'user' ? ' from user feedback' : ''}` });
  });

  const providerBudget = Math.max(0, Math.min(10, maxNewBoosts - summary.queued, providerCapacity));
  if (providerBudget) {
    const busy = new Set([...pending.map((b) => b.locality_id), ...dueByLoc.keys()]);
    const groups = new Map();
    for (const [key, rec] of Object.entries(officeState)) {
      const loc = locMap.get(String(rec?.locality_id));
      if (!loc || busy.has(loc.id) || !providerRecheckDue(rec, loc, outcomeByBoost, adjudication[key])) continue;
      if (!groups.has(loc.id)) groups.set(loc.id, { loc, rows: [] });
      groups.get(loc.id).rows.push([key, rec]);
    }
    const batch = [...groups.values()].slice(0, providerBudget);
    const providerResults = addBoostsOnce(batch.map(({ loc, rows }) => {
      const b = buildReviewBoost(rows.map(([, r]) => r), loc);
      b.type = b.finding.type = 'recheck_provider';
      b.finding.missing_proof = `Find a county or regional provider statement explicitly naming ${loc.name}, ${loc.state}. County location alone is not coverage. ${b.finding.missing_proof}`;
      return b;
    }));
    providerResults.forEach((result, i) => {
      if (!result.bid && !result.loop_capped) return;
      const { loc, rows } = batch[i];
      for (const [key, rec] of rows) {
        rec.provider_recheck_bid = result.bid || 'generation_capped';
        rec.provider_recheck_gen = RESEARCH_GEN;
        dirty.add(key);
      }
      if (result.bid) emit({ stage: 'recheck_provider_queued', ok: true, detail: `${loc.name}, ${loc.state}: ${rows.length} failed rechecks routed to county/regional research` });
    });
  }

  for (const key of dirty) if (officeState[key]) writeOfficeStateRecord(key, officeState[key]);
  return summary;
}
