// Offline KAT for the staged exhausted-locality re-drive campaign.
// Uses a temporary PERMIT_AUDIT_DIR; no mirror, network, or live fleet state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'research-redrive-test-'));
process.env.PERMIT_AUDIT_DIR = tmp; // must precede research-claims/redrive imports
delete process.env.RESEARCH_REDRIVE_INTERVAL_MS;

const claims = await import('./lib/research-claims.mjs');
const redrive = await import('./lib/research-redrive.mjs');
const { gapTargetScan } = await import('./permitting-local-researcher.mjs');
const { writeCooldown, readCooldown, nextTierFor, RESEARCH_GEN, TIER_CD } = claims;
const {
  REDRIVE_CAMPAIGN,
  redriveEligibility,
  redriveResetEntry,
  updateRedriveProgress,
  reconcileRedriveState,
  runResearchRedrivePass,
  countRedriveWaiting,
  emptyRedriveState,
} = redrive;

const NOW = Date.UTC(2026, 11, 2, 15, 0, 0);
const isoAgo = (ms) => new Date(NOW - ms).toISOString();
const loc = (id) => ({ id, name: `Place ${id}`, state: 'OH' });
const detail = (id, { attempts = 5, lastTry = isoAgo(86400e3), recycleActive = 0 } = {}) => ({
  locality_id: id,
  loc: loc(id),
  gap_offices: 2,
  missing_roles: ['sign_permit'],
  reasons: ['no_quote'],
  attempts,
  last_try: lastTry,
  recycle_active: recycleActive,
});
const exhaustedCooldown = (at) => ({ result: 'none', tier: 4, tiers: [1, 2, 3, 4], result_detail: 'no_evidence', exhausted: true, gen: RESEARCH_GEN, at });

try {
  assert.equal(redrive.REDRIVE_INTERVAL_MS, 60000);

  // Explicit empty tier arrays are real tier state, not pre-tier legacy rows.
  assert.equal(nextTierFor({ tiers: [], gen: RESEARCH_GEN }, false, RESEARCH_GEN), 1);
  assert.equal(nextTierFor({ tiers: [1], gen: RESEARCH_GEN }, false, RESEARCH_GEN), 2);

  // Eligibility: oldest last-research first; in-flight boost/recycle/claim and
  // prior campaign admissions are deferred rather than duplicated.
  const scan = {
    targets: [], cooling: [], exhausted: ['L-new', 'L-old', 'L-boost', 'L-recycle', 'L-admitted', 'L-claimed'],
    exhaustedDetail: [
      detail('L-new', { lastTry: isoAgo(3600e3) }),
      detail('L-old', { lastTry: isoAgo(86400e3) }),
      detail('L-boost', { lastTry: isoAgo(90000e3) }),
      detail('L-recycle', { lastTry: isoAgo(100000e3), recycleActive: 1 }),
      detail('L-admitted', { lastTry: isoAgo(110000e3) }),
      detail('L-claimed', { lastTry: isoAgo(120000e3) }),
    ],
  };
  const elig = redriveEligibility(scan, {
    admissions: { 'L-admitted': { status: 'active' } },
    pendingBoostIds: new Set(['L-boost']),
    claimed: new Set(['gap-L-claimed']),
  });
  assert.deepEqual(elig.candidates.map((c) => c.locality_id), ['L-old', 'L-new']);
  assert.equal(elig.counts.deferred_boost, 1);
  assert.equal(elig.counts.deferred_recycling, 1);
  assert.equal(elig.counts.already_admitted, 1);
  assert.equal(elig.counts.claimed, 1);

  // Reset shape: exhaustion proves T1 ran, so re-entry is the deep T2 crawl;
  // the original timestamp preserves normal inter-tier cooldown behavior.
  const cd = exhaustedCooldown(isoAgo(3 * 3600e3));
  const entry = redriveResetEntry(cd, detail('L-old'), { now: NOW });
  assert.deepEqual(entry.tiers, [1]);
  assert.equal(entry.at, cd.at);
  assert.equal(entry.gen, RESEARCH_GEN);
  assert.equal(entry.exhausted, false);
  assert.equal(entry.redrive.campaign, REDRIVE_CAMPAIGN);
  assert.deepEqual(entry.redrive.prior_tiers, [1, 2, 3, 4]);
  assert.equal(nextTierFor(entry, true, RESEARCH_GEN), 2);

  // Full pass: resets cooldown, clears extraction dedupe memory, writes the
  // resumable campaign ledger + small status probe, and emits the admission.
  writeCooldown('gap-L-old', cd);
  fs.mkdirSync(path.join(tmp, 'extract-sent'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'extract-sent', 'L-old.json'), JSON.stringify({ at: NOW - 1, attempts: 1, last_result: 'hit', hashes: [1] }));
  const events = [];
  const one = {
    targets: [], cooling: [], exhausted: ['L-old'], exhaustedDetail: [detail('L-old')],
  };
  const first = runResearchRedrivePass({
    scan: one,
    cooldowns: { 'gap-L-old': cd },
    now: NOW,
    worker: 'test-redrive',
    emit: (e) => events.push(e),
    stateFile: path.join(tmp, 'state.json'),
    statusFile: path.join(tmp, 'status.json'),
    passMs: 1000,
    intervalMs: 5000,
    maxActive: 10,
    force: true,
    pendingBoostRows: [],
  });
  assert.equal(first.ran, true);
  assert.equal(first.admission.ok, true);
  assert.equal(first.admissions.length, 1);
  assert.equal(events.filter((e) => e.stage === 'research_redrive_admitted').length, 1);
  const reset = readCooldown('gap-L-old');
  assert.deepEqual(reset.tiers, [1]);
  assert.equal(reset.redrive.campaign, REDRIVE_CAMPAIGN);
  assert.equal(fs.existsSync(path.join(tmp, 'extract-sent', 'L-old.json')), false);
  const state1 = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
  assert.equal(state1.admissions['L-old'].status, 'active');
  assert.equal(state1.admissions['L-old'].extract_reset, true);
  const status1 = JSON.parse(fs.readFileSync(path.join(tmp, 'status.json'), 'utf8'));
  assert.equal(status1.admitted, 1);
  assert.equal(status1.active, 1); // admission increments the active count immediately, even though the next scan is what settles it
  assert.equal(status1.buffer, 40);
  assert.equal(status1.waiting, 1);
  assert.equal(status1.rate_per_hour, undefined);
  assert.equal(status1.next_admission_at, undefined);
  assert.equal(status1.scan.eligible, 1);

  // Pass pacing prevents a fleet-wide burst; admission volume is controlled
  // by the waiting-work buffer instead of the legacy per-admission interval.
  const paced = runResearchRedrivePass({
    scan: one,
    cooldowns: { 'gap-L-old': readCooldown('gap-L-old') },
    now: NOW + 100,
    worker: 'test-redrive-2',
    stateFile: path.join(tmp, 'state.json'),
    statusFile: path.join(tmp, 'status.json'),
    passMs: 1000,
    intervalMs: 5000,
    pendingBoostRows: [],
  });
  assert.equal(paced.ran, false);
  assert.equal(paced.reason, 'pass_paced');

  // Waiting-work accounting: ready unclaimed targets count; claimed targets
  // are already in progress, and cooling rows are not yet startable work.
  const waitProbe = emptyRedriveState(NOW);
  waitProbe.admissions = {
    W: { at: NOW - 1000, status: 'active' },
    C: { at: NOW - 1000, status: 'active' },
    COOL: { at: NOW - 1000, status: 'active' },
    DONE: { at: NOW - 1000, status: 'complete' },
  };
  assert.equal(countRedriveWaiting(waitProbe, {
    targets: [{ locality_id: 'W' }, { locality_id: 'C' }],
    cooling: [{ locality_id: 'COOL' }],
  }, new Set(['gap-C'])), 1);

  // Buffer fill: one pass admits up to the configured buffer, oldest first,
  // with one summary event rather than one event per locality.
  const bufferIds = ['RB-1', 'RB-2', 'RB-3', 'RB-4'];
  const bufferCooldowns = {};
  for (const [i, id] of bufferIds.entries()) {
    const row = exhaustedCooldown(isoAgo((10 - i) * 3600e3));
    writeCooldown(`gap-${id}`, row);
    bufferCooldowns[`gap-${id}`] = row;
  }
  const bufferScan = {
    targets: [], cooling: [], exhausted: [...bufferIds],
    exhaustedDetail: bufferIds.map((id, i) => detail(id, { lastTry: isoAgo((10 - i) * 3600e3) })),
  };
  const bufferEvents = [];
  const fill = runResearchRedrivePass({
    scan: bufferScan,
    cooldowns: bufferCooldowns,
    now: NOW + 20000,
    worker: 'test-redrive-buffer',
    emit: (e) => bufferEvents.push(e),
    stateFile: path.join(tmp, 'buffer-state.json'),
    statusFile: path.join(tmp, 'buffer-status.json'),
    passMs: 1000,
    buffer: 3,
    maxActive: 10,
    force: true,
    pendingBoostRows: [],
  });
  assert.equal(fill.admissions.length, 3);
  assert.deepEqual(fill.admissions.map((a) => a.candidate.locality_id), ['RB-1', 'RB-2', 'RB-3']);
  assert.equal(fill.waiting, 3);
  assert.equal(fill.status.buffer, 3);
  assert.equal(fill.status.active, 3);
  const admissionEvents = bufferEvents.filter((e) => e.stage === 'research_redrive_admitted');
  assert.equal(admissionEvents.length, 1);
  assert.match(admissionEvents[0].detail, /admitted 3 exhausted localities/);
  assert.match(admissionEvents[0].detail, /Place RB-1, OH; Place RB-2, OH; Place RB-3, OH/);

  // A full ready-and-unclaimed buffer admits nothing. When one of those
  // targets becomes claimed, it no longer counts as waiting and the pass
  // backfills exactly one more.
  const fullScan = {
    targets: ['RB-1', 'RB-2', 'RB-3'].map((locality_id) => ({ locality_id })),
    cooling: [], exhausted: ['RB-4'], exhaustedDetail: [detail('RB-4')],
  };
  const full = runResearchRedrivePass({
    scan: fullScan,
    cooldowns: { 'gap-RB-4': readCooldown('gap-RB-4') },
    now: NOW + 21000,
    worker: 'test-redrive-buffer',
    stateFile: path.join(tmp, 'buffer-state.json'),
    statusFile: path.join(tmp, 'buffer-status.json'),
    passMs: 1000,
    buffer: 3,
    maxActive: 10,
    force: true,
    pendingBoostRows: [],
  });
  assert.equal(full.admissions.length, 0);
  assert.equal(full.hold, 'buffer_full');
  const claimedFill = runResearchRedrivePass({
    scan: fullScan,
    cooldowns: { 'gap-RB-4': readCooldown('gap-RB-4') },
    claimed: new Set(['gap-RB-3']),
    now: NOW + 22000,
    worker: 'test-redrive-buffer',
    stateFile: path.join(tmp, 'buffer-state.json'),
    statusFile: path.join(tmp, 'buffer-status.json'),
    passMs: 1000,
    buffer: 3,
    maxActive: 10,
    force: true,
    pendingBoostRows: [],
  });
  assert.deepEqual(claimedFill.admissions.map((a) => a.candidate.locality_id), ['RB-4']);
  assert.equal(claimedFill.waiting, 3);

  // MAX_ACTIVE remains the overall safety cap below the buffer size.
  const maxIds = ['MA-1', 'MA-2', 'MA-3'];
  const maxCooldowns = {};
  for (const id of maxIds) {
    const row = exhaustedCooldown(isoAgo(86400e3));
    writeCooldown(`gap-${id}`, row);
    maxCooldowns[`gap-${id}`] = row;
  }
  const capped = runResearchRedrivePass({
    scan: { targets: [], cooling: [], exhausted: maxIds, exhaustedDetail: maxIds.map((id) => detail(id)) },
    cooldowns: maxCooldowns,
    now: NOW + 23000,
    worker: 'test-redrive-cap',
    stateFile: path.join(tmp, 'cap-state.json'),
    statusFile: path.join(tmp, 'cap-status.json'),
    passMs: 1000,
    buffer: 3,
    maxActive: 2,
    force: true,
    pendingBoostRows: [],
  });
  assert.equal(capped.admissions.length, 2);
  assert.equal(capped.status.active, 2);
  assert.equal(capped.hold, 'active_cap');

  // Progress settlement: target/cooling/claim means active; disappearing from
  // the scan is a cleared gap, while returning to scan-exhausted is re-exhaustion.
  const st = emptyRedriveState(NOW);
  st.admissions = {
    A: { at: NOW - 1000, status: 'active' },
    B: { at: NOW - 1000, status: 'active' },
    C: { at: NOW - 1000, status: 'active' },
    D: { at: NOW - 1000, status: 'active' },
  };
  const progress = updateRedriveProgress(st, {
    targets: [{ locality_id: 'A' }],
    cooling: [{ locality_id: 'B' }],
    exhausted: ['D'],
    exhaustedDetail: [detail('D')],
  }, new Set(['gap-C']), NOW + 2000);
  assert.equal(progress.active, 3);
  assert.equal(st.admissions.B.status, 'active');
  assert.equal(st.admissions.C.status, 'active');
  assert.equal(st.admissions.A.status, 'active');
  assert.equal(st.admissions.D.outcome, 're_exhausted');
  assert.equal(progress.completed[0].outcome, 're_exhausted');
  const progress2 = updateRedriveProgress(st, { targets: [], cooling: [], exhausted: [], exhaustedDetail: [] }, new Set(), NOW + 3000);
  assert.equal(progress2.completed.some((c) => c.locality_id === 'A' && c.outcome === 'cleared_gap'), true);

  // Production scan integration: an exhausted locality carries redrive detail,
  // admission resets it to tiers [1], and the next ordinary scan admits it as a
  // T2 target immediately when the original attempt is older than TIER_CD.
  const scanLoc = { id: 'L-scan', name: 'Scan Place', state: 'OH', offices: [{ id: 'L-scan-o0', name: 'Office A', authority_roles: ['zoning'] }] };
  const officeState = { offices: { 'L-scan:L-scan-o0': { locality_id: 'L-scan', status: 'needs_verification', reasons: ['no_quote'], missing_roles: ['zoning'], attempts: 6 } } };
  writeCooldown('gap-L-scan', exhaustedCooldown(isoAgo(86400e3)));
  const beforeScan = gapTargetScan(officeState, [scanLoc], { 'gap-L-scan': readCooldown('gap-L-scan') }, NOW);
  assert.deepEqual(beforeScan.exhausted, ['L-scan']);
  assert.equal(beforeScan.exhaustedDetail[0].locality_id, 'L-scan');
  assert.deepEqual(beforeScan.exhaustedDetail[0].missing_roles, ['zoning']);
  const scanPass = runResearchRedrivePass({
    scan: beforeScan,
    cooldowns: { 'gap-L-scan': readCooldown('gap-L-scan') },
    now: NOW + 10000,
    worker: 'test-redrive-scan',
    stateFile: path.join(tmp, 'scan-state.json'),
    statusFile: path.join(tmp, 'scan-status.json'),
    passMs: 1000,
    intervalMs: 5000,
    force: true,
    pendingBoostRows: [],
  });
  assert.equal(scanPass.admission.ok, true);
  const afterScan = gapTargetScan(officeState, [scanLoc], { 'gap-L-scan': readCooldown('gap-L-scan') }, NOW + 10000);
  assert.equal(afterScan.exhausted.length, 0);
  assert.equal(afterScan.targets.length, 1);
  assert.equal(afterScan.targets[0].locality_id, 'L-scan');
  assert.equal(afterScan.targets[0].tier, 2);

  // Crash recovery: a redrive-stamped cooldown is enough to reconstruct the
  // admission in the campaign ledger after a restart.
  const recoveredState = emptyRedriveState(NOW);
  const recovered = reconcileRedriveState(recoveredState, { 'gap-L-crash': reset });
  assert.equal(recovered, 1);
  assert.equal(recoveredState.admissions['L-crash'].recovered, true);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('PASS research-redrive');
