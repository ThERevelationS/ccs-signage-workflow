// Measured per-unit throughput feedback for the orchestrator (E2-05).
//
// Why this exists: orchestrateAllocation accepted a throughput map from day
// one, but the controller passed {} — static defaults — because a naive
// fleet-wide outcome rate divided by TODAY's fleet size is wrong whenever the
// fleet size changed inside the measurement window (a rate earned by 40
// pre-restart researchers divided by 8 live ones overestimates 5×).
//
// This probe is per-unit by construction: worker presence is inferred from
// ANY event a unit emits, outcomes are attributed to the emitting unit, and
// the rate is outcomes / unit-hours actually observed. Fleet restarts,
// rescales and culls cannot skew it — a unit-hour is a unit-hour.
//
// Lane coverage:
//   research — office_res_done per local-res-N (jurisdictions/hour/researcher)
//   extract  — devin_batch_done outputs per extract session-ordinal
//   audit    — devin_batch_done outputs per audit session-ordinal
//   verify   — intentionally static: "scanned" counts are cheap ledger
//              re-checks, not backlog-drain units, so no honest per-office
//              rate is derivable from events. Documented, not measured.
//
// Safety: measurements blend with the static defaults (weight grows with
// observed unit-hours) and clamp into [0.25×, 4×] the default, so a sparse
// or broken observation cannot whipsaw fleet targets.

const HOUR = 3600 * 1000;
export const THROUGHPUT_WINDOW_MS = 2 * HOUR;
export const FULL_TRUST_UNIT_HOURS = 2;
export const CLAMP_LO = 0.25;
export const CLAMP_HI = 4;

const RESEARCH_WORKER = /^local-res-\d+$/;
// devin batch detail shape: "s2 audit sid=ter-puma in=18k end_turn — 8/8 outputs"
const BATCH_DETAIL = /^s(\d+)\s+(extract|audit|judge|adjudicate)\s+sid=\S+.*?(\d+)\s*\/\s*(\d+)\s+outputs/;

export function createThroughputState() {
  return { lanes: { research: { units: {} }, extract: { units: {} }, audit: { units: {} } } };
}

function touchUnit(lane, key, t) {
  const u = lane.units[key] || (lane.units[key] = { firstT: t, lastT: t, outcomes: 0, buckets: {} });
  if (t < u.firstT) u.firstT = t;
  if (t > u.lastT) u.lastT = t;
  return u;
}

// Fold one live-events row into the state. Mutates state; returns nothing.
export function reduceThroughputEvent(state, e) {
  if (!e || !Number.isFinite(e.t)) return;
  const t = e.t;
  if (RESEARCH_WORKER.test(e.worker || '')) {
    const u = touchUnit(state.lanes.research, e.worker, t);
    if (e.stage === 'office_res_done' && e.ok !== false) { u.outcomes++; const b = Math.floor(t / (5 * 60 * 1000)); u.buckets[b] = (u.buckets[b] || 0) + 1; }
    return;
  }
  if (e.stage === 'devin_batch_done' && typeof e.detail === 'string') {
    const m = e.detail.match(BATCH_DETAIL);
    if (!m) return;
    // judge/adjudicate queues are served by the audit lane's sessions — the
    // orchestrator's auditBacklog() adds them into one demand. 'other' devin
    // sessions (gap researcher, rule mint) are not scalable-lane work and are
    // deliberately unmatched so they cannot misattribute throughput.
    const laneName = m[2] === 'extract' ? 'extract' : 'audit';
    const key = `${m[2]}:s${m[1]}`;
    const u = touchUnit(state.lanes[laneName], key, t);
    { const n = Number(m[3]) || 0; u.outcomes += n; const b = Math.floor(t / (5 * 60 * 1000)); u.buckets[b] = (u.buckets[b] || 0) + n; }
  }
}

// Trim units with no observation inside the window so stale fleets don't
// dilute the measurement.
export function pruneThroughputState(state, now, windowMs = THROUGHPUT_WINDOW_MS) {
  for (const lane of Object.values(state.lanes)) {
    for (const [key, u] of Object.entries(lane.units)) {
      if (now - u.lastT > windowMs) delete lane.units[key];
    }
  }
}

// Pure measurement: per-lane blended+clamped rates. `defaults` maps lane →
// static throughputPerHour (pass SCALE_TYPES values; missing → no clamp/blend
// anchor → null rate).
export function measureThroughput(state, { now = Date.now(), windowMs = THROUGHPUT_WINDOW_MS, defaults = {} } = {}) {
  const out = {};
  const windowStart = now - windowMs;
  for (const [name, lane] of Object.entries(state.lanes)) {
    let outcomes = 0, unitMs = 0;
    for (const u of Object.values(lane.units)) {
      const spanStart = Math.max(u.firstT, windowStart);
      const spanEnd = Math.min(u.lastT, now);
      const span = Math.max(0, spanEnd - spanStart);
      if (!span && !u.outcomes) continue;
      // A unit observed only instantaneously still counts its outcomes;
      // give it a nominal 5-minute presence so it cannot produce an
      // infinite rate, erring conservative (low rate).
      unitMs += span || 5 * 60 * 1000;
      // Only outcomes inside the window count — the flat u.outcomes counter
      // is unbounded accumulation and would inflate the rate once probe
      // uptime exceeds the window.
      for (const [b, n] of Object.entries(u.buckets || {})) {
        const bt = Number(b) * 5 * 60 * 1000;
        if (bt >= windowStart && bt <= now) outcomes += n;
      }
    }
    const unitHours = unitMs / HOUR;
    const measured = unitHours > 0 ? outcomes / unitHours : null;
    const def = Number(defaults[name]) || null;
    if (measured == null || def == null) {
      out[name] = { rate: null, measured, unit_hours: Math.round(unitHours * 100) / 100, outcomes };
      continue;
    }
    const weight = Math.min(1, unitHours / FULL_TRUST_UNIT_HOURS);
    let blended = weight * measured + (1 - weight) * def;
    blended = Math.max(def * CLAMP_LO, Math.min(def * CLAMP_HI, blended));
    out[name] = {
      rate: Math.round(blended * 100) / 100,
      measured: Math.round(measured * 100) / 100,
      weight: Math.round(weight * 100) / 100,
      unit_hours: Math.round(unitHours * 100) / 100,
      outcomes,
      units: Object.keys(lane.units).length,
    };
  }
  return out;
}
