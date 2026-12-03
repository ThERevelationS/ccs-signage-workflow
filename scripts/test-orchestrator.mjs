// Pure demand-driven allocator tests. No fleet, filesystem, or network here.
import assert from 'node:assert';
import { auditBacklog, demandTargetFor, orchestrateAllocation } from './lib/orchestrator.mjs';

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const ampleMemory = { availableBytes: 30 * GB, reserveBytes: 5 * GB, commitHeadroomBytes: 30 * GB, fleetRssBytes: 2 * GB, budgetBytes: 28 * GB, scalableRssBytes: 0 };

// Audit depth: unaudited locality backlog and audit-* queue rows overlap, but
// judge/adjudication lanes are separate work and therefore additive.
assert.equal(auditBacklog({ audit_unaudited: 900, audit_lane_queue: 40, judge_queue: 3, adjudicate_queue: 2, other_audit_queue: 1 }), 906);
assert.equal(auditBacklog({ audit_unaudited: 20, audit_lane_queue: 40, judge_queue: 3 }), 43);

// No fixed count caps: deep queues produce demand targets far above the old
// hardcoded 8-session / fixed-instance limits. Memory allocation may still
// constrain the live target, but demand itself is uncapped.
assert.ok(demandTargetFor('extract', 5000, 30) > 20);
assert.ok(demandTargetFor('audit', 5000, 30) > 20);
assert.ok(demandTargetFor('research', 5000, 12) > 20);

// Unknown research probe bootstraps one researcher; a valid zero probe does not.
assert.equal(demandTargetFor('research', null, 12), 8);
assert.equal(demandTargetFor('research', 0, 12), 0);

{
  // Deep backlog + ample memory: ideal allocation is substantial in every
  // lane, and no lane is clamped at the legacy fixed caps.
  const r = orchestrateAllocation({
    now: 100000,
    demand: { research_claimable: 2000, verify_backlog: 6000, extract_queue: 400, audit_unaudited: 1200, judge_queue: 10 },
    memory: ampleMemory,
    currentTargets: { research: 0, verify: 0, extract: 0, audit: 0 },
  });
  assert.ok(r.demandTargets.research > 20, `research demand target ${r.demandTargets.research}`);
  assert.ok(r.demandTargets.extract > 8, `extract demand target ${r.demandTargets.extract}`);
  assert.ok(r.demandTargets.audit > 8, `audit demand target ${r.demandTargets.audit}`);
  assert.equal(r.targets.research, 1); // actuation is paced one unit/tick
  assert.equal(r.targets.verify, 1);
}

{
  // Tight memory: tier zero (research + verifier) receives the scarce bytes;
  // extractor/auditor sessions wait. 2GB envelope fits several small instance
  // units but not the tier-zero desired cost plus session base costs.
  const tight = { availableBytes: 7 * GB, reserveBytes: 5 * GB, commitHeadroomBytes: 20 * GB, fleetRssBytes: 0, budgetBytes: 28 * GB, scalableRssBytes: 0 };
  const r = orchestrateAllocation({
    now: 100000,
    demand: { research_claimable: 2000, verify_backlog: 6000, extract_queue: 1000, audit_unaudited: 2000 },
    memory: tight,
    currentTargets: { research: 0, verify: 0, extract: 0, audit: 0 },
  });
  assert.ok(r.idealTargets.research + r.idealTargets.verify > 0);
  assert.equal(r.idealTargets.extract, 0);
  assert.equal(r.idealTargets.audit, 0);
}

{
  // Valid zero demand retires a lane after the zero hold. Setting zeroSince
  // in the incoming state simulates the hold already having elapsed.
  const now = 10 * 60 * 1000;
  const r = orchestrateAllocation({
    now,
    demand: { research_claimable: 0, verify_backlog: 0, extract_queue: 0, audit_unaudited: 0 },
    memory: ampleMemory,
    currentTargets: { research: 4, verify: 2, extract: 3, audit: 5 },
    state: { zeroSince: { research: 0, verify: 0, extract: 0, audit: 0 }, lastReallocationCullAt: {} },
  });
  assert.deepEqual(r.targets, { research: 0, verify: 0, extract: 0, audit: 0 });
  assert.ok(r.decisions.some((d) => d.type === 'research' && d.action === 'retire'));
}

{
  // Memory reallocation hysteresis: a too-new unit is not culled; after it is
  // old enough one unit is culled and the cooldown is stamped.
  // Fixture sized so the scale-up/commit margins leave room for exactly 4 of
  // 7 desired researchers — reallocation culling must engage. With the
  // unleashed margins (256MB scale-up, 1.25GB commit) 7.5GB free reproduces
  // the constraint the old 1GB/4GB margins had at 8GB.
  const memory = { availableBytes: 7.5 * GB, reserveBytes: 5 * GB, commitHeadroomBytes: 20 * GB, fleetRssBytes: 0, budgetBytes: 28 * GB, scalableRssBytes: 0 };
  const base = { demand: { research_claimable: 300, verify_backlog: 0, extract_queue: 0, audit_unaudited: 0 }, memory, currentTargets: { research: 6, verify: 0, extract: 0, audit: 0 } };
  const young = orchestrateAllocation({ ...base, now: 100000, live: { research: { newestUnitAgeMs: 5 * 60000 } } });
  assert.equal(young.targets.research, 6);
  assert.ok(young.decisions.some((d) => d.action === 'hold-reallocation'));
  const oldEnough = orchestrateAllocation({ ...base, now: 200000, live: { research: { newestUnitAgeMs: 11 * 60000 } } });
  assert.equal(oldEnough.targets.research, 5);
  assert.equal(oldEnough.state.lastReallocationCullAt.research, 200000);
  const cooling = orchestrateAllocation({ ...base, now: 260000, live: { research: { newestUnitAgeMs: 12 * 60000 } }, currentTargets: { research: 5, verify: 0, extract: 0, audit: 0 }, state: oldEnough.state });
  assert.equal(cooling.targets.research, 5);
  assert.ok(cooling.decisions.some((d) => d.action === 'hold-reallocation'));
}

console.log('PASS orchestrator');
