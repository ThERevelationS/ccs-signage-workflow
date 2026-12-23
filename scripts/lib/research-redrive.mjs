// Staged re-drive of tier-exhausted research localities.
//
// A locality is "exhausted" only when its gap cooldown row carries every tier
// for the current RESEARCH_GEN. The redrive campaign does NOT bump the global
// generation: that would instantly regenerate both the exhausted backlog and
// every half-finished in-flight ladder. Instead a bounded buffer of localities
// has its tier bitmap reset to [1] (T1 is known to have run — exhaustion requires it),
// so they re-enter the ordinary gap queue at T2. Claims, the normal tier
// cooldown, boost precedence, verification, and adjudication are unchanged.
//
// Fleet-wide singleton behavior comes from the existing claim-lock primitive:
// whichever researcher wins `research-redrive-pass` advances the small state
// file. Controller/worker restarts therefore resume the campaign instead of
// restarting the flood.
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIT_DIR,
  claim,
  releaseClaim,
  readCooldown,
  writeCooldown,
  nextTierFor,
  RESEARCH_GEN,
} from './research-claims.mjs';
import { pendingBoosts } from './research-boost.mjs';

// Campaign history:
//   fixed-pipeline-2026-12-02 — evidence-shape extraction rewrite. Completed
//     2026-12-22: 2,055 admitted, 213 cleared (10.4%), 1,842 re-exhausted.
//   extract-scoring-fix-2026-12-22 — extraction guard normalization (URL
//     protocol/host-case/trailing-slash + unicode punctuation folding) lifted
//     accept rates 29%→37%. Every re-exhaustion before this date was scored by
//     the buggy guard, so twice-exhausted localities may hold evidence the
//     pipeline found but falsely rejected. Memory is finally abundant (64GB)
//     — the re-walk converts idle capacity into recovered completions.
export const REDRIVE_CAMPAIGN = 'extract-scoring-fix-2026-12-22';
export const REDRIVE_FILE = `${AUDIT_DIR}/research-redrive.json`;
export const REDRIVE_STATUS_FILE = `${AUDIT_DIR}/research-redrive-status.json`;
export const REDRIVE_PASS_LOCK = 'research-redrive-pass';
// Legacy compatibility knob. Admissions are now buffer-driven rather than
// one-per-interval, so this value is exported but intentionally unused.
export const REDRIVE_INTERVAL_MS = Number(process.env.RESEARCH_REDRIVE_INTERVAL_MS || 60000);
export const REDRIVE_PASS_MS = Number(process.env.RESEARCH_REDRIVE_PASS_MS || 30000);
// Keep this many admitted-but-not-yet-claimed T2 localities waiting for the
// researcher pool. One pass may fill the whole buffer; MAX_ACTIVE remains the
// safety valve for a future backlog shape where redriven rows dominate demand.
export const REDRIVE_BUFFER = Number(process.env.RESEARCH_REDRIVE_BUFFER || 40);
export const REDRIVE_MAX_ACTIVE = Number(process.env.RESEARCH_REDRIVE_MAX_ACTIVE || 400);

const iso = (ms) => new Date(ms).toISOString();
const parseMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : 0;
};

function writeJsonAtomic(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const text = JSON.stringify(value, null, 2) + '\n';
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, text);
    try { fs.renameSync(tmp, file); }
    catch {
      try { fs.writeFileSync(file, text); } catch {}
      try { fs.unlinkSync(tmp); } catch {}
    }
    return true;
  } catch { return false; }
}

export function emptyRedriveState(now = Date.now(), campaign = REDRIVE_CAMPAIGN) {
  return {
    version: 1,
    campaign,
    created_at: iso(now),
    next_pass_at: 0,
    next_admission_at: 0,
    admissions: {},
    stats: { passes: 0, admissions: 0, completions: 0 },
  };
}

export function readRedriveState(file = REDRIVE_FILE, now = Date.now()) {
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  if (!raw || typeof raw !== 'object') return emptyRedriveState(now);
  // A future campaign starts a fresh ledger while retaining a compact note of
  // the older one. The current deployment has only REDRIVE_CAMPAIGN, but the
  // migration path keeps the file format honest.
  if (raw.campaign !== REDRIVE_CAMPAIGN || raw.version !== 1) {
    const fresh = emptyRedriveState(now);
    fresh.previous_campaign = {
      campaign: raw.campaign || null,
      version: raw.version || null,
      admissions: Object.keys(raw.admissions || {}).length,
      ended_at: raw.ended_at || null,
    };
    return fresh;
  }
  return {
    ...emptyRedriveState(now),
    ...raw,
    admissions: raw.admissions && typeof raw.admissions === 'object' ? raw.admissions : {},
    stats: { passes: 0, admissions: 0, completions: 0, ...(raw.stats || {}) },
  };
}

export function writeRedriveState(state, file = REDRIVE_FILE) {
  return writeJsonAtomic(file, state);
}

// Recover admissions whose cooldown write landed but whose state-file write
// was interrupted. This is the restart-resume guarantee: the cooldown row is
// the operational effect, the JSON ledger catches up to it.
export function reconcileRedriveState(state, cooldowns = {}) {
  let recovered = 0;
  for (const [key, cd] of Object.entries(cooldowns || {})) {
    if (!key.startsWith('gap-') || cd?.redrive?.campaign !== state.campaign) continue;
    const id = key.slice(4);
    if (state.admissions[id]) continue;
    state.admissions[id] = {
      at: parseMs(cd.redrive.admitted_at) || parseMs(cd.at) || Date.now(),
      status: 'active',
      base_tier: 2,
      recovered: true,
      extract_reset: null,
      prior: {
        at: cd.redrive.prior_at || null,
        gen: cd.redrive.prior_gen || null,
        tiers: cd.redrive.prior_tiers || [],
        result: cd.redrive.prior_result || null,
        result_detail: cd.redrive.prior_result_detail || null,
      },
    };
    recovered++;
  }
  return recovered;
}

// Settle active admissions against the freshest scan. `cleared_gap` means the
// locality no longer has live researchable needs_verification offices (often
// because evidence verified or adjudication resolved it); `re_exhausted` means
// the re-walked ladder reached every tier again without clearing the gap.
export function updateRedriveProgress(state, scan, claimed = new Set(), now = Date.now(), cooldowns = {}) {
  const targetIds = new Set((scan?.targets || []).map((t) => String(t.locality_id)));
  const coolingIds = new Set((scan?.cooling || []).map((t) => String(t.locality_id)));
  const exhaustedIds = new Set((scan?.exhausted || []).map(String));
  const completed = [];
  let active = 0;
  for (const [id, rec] of Object.entries(state.admissions || {})) {
    if (rec.status !== 'active') continue;
    const key = `gap-${id}`;
    if (targetIds.has(id) || coolingIds.has(id) || claimed.has(key)) { active++; continue; }
    if (exhaustedIds.has(id)) {
      // Target/cooling/claim checks above protect every still-active lane.
      // Scan exhaustion is the re-walked ladder's terminal signal; ordinary
      // tier writes do not carry admission metadata forward, so requiring that
      // metadata here would strand every genuinely re-exhausted admission.
      rec.status = 'complete';
      rec.outcome = 're_exhausted';
      rec.completed_at = now;
      state.stats.completions = (state.stats.completions || 0) + 1;
      completed.push({ locality_id: id, outcome: 're_exhausted', admission: rec });
      continue;
    }
    rec.status = 'complete';
    rec.outcome = 'cleared_gap';
    rec.completed_at = now;
    state.stats.completions = (state.stats.completions || 0) + 1;
    completed.push({ locality_id: id, outcome: 'cleared_gap', admission: rec });
  }
  return { active, completed };
}

// Evaluate the exact scan-exhausted set. Localities with any pending research
// boost or active recycling round are deferred, not admitted: those lanes are
// already re-researching the locality and must keep priority. They become
// eligible naturally when that in-flight work clears.
export function redriveEligibility(scan, { admissions = {}, pendingBoostIds = new Set(), claimed = new Set() } = {}) {
  const detailById = new Map((scan?.exhaustedDetail || []).map((d) => [String(d.locality_id), d]));
  const counts = {
    exhausted: (scan?.exhausted || []).length,
    eligible: 0,
    already_admitted: 0,
    deferred_boost: 0,
    deferred_recycling: 0,
    claimed: 0,
    missing_detail: 0,
  };
  const candidates = [];
  const deferred = [];
  for (const rawId of scan?.exhausted || []) {
    const id = String(rawId);
    const detail = detailById.get(id) || null;
    let reason = null;
    if (!detail) reason = 'missing_detail';
    else if (admissions[id]) reason = 'already_admitted';
    else if (pendingBoostIds.has(id)) reason = 'deferred_boost';
    else if ((detail.recycle_active || 0) > 0) reason = 'deferred_recycling';
    else if (claimed.has(`gap-${id}`)) reason = 'claimed';
    if (reason) {
      counts[reason] = (counts[reason] || 0) + 1;
      deferred.push({ locality_id: id, reason, detail });
      continue;
    }
    candidates.push({ ...detail, locality_id: id, last_try_ms: parseMs(detail.last_try) });
  }
  candidates.sort((a, b) => (a.last_try_ms - b.last_try_ms) || String(a.locality_id).localeCompare(String(b.locality_id)));
  counts.eligible = candidates.length;
  return { candidates, deferred, counts };
}

// Reset a current-generation exhausted row to the fair re-entry point. T1 is
// marked done because exhaustion proves it ran; repeating the shallow crawl
// would mostly reproduce the old failure. T2 is the deep crawl that feeds the
// fixed regex + AI-extraction lane, then T3/T4 resume naturally if needed.
// The original `at` is preserved deliberately: the normal two-hour inter-tier
// cooldown still applies from the last real research attempt.
export function redriveResetEntry(cd, detail = {}, { now = Date.now(), campaign = REDRIVE_CAMPAIGN } = {}) {
  const priorTiers = Array.isArray(cd?.tiers) ? [...cd.tiers] : [];
  return {
    ...(cd || {}),
    result: 'redrive_reset',
    tier: 0,
    tiers: [1],
    result_detail: 'redrive_reset',
    exhausted: false,
    gen: RESEARCH_GEN,
    redrive: {
      campaign,
      admitted_at: iso(now),
      prior_at: cd?.at || null,
      prior_gen: cd?.gen || 1,
      prior_tiers: priorTiers,
      prior_result: cd?.result || null,
      prior_result_detail: cd?.result_detail || null,
      missing_roles: [...new Set(detail.missing_roles || [])].slice(0, 12),
    },
    at: cd?.at || new Date(0).toISOString(),
  };
}

export function resetExtractSent(localityId, dir = `${AUDIT_DIR}/extract-sent`) {
  const file = path.join(dir, `${localityId}.json`);
  let prior = null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    prior = { at: raw.at || null, attempts: raw.attempts || null, last_result: raw.last_result || null };
    fs.unlinkSync(file);
  } catch {}
  return prior;
}

// Caller must hold the gap claim for this locality. Returns without writing
// when another worker already moved the row out of current-gen exhaustion.
export function admitRedriveCandidate(candidate, state, {
  now = Date.now(),
  readCooldownFn = readCooldown,
  writeCooldownFn = writeCooldown,
  extractDir = `${AUDIT_DIR}/extract-sent`,
} = {}) {
  const id = String(candidate.locality_id);
  const key = `gap-${id}`;
  const cd = readCooldownFn(key);
  if (nextTierFor(cd, (candidate.attempts || 0) > 0, RESEARCH_GEN) != null) {
    return { ok: false, reason: 'no_longer_exhausted', key };
  }
  const entry = redriveResetEntry(cd, candidate, { now, campaign: state.campaign });
  writeCooldownFn(key, entry);
  const verify = readCooldownFn(key);
  if (verify?.redrive?.campaign !== state.campaign || !Array.isArray(verify?.tiers) || verify.tiers.length !== 1) {
    return { ok: false, reason: 'cooldown_write_failed', key };
  }
  const priorExtract = resetExtractSent(id, extractDir);
  state.admissions[id] = {
    at: now,
    status: 'active',
    outcome: null,
    base_tier: 2,
    jurisdiction: candidate.loc?.name || candidate.jurisdiction || null,
    state: candidate.loc?.state || candidate.state || null,
    gap_offices: candidate.gap_offices || 0,
    missing_roles: [...new Set(candidate.missing_roles || [])].slice(0, 12),
    extract_reset: Boolean(priorExtract),
    prior_extract: priorExtract,
    prior: {
      at: cd?.at || null,
      gen: cd?.gen || 1,
      tiers: Array.isArray(cd?.tiers) ? [...cd.tiers] : [],
      result: cd?.result || null,
      result_detail: cd?.result_detail || null,
    },
  };
  state.stats.admissions = (state.stats.admissions || 0) + 1;
  return { ok: true, key, entry, extract_reset: Boolean(priorExtract), prior_extract: priorExtract };
}

export function buildRedriveStatus(state, {
  now = Date.now(),
  buffer = REDRIVE_BUFFER,
  maxActive = REDRIVE_MAX_ACTIVE,
  scanCounts = {},
  activeCount = null,
  waitingCount = null,
  hold = null,
} = {}) {
  const rows = Object.values(state.admissions || {});
  const activeRows = rows.filter((r) => r.status === 'active');
  const countOutcome = (outcome) => rows.filter((r) => r.status === 'complete' && r.outcome === outcome).length;
  const lastAdmission = rows.reduce((max, r) => Math.max(max, Number(r.at) || 0), 0);
  return {
    at: iso(now),
    campaign: state.campaign,
    buffer,
    waiting: waitingCount,
    max_active: maxActive,
    admitted: rows.length,
    active: activeCount ?? activeRows.length,
    completed: rows.filter((r) => r.status === 'complete').length,
    cleared_gap: countOutcome('cleared_gap'),
    re_exhausted: countOutcome('re_exhausted'),
    extract_resets: rows.filter((r) => r.extract_reset).length,
    recovered: rows.filter((r) => r.recovered).length,
    last_admission_at: lastAdmission ? iso(lastAdmission) : null,
    hold,
    scan: scanCounts,
  };
}

// Admitted localities waiting for a researcher are active admissions that are
// ready in the current target scan and not currently claimed. Cooling rows do
// not count: they cannot yet scale the pool because no worker may start them.
export function countRedriveWaiting(state, scan, claimed = new Set()) {
  const targetIds = new Set((scan?.targets || []).map((t) => String(t.locality_id)));
  let waiting = 0;
  for (const [id, rec] of Object.entries(state.admissions || {})) {
    if (rec.status === 'active' && targetIds.has(id) && !claimed.has(`gap-${id}`)) waiting++;
  }
  return waiting;
}

// One fleet-wide pass. Cheap path: every researcher stats the tiny state file;
// only the claim winner scans boosts/admits. Expensive work is deliberately
// synchronous and local — no network, no entity writes.
export function runResearchRedrivePass({
  scan,
  cooldowns = {},
  claimed = new Set(),
  now = Date.now(),
  worker = 'research-redrive',
  emit = () => {},
  stateFile = REDRIVE_FILE,
  statusFile = REDRIVE_STATUS_FILE,
  passMs = REDRIVE_PASS_MS,
  buffer = REDRIVE_BUFFER,
  maxActive = REDRIVE_MAX_ACTIVE,
  force = false,
  pendingBoostRows = null,
  validateCandidate = null,
} = {}) {
  const pre = readRedriveState(stateFile, now);
  if (!force && now < (pre.next_pass_at || 0)) return { ran: false, reason: 'pass_paced' };
  if (!claim(REDRIVE_PASS_LOCK, worker)) return { ran: false, reason: 'locked' };
  try {
    const state = readRedriveState(stateFile, now);
    if (!force && now < (state.next_pass_at || 0)) return { ran: false, reason: 'pass_paced' };
    state.next_pass_at = now + passMs;
    state.stats.passes = (state.stats.passes || 0) + 1;
    const recovered = reconcileRedriveState(state, cooldowns);
    const progress = updateRedriveProgress(state, scan, claimed, now, cooldowns);
    for (const done of progress.completed) {
      const rec = done.admission || {};
      const label = rec.jurisdiction && rec.state ? `${rec.jurisdiction}, ${rec.state}` : done.locality_id;
      emit({
        stage: 'research_redrive_completed',
        address: label,
        ok: done.outcome === 'cleared_gap',
        detail: `${done.outcome === 'cleared_gap' ? 'gap cleared' : 're-exhausted after fixed-pipeline pass'} · campaign ${state.campaign}`,
      });
    }

    const boostRows = pendingBoostRows ?? pendingBoosts();
    const pendingBoostIds = new Set((boostRows || []).map((b) => String(b.locality_id)));
    const eligibility = redriveEligibility(scan, { admissions: state.admissions, pendingBoostIds, claimed });
    let activeCount = progress.active;
    let waiting = countRedriveWaiting(state, scan, claimed);
    const admissions = [];
    let hold = null;
    let lastFailure = null;
    const needed = Math.max(0, buffer - waiting);
    const activeCapacity = Math.max(0, maxActive - activeCount);
    const admissionLimit = Math.min(buffer, needed, activeCapacity);
    if (waiting >= buffer) hold = 'buffer_full';
    else if (activeCount >= maxActive) hold = 'active_cap';
    else if (!eligibility.candidates.length) hold = 'no_eligible';

    if (admissionLimit > 0) {
      for (const candidate of eligibility.candidates) {
        if (admissions.length >= admissionLimit) break;
        const invalid = validateCandidate ? validateCandidate(candidate) : null;
        if (invalid) { lastFailure = `deferred_${invalid}`; continue; }
        const key = `gap-${candidate.locality_id}`;
        if (!claim(key, worker)) { lastFailure = 'claim_race'; continue; }
        try {
          const result = admitRedriveCandidate(candidate, state, { now });
          if (!result.ok) { lastFailure = result.reason; continue; }
          admissions.push({ ...result, candidate });
          waiting++;
          activeCount++;
        } finally { releaseClaim(key); }
      }
    }

    if (admissions.length) {
      const names = admissions.slice(0, 3).map(({ candidate }) => candidate.loc ? `${candidate.loc.name}, ${candidate.loc.state}` : candidate.locality_id);
      const extractResets = admissions.filter((a) => a.extract_reset).length;
      emit({
        stage: 'research_redrive_admitted',
        address: names[0],
        ok: true,
        detail: `admitted ${admissions.length} exhausted localit${admissions.length === 1 ? 'y' : 'ies'} → T2 buffer ${waiting}/${buffer} · first: ${names.join('; ')}${extractResets ? ` · ${extractResets} extract reset${extractResets === 1 ? '' : 's'}` : ''}`,
      });
    }
    if (!hold) {
      if (waiting >= buffer) hold = null;
      else if (activeCount >= maxActive) hold = 'active_cap';
      else if (lastFailure) hold = lastFailure;
      else if (waiting < buffer) hold = 'no_eligible';
    }

    const status = buildRedriveStatus(state, {
      now,
      buffer,
      maxActive,
      activeCount,
      waitingCount: waiting,
      hold,
      scanCounts: { ...eligibility.counts, recovered },
    });
    writeRedriveState(state, stateFile);
    writeJsonAtomic(statusFile, status);
    return { ran: true, state, status, admission: admissions[0] || null, admissions, waiting, hold, progress, eligibility };
  } finally {
    releaseClaim(REDRIVE_PASS_LOCK);
  }
}
