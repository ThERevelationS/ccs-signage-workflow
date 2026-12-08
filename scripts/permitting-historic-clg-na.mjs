#!/usr/bin/env node
// Historic-review not-applicable resolution from NPS Certified Local Government lists.
//   node scripts/permitting-historic-clg-na.mjs --plan          (writes .audit-work/bbs/historic-na-plan.json)
//   node scripts/permitting-historic-clg-na.mjs --apply [--limit N]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { planHistoricNaPatch, clgKeys, CLG_NA_VERIFIER, NPS_CLG_URL } from './lib/historic-clg-na.mjs';
import { mirrorGet, getMirror } from './lib/entity-mirror.mjs';
import { enqueue, outboxDepth } from './lib/outbox.mjs';
import { claim, releaseClaim } from './lib/research-claims.mjs';
import { writeOfficeStateRecord, officeKeyFor } from './lib/verify-office-state.mjs';

const WORKER = 'historic-clg-na';
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const PLAN_FILE = '.audit-work/bbs/historic-na-plan.json';
const CASCADE_LOG = '.audit-work/county-cascade.jsonl';
const evFd = fs.openSync(EVENTS_PATH, 'a');
const emit = (e) => { try { fs.writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: WORKER, ...e }) + '\n', { flag: 'a' }); } catch {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const writeBacklogDelay = (ms) => {
  const d = outboxDepth();
  return d >= 2500 ? ms * 3 : d >= 1000 ? ms * 2 : ms;
};
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

const VOLATILE_PATCH_KEYS = new Set(['at', 'authority_verified_at', 'verified_at', 'recheck_at', 'na_at', 'retired_at', 'contact_notes']);
const stableJson = (v) => JSON.stringify(v, (k, x) => {
  if (VOLATILE_PATCH_KEYS.has(k)) return undefined;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)));
});
const patchHash = (data) => createHash('sha256').update(stableJson(data || null)).digest('hex');

function loadKeys() {
  const keys = {};
  for (const st of ['oh', 'ky']) {
    keys[st.toUpperCase()] = clgKeys(readJSON(`.audit-work/clg/clg-${st}.json`, []));
  }
  return keys;
}

function recordState(loc, office, status, reasons = []) {
  const key = officeKeyFor(loc.id, office);
  writeOfficeStateRecord(key, {
    locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: office.id || null, office_name: office.name,
    status, reasons, missing_roles: [], verification_gaps: [], attempts: 0, last_attempt_at: 0, last_at: new Date().toISOString(),
  });
}

function planAll(localities, keysByState) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {} };
  for (const loc of localities) {
    counts.total++;
    const keys = keysByState[String(loc.state || '').toUpperCase()];
    const plan = keys ? planHistoricNaPatch(loc, keys, { now: new Date().toISOString() }) : { action: 'skip', reason: 'unsupported_state', tombstoned: [] };
    counts.actions[plan.action] = (counts.actions[plan.action] || 0) + 1;
    counts.reasons[plan.reason] = (counts.reasons[plan.reason] || 0) + 1;
    entries.push({
      locality_id: loc.id, name: loc.name, state: loc.state, county: loc.county_name,
      action: plan.action, reason: plan.reason,
      evidence_offices: plan.evidence_offices || [],
      tombstoned: (plan.tombstoned || []).map((t) => t.office), tombstoned_count: (plan.tombstoned || []).length,
      archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      validation_errors: plan.validation_errors || [],
      patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, entries };
}

async function applyPlan(keysByState, limit = 0) {
  const planned = readJSON(PLAN_FILE, null);
  if (!planned?.entries?.length) throw new Error(`missing ${PLAN_FILE}; run --plan first`);
  const rows = planned.entries.filter((e) => e.action === 'resolve');
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, changed: 0, claimed: 0, errors: 0, tombstoned: 0 };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const keys = keysByState[String(live.state || '').toUpperCase()];
      const plan = planHistoricNaPatch(live, keys, { now: new Date().toISOString() });
      if (plan.action !== 'resolve' || plan.data?.offices == null) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, ${live.state} — historic review N/A (not a CLG)`, priority: 2 });
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: t.roles || ['historic_review'], covering_office: null,
          source_url: plan.evidence_url || NPS_CLG_URL, cascade_tier: 'nps_clg_historic_na', evidence: [plan.evidence_quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'not_applicable', ['not_applicable']);
      }
      stats.applied++;
      stats.tombstoned += (plan.tombstoned || []).length;
      emit({ stage: 'historic_na_applied', address: `${live.name}, ${live.state}`, ok: true, detail: `historic N/A; tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'historic_na_error', address: `${row.name}, ${row.state}`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function main() {
  fs.mkdirSync('.audit-work/bbs', { recursive: true });
  const mirror = getMirror('localities');
  const localities = (mirror.rows || []).filter((l) => (l?.state === 'OH' || l?.state === 'KY') && !l?.duplicate_of);
  const keysByState = loadKeys();
  if (APPLY) {
    const stats = await applyPlan(keysByState, LIMIT);
    console.log(JSON.stringify(stats, null, 1));
    return;
  }
  const plan = planAll(localities, keysByState);
  fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 1));
  console.log(JSON.stringify({ ...plan.counts, tombstoned_offices: plan.entries.reduce((a, e) => a + e.tombstoned_count, 0), archived_offices: plan.entries.reduce((a, e) => a + e.archived_count, 0), plan_file: PLAN_FILE }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
