#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = path.dirname(path.dirname(scriptPath));

if (process.argv[2] === '--child') {
  process.chdir(process.argv[3]);
  process.env.CCS_MIRROR_DIR = path.join(process.cwd(), '.audit-work', 'mirrors');
  process.env.CCS_MIRROR_DB_PATH = path.join(process.env.CCS_MIRROR_DIR, 'mirror.db');
  const entityMirror = await import(new URL('./lib/entity-mirror.mjs', import.meta.url));
  const researcher = await import(new URL('./permitting-local-researcher.mjs', import.meta.url));
  const { putMirror, getMirror, mirrorGet, mirrorIter } = entityMirror;
  const {
    createProfileReader,
    gapTargetScan,
    gapTargetScanWithLookup,
    fulfillCandidates,
    scanFulfillCandidates,
    selectQueueCandidates,
    researchClaimKeys,
    profileResearchWrite,
    queueResearchCloseWrite,
    providerQuoteNamesLocality,
    waitForResearchWork,
  } = researcher;
  let ticks = 0;
  const pause = async (ms) => { assert.equal(ms, 10000); ticks++; };
  await waitForResearchWork('a', () => 'b', pause);
  assert.equal(ticks, 0);
  await waitForResearchWork('a', () => ticks < 2 ? 'a' : 'b', pause);
  assert.equal(ticks, 2);
  ticks = 0;
  await waitForResearchWork('a', () => 'a', pause);
  assert.equal(ticks, 30);

  const township = { jurisdiction_name: 'New Hope Township', jurisdiction_type: 'township' };
  assert.equal(providerQuoteNamesLocality('Permits for New Hope Township, Ohio, are issued here.', township), true);
  assert.equal(providerQuoteNamesLocality('We serve the Township of New Hope.', township), true);
  assert.equal(providerQuoteNamesLocality('We serve the City of New Hope.', { jurisdiction_name: 'City of New Hope', jurisdiction_type: 'city' }), true);
  assert.equal(providerQuoteNamesLocality('We serve Hope County.', township), false);
  assert.equal(providerQuoteNamesLocality('We serve the City of New Hope.', township), false);
  assert.equal(providerQuoteNamesLocality('We serve Oldnew Hope Township.', township), false);
  assert.equal(providerQuoteNamesLocality('We serve the Township of New Hopewell.', township), false);
  assert.equal(providerQuoteNamesLocality('We serve New Hope Township.', { ...township, jurisdiction_type: 'county' }), false);
  assert.equal(providerQuoteNamesLocality('We serve New Hope Township.', { ...township, jurisdiction_name: '' }), false);

  const now = Date.now();
  const localities = [
    { id: 'l1', name: 'Akron', state: 'OH', jurisdiction_profile_id: 'p1', offices: [{ id: 'o1', name: 'Building', contact_phone: '' }] },
    { id: 'l2', name: 'Covington', state: 'KY', jurisdiction_profile_id: 'p2', offices: [{ id: 'o2', name: 'Planning', contact_phone: '' }] },
    { id: 'l3', name: 'Summit County', state: 'OH', jurisdiction_profile_id: 'p3', offices: [{ id: 'o3', name: 'County Building', contact_phone: '' }] },
  ];
  const queue = [
    { id: 'q1', jurisdiction_name: 'Akron', state: 'OH', status: 'not_started', demand_weight: 10 },
    { id: 'q2', jurisdiction_name: 'Covington', state: 'KY', status: 'partial_gaps', demand_weight: 2 },
    { id: 'q3', jurisdiction_name: 'Summit County', state: 'OH', status: 'sources_found', demand_weight: 50 },
  ];
  const profilesOh = [
    { id: 'p1', name: 'Akron City', state: 'OH', type: 'city', website_url: 'https://akron.example', office_research: { roles: [{ role: 'building' }] } },
    { id: 'p3', name: 'Summit County', state: 'OH', type: 'county', website_url: 'https://summit.example' },
  ];
  const profilesKy = [
    { id: 'p2', name: 'Covington', state: 'KY', type: 'city', website_url: 'https://covington.example' },
  ];
  putMirror('localities', localities, { fold: false });
  putMirror('queue', queue, { fold: false });
  putMirror('profiles-oh', profilesOh, { fold: false });
  putMirror('profiles-ky', profilesKy, { fold: false });

  const oldLocalities = getMirror('localities').rows;
  const oldQueue = getMirror('queue').rows;
  const oldProfiles = [...getMirror('profiles-oh.slim').rows, ...getMirror('profiles-ky.slim').rows];
  const reader = createProfileReader();
  const cooldowns = {};
  const officeState = {
    offices: {
      'l1:o1': { locality_id: 'l1', status: 'needs_verification', reasons: ['no_research'], missing_roles: ['building'], attempts: 1 },
      'l2:o2': { locality_id: 'l2', status: 'needs_verification', reasons: ['no_research'], missing_roles: ['zoning'], attempts: 1 },
      'l3:o3': { locality_id: 'l3', status: 'needs_verification', reasons: ['non_permit_body'], missing_roles: ['building'], attempts: 1 },
    },
  };
  const oldGaps = gapTargetScan(officeState, oldLocalities, cooldowns, now);
  const newGaps = gapTargetScanWithLookup(officeState, (id) => mirrorGet('localities', id), cooldowns, now);
  assert.deepEqual(newGaps, oldGaps);

  const oldPending = [...selectQueueCandidates(oldQueue, cooldowns, now)];
  const newPending = [...selectQueueCandidates(mirrorIter('queue', { status: ['not_started', 'partial_gaps'] }, { orderBy: 'demand_weight_desc' }), cooldowns, now, true)];
  assert.deepEqual(newPending, oldPending);
  const oldFulfill = fulfillCandidates(oldLocalities, cooldowns, now);
  const newFulfill = scanFulfillCandidates(mirrorIter('localities'), cooldowns, now).targets;
  assert.deepEqual(newFulfill, oldFulfill);

  const oldProfile = oldProfiles.find((profile) => profile.name.toLowerCase().replace(/\s+(city|village|township|county)$/i, '').trim() === 'akron' && profile.state === 'OH');
  const newProfile = reader.findByJurisdiction('Akron', 'OH');
  assert.deepEqual(newProfile, oldProfile);

  const oldClaims = researchClaimKeys({
    gapTargets: [...oldGaps.targets, ...oldGaps.cooling],
    queueRows: oldPending,
    fulfillTargets: oldFulfill,
    claimed: new Set(['gap-l2', 'q2']),
  });
  const newClaims = researchClaimKeys({
    gapTargets: [...newGaps.targets, ...newGaps.cooling],
    queueRows: newPending,
    fulfillTargets: newFulfill,
    claimed: new Set(['gap-l2', 'q2']),
  });
  assert.deepEqual(newClaims, oldClaims);

  const updatedResearch = { ...oldProfile.office_research, roles: [...oldProfile.office_research.roles, { role: 'zoning' }], researched_at: 'frozen-snapshot' };
  assert.deepEqual(
    profileResearchWrite(oldProfile, oldQueue[0], updatedResearch, 'parity'),
    profileResearchWrite(newProfile, newPending[0], updatedResearch, 'parity'),
  );
  assert.deepEqual(
    queueResearchCloseWrite(oldQueue[0], 2, true, 'Akron, OH'),
    queueResearchCloseWrite(newPending[0], 2, true, 'Akron, OH'),
  );
  console.log('test-local-researcher-mirror-parity: ok');
} else {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ccs-local-researcher-parity-'));
  try {
    const result = spawnSync(process.execPath, [scriptPath, '--child', tempRoot], { cwd: repoRoot, encoding: 'utf8', timeout: 30000 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    process.stdout.write(result.stdout);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}
