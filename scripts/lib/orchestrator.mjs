// Demand-driven fleet orchestration â€” pure allocation logic, intentionally
// independent of process control so the policy is testable without a fleet.
//
// The controller owns actuation. This module answers three questions:
//   1. how much backlog each scalable lane has (normalized into unit-hours),
//   2. how many units each lane would use without a memory constraint, and
//   3. how the memory envelope is divided when every lane cannot fit.
//
// Memory margins are inputs computed by the controller's existing guard. The
// allocator never overrides pressure culls; it only chooses targets while the
// guard says the margins are clean.
export const ORCHESTRATOR_TICK_MS = 10000;
export const ZERO_DEMAND_HOLD_MS = 2 * 60 * 1000;
export const REALLOCATION_MIN_RUNTIME_MS = 10 * 60 * 1000;
export const REALLOCATION_COOLDOWN_MS = 5 * 60 * 1000;

const GB = 1024 ** 3;
const MB = 1024 ** 2;
// Same cushions as the controller spawn gate. They are part of the total
// envelope here so a target plan cannot consume the hysteresis band in advance.
// Hidden margins on top of the user's own reserve. Owner directive 2026-12-02:
// "it should use whatever it needs" — the reserve_gb setting is the user's
// floor, not these. Scale-up only needs cover for spawn-time measurement lag;
// commit headroom is genuine Windows OOM protection (committed memory, not
// RSS, is what kills processes) so a modest floor stays — everything else was
// invisible capacity the machine had but the fleet refused to use.
export const ALLOCATOR_SCALE_UP_MARGIN_BYTES = 256 * MB;
export const ALLOCATOR_COMMIT_MARGIN_BYTES = 1250 * MB;

export const SCALE_TYPES = {
  research: {
    scalable: 'instances', tier: 0, priority: 100,
    // unknownDesired must be large enough to break the measurement bootstrap
    // deadlock: research-targets.json is written at scan end, and with too
    // few researchers a scan never completes, so the probe never refreshes
    // and the fleet starves itself. 8 researchers complete scans fast enough
    // to restore real demand data; a VALID zero depth still retires the lane.
    demandKey: 'research_claimable', unknownDesired: 8,
    unitRssBytes: 500 * MB, throughputPerHour: 12, horizonHours: 4,
  },
  verify: {
    scalable: 'instances', tier: 0, priority: 90,
    demandKey: 'verify_backlog', unknownDesired: 1,
    // Scan-honest throughput: ONE verifier instance evaluates ~6,500 offices
    // in a ~7-minute full pass (~55k/hour measured; derated here for mirror
    // loads, restarts, and trigger passes). The old 250/hr treated scanning
    // as if it were resolution production and demanded 3-5 parallel instances
    // at a 4k backlog — each 400-600MB of RSS — while measured promotions
    // stayed at zero because verification is evidence-bound, not scan-bound.
    // Parallel instances cannot manufacture missing evidence; the memory is
    // worth more in the research/extraction lanes that produce it.
    unitRssBytes: 320 * MB, throughputPerHour: 20000, horizonHours: 8,
  },
  extract: {
    scalable: 'sessions', tier: 1, priority: 80,
    demandKey: 'extract_queue', unknownDesired: 0,
    unitRssBytes: 400 * MB, baseRssBytes: 150 * MB,
    throughputPerHour: 30, horizonHours: 1,
  },
  audit: {
    scalable: 'sessions', tier: 2, priority: 70,
    demandKey: 'audit_backlog', unknownDesired: 0,
    unitRssBytes: 400 * MB, baseRssBytes: 250 * MB,
    throughputPerHour: 30, horizonHours: 4,
  },
};
export const SCALE_TYPE_NAMES = Object.keys(SCALE_TYPES);

const positiveNumber = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const nonNegativeNumber = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
const units = (v) => Math.max(0, Math.floor(Number(v) || 0));

// The audit lane has two backlog measurements: locality records not yet
// audited (the feeder backlog) and concrete file-queue units (judge, audit,
// adjudication). Audit-queue audit-* rows are usually the same unaudited
// localities, so take the larger of those two rather than adding them; the
// judge/adjudication lanes are separate work and do add.
export function auditBacklog(demand = {}) {
  const unaudited = nonNegativeNumber(demand.audit_unaudited) ?? 0;
  const auditLane = nonNegativeNumber(demand.audit_lane_queue) ?? 0;
  const judge = nonNegativeNumber(demand.judge_queue) ?? 0;
  const adjudicate = nonNegativeNumber(demand.adjudicate_queue) ?? 0;
  const other = nonNegativeNumber(demand.other_audit_queue) ?? 0;
  return Math.max(unaudited, auditLane) + judge + adjudicate + other;
}

export function demandDepth(type, demand = {}) {
  const cfg = SCALE_TYPES[type];
  if (!cfg) return null;
  if (type === 'audit') return auditBacklog(demand);
  const raw = demand[cfg.demandKey];
  // null/undefined means the probe is stale or unknown — NOT a valid zero.
  // Number(null) coerces to 0, so nonNegativeNumber alone cannot tell the
  // difference; a valid zero retires the lane via the zero-demand hold.
  if (raw == null) return null;
  return nonNegativeNumber(raw);
}

export function throughputFor(type, throughput = {}) {
  return positiveNumber(throughput[type]) || SCALE_TYPES[type].throughputPerHour;
}

// Convert queue depth to an unconstrained unit target. Depth / throughput is
// the backlog in unit-hours; dividing by the lane's target completion horizon
// gives the parallelism needed to drain inside that horizon. There is no lane
// count ceiling here â€” memory is the only automatic limiter.
export function demandTargetFor(type, depth, throughputPerHour = null) {
  const cfg = SCALE_TYPES[type];
  if (!cfg) return 0;
  if (depth == null) return cfg.unknownDesired;
  if (depth <= 0) return 0;
  const rate = positiveNumber(throughputPerHour) || cfg.throughputPerHour;
  return Math.max(1, Math.ceil((depth / rate) / cfg.horizonHours));
}

export function unitRssBytesFor(type, live = {}) {
  return positiveNumber(live?.unitRssBytes) || SCALE_TYPES[type].unitRssBytes;
}
export function baseRssBytesFor(type, live = {}) {
  return positiveNumber(live?.baseRssBytes) || SCALE_TYPES[type].baseRssBytes || 0;
}
export function targetCostBytes(type, target, live = {}) {
  const n = units(target);
  if (!n) return 0;
  const marginal = unitRssBytesFor(type, live);
  if (SCALE_TYPES[type].scalable === 'sessions') return baseRssBytesFor(type, live) + n * marginal;
  return n * marginal;
}
export function marginalCostBytes(type, currentTarget, live = {}) {
  return targetCostBytes(type, units(currentTarget) + 1, live) - targetCostBytes(type, units(currentTarget), live);
}

// Total bytes the scalable lanes may occupy while preserving the same margins
// the spawn gate uses. Current scalable RSS is added back because the result
// is an envelope for OLD+NEW scalable units, not merely spare bytes.
export function scalableCapacityBytes({ availableBytes, reserveBytes, commitHeadroomBytes = null, fleetRssBytes = 0, budgetBytes, scalableRssBytes = 0 }) {
  if (!Number.isFinite(availableBytes) || !Number.isFinite(reserveBytes) || !Number.isFinite(budgetBytes)) return 0;
  const current = Math.max(0, Number(scalableRssBytes) || 0);
  const availableEnvelope = availableBytes - reserveBytes - ALLOCATOR_SCALE_UP_MARGIN_BYTES + current;
  const commitEnvelope = commitHeadroomBytes == null ? Infinity : commitHeadroomBytes - ALLOCATOR_COMMIT_MARGIN_BYTES + current;
  const budgetEnvelope = budgetBytes - fleetRssBytes + current;
  return Math.max(0, Math.min(availableEnvelope, commitEnvelope, budgetEnvelope));
}

function tieredTypes() {
  const tiers = new Map();
  for (const [type, cfg] of Object.entries(SCALE_TYPES)) {
    if (!tiers.has(cfg.tier)) tiers.set(cfg.tier, []);
    tiers.get(cfg.tier).push(type);
  }
  return [...tiers.entries()].sort((a, b) => a[0] - b[0])
    .map(([tier, types]) => ({ tier, types: types.sort((a, b) => SCALE_TYPES[b].priority - SCALE_TYPES[a].priority) }));
}

// Competitive memory allocation. Tiers implement the pipeline policy:
// researchers+verifier first, extractor next, auditor last. Within a tier the
// next unit goes to the largest remaining normalized backlog per marginal GB,
// with diminishing returns (severity / already-assigned units) so one deep
// lane does not mechanically take every unit of its tier.
export function allocateCompetitive({ demandUnits = {}, unitHours = {}, memory = {}, live = {} } = {}) {
  const capacityBytes = scalableCapacityBytes(memory);
  const desired = Object.fromEntries(SCALE_TYPE_NAMES.map((type) => [type, units(demandUnits[type])]));
  const desiredCost = SCALE_TYPE_NAMES.reduce((sum, type) => sum + targetCostBytes(type, desired[type], live[type]), 0);
  if (desiredCost <= capacityBytes) {
    return { targets: desired, capacityBytes, desiredCostBytes: desiredCost, allocatedCostBytes: desiredCost, ample: true };
  }
  const targets = Object.fromEntries(SCALE_TYPE_NAMES.map((type) => [type, 0]));
  let remaining = capacityBytes;
  for (const { types } of tieredTypes()) {
    for (;;) {
      let best = null;
      for (const type of types) {
        if (targets[type] >= desired[type]) continue;
        const marginal = marginalCostBytes(type, targets[type], live[type]);
        if (marginal <= 0 || marginal > remaining) continue;
        const severity = Math.max(0.001, Number(unitHours[type]) || desired[type] || 0.001);
        const diminishing = severity / (targets[type] + 1);
        const score = (diminishing * SCALE_TYPES[type].priority) / (marginal / GB);
        if (!best || score > best.score || (score === best.score && SCALE_TYPES[type].priority > SCALE_TYPES[best.type].priority)) {
          best = { type, marginal, score };
        }
      }
      if (!best) break;
      targets[best.type] += 1;
      remaining -= best.marginal;
    }
  }
  const allocatedCostBytes = SCALE_TYPE_NAMES.reduce((sum, type) => sum + targetCostBytes(type, targets[type], live[type]), 0);
  return { targets, capacityBytes, desiredCostBytes: desiredCost, allocatedCostBytes, ample: false };
}

const cloneHysteresis = (state = {}) => ({
  zeroSince: { ...(state.zeroSince || {}) },
  lastReallocationCullAt: { ...(state.lastReallocationCullAt || {}) },
});

// Full target decision: demand â†’ unconstrained units â†’ competitive memory
// allocation â†’ anti-flap hysteresis. `manual` values replace demand-derived
// desired units but still compete inside the memory envelope, because the
// guard's memory margins are supreme even over a pinned count.
export function orchestrateAllocation({
  now = Date.now(),
  demand = {},
  throughput = {},
  memory = {},
  live = {},
  currentTargets = {},
  manual = {},
  enabled = {},
  state = {},
  zeroDemandHoldMs = ZERO_DEMAND_HOLD_MS,
  reallocationMinRuntimeMs = REALLOCATION_MIN_RUNTIME_MS,
  reallocationCooldownMs = REALLOCATION_COOLDOWN_MS,
} = {}) {
  const nextState = cloneHysteresis(state);
  const depths = {};
  const rates = {};
  const unitHours = {};
  const demandUnits = {};
  for (const type of SCALE_TYPE_NAMES) {
    depths[type] = enabled[type] === false ? 0 : demandDepth(type, demand);
    rates[type] = throughputFor(type, throughput);
    unitHours[type] = depths[type] == null ? 0 : depths[type] / rates[type];
    const manualUnits = manual[type] == null ? null : units(manual[type]);
    demandUnits[type] = enabled[type] === false ? 0 : (manualUnits ?? demandTargetFor(type, depths[type], rates[type]));
    if (manualUnits != null) unitHours[type] = Math.max(unitHours[type], demandUnits[type] * SCALE_TYPES[type].horizonHours);
  }
  const competitive = allocateCompetitive({ demandUnits, unitHours, memory, live });
  const targets = {};
  const decisions = [];
  for (const type of SCALE_TYPE_NAMES) {
    const ideal = units(competitive.targets[type]);
    const wanted = units(demandUnits[type]);
    const current = units(currentTargets[type]);
    const depth = depths[type];
    const isManual = manual[type] != null;
    let target = current;
    let action = 'hold';
    let reason = 'ideal unchanged';

    if (depth != null && depth <= 0 && !isManual) {
      if (nextState.zeroSince[type] == null) nextState.zeroSince[type] = now;
      const zeroFor = now - nextState.zeroSince[type];
      if (current === 0 || zeroFor >= zeroDemandHoldMs) {
        target = 0;
        action = target === current ? 'hold' : 'retire';
        reason = `demand zero for ${Math.round(zeroFor / 1000)}s`;
      } else {
        target = current;
        action = 'hold-zero';
        reason = `demand zero; draining after ${Math.round((zeroDemandHoldMs - zeroFor) / 1000)}s`;
      }
    } else if (isManual) {
      target = ideal;
      action = target > current ? 'grow-manual' : target < current ? 'shrink-manual' : 'hold';
      reason = 'manual target';
      delete nextState.zeroSince[type];
    } else if (ideal > current) {
      // One target unit per orchestrator tick. Process spawn pacing still
      // applies underneath, so this never becomes a thundering herd.
      target = current + 1;
      action = 'grow';
      reason = ideal > wanted ? `memory-limited toward ${ideal}` : `demand target ${wanted}`;
      delete nextState.zeroSince[type];
    } else if (ideal < current) {
      const demandReduced = wanted < current;
      if (!demandReduced) {
        const newestAgeMs = positiveNumber(live[type]?.newestUnitAgeMs) ?? Infinity;
        const lastCull = Number(nextState.lastReallocationCullAt[type] || 0);
        if (newestAgeMs < reallocationMinRuntimeMs) {
          target = current;
          action = 'hold-reallocation';
          reason = `newest unit is ${Math.round(newestAgeMs / 60000)}min old (<${Math.round(reallocationMinRuntimeMs / 60000)}min)`;
        } else if (lastCull && now - lastCull < reallocationCooldownMs) {
          target = current;
          action = 'hold-reallocation';
          reason = `reallocation cooldown ${Math.round((reallocationCooldownMs - (now - lastCull)) / 1000)}s left`;
        } else {
          target = Math.max(ideal, current - 1);
          nextState.lastReallocationCullAt[type] = now;
          action = 'reallocate-cull';
          reason = `memory reallocation ideal ${ideal}`;
        }
      } else {
        // Backlog-driven downscale drains one unit per tick; when the lane
        // reaches zero demand the zero-hold above retires the rest at once.
        target = Math.max(ideal, current - 1);
        action = 'shrink-demand';
        reason = `demand target ${wanted}, memory ideal ${ideal}`;
      }
      delete nextState.zeroSince[type];
    } else {
      target = ideal;
      delete nextState.zeroSince[type];
    }

    if (ideal < wanted && target >= current) {
      decisions.push({ type, action: 'capacity-limited', wanted, ideal, target, depth, severity: Math.round(unitHours[type] * 100) / 100 });
    }
    if (action !== 'hold' || target !== current) decisions.push({ type, action, wanted, ideal, target, previous: current, depth, reason, severity: Math.round(unitHours[type] * 100) / 100 });
    targets[type] = target;
  }
  return {
    at: now,
    targets,
    idealTargets: competitive.targets,
    demandTargets: demandUnits,
    demandDepths: depths,
    throughputPerHour: rates,
    unitHours,
    capacityBytes: competitive.capacityBytes,
    desiredCostBytes: competitive.desiredCostBytes,
    allocatedCostBytes: competitive.allocatedCostBytes,
    ample: competitive.ample,
    decisions,
    state: nextState,
  };
}
