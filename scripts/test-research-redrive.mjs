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
  assert.equal(events.some((e) => e.stage === 'research_redrive_admitted'), true);
  const reset = readCooldown('gap-L-old');
  assert.deepEqual(reset.tiers, [1]);
  assert.equal(reset.redrive.campaign, REDRIVE_CAMPAIGN);
  assert.equal(fs.existsSync(path.join(tmp, 'extract-sent', 'L-old.json')), false);
  const state1 = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
  assert.equal(state1.admissions['L-old'].status, 'active');
  assert.equal(state1.admissions['L-old'].extract_reset, true);
  assert.equal(state1.next_admission_at, NOW + 5000);
  const status1 = JSON.parse(fs.readFileSync(path.join(tmp, 'status.json'), 'utf8'));
  assert.equal(status1.admitted, 1);
  assert.equal(status1.active, 1); // admission increments the active count immediately, even though the next scan is what settles it
  assert.equal(status1.scan.eligible, 1);

  // Pass pacing prevents a fleet-wide burst; admission pacing allows at most
  // one reset per interval even when many candidates are eligible.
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
