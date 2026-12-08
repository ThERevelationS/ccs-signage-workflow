#!/usr/bin/env node
// Ohio zoned-township statutory zoning commission verifier.
//   node scripts/permitting-oh-zoning-commission.mjs --plan
//   node scripts/permitting-oh-zoning-commission.mjs --apply [--limit N]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { planZoningCommissionPatch, zonedTownshipKeys, ZONING_COMMISSION_VERIFIER, ORC_519_URL } from './lib/oh-statutory-authority.mjs';
import { mirrorGet, getMirror } from './lib/entity-mirror.mjs';
import { enqueue, outboxDepth } from './lib/outbox.mjs';
import { claim, releaseClaim } from './lib/research-claims.mjs';
import { writeOfficeStateRecord, officeKeyFor } from './lib/verify-office-state.mjs';

const WORKER = 'oh-zoning-commission';
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const PLAN_FILE = '.audit-work/bbs/zoning-commission-plan.json';
const EXTRACTION_FILE = '.audit-work/bbs/oh-township-zoning-v2.json';
const PROMOTIONS_LOG = '.audit-work/verify-promotions.jsonl';
const CASCADE_LOG = '.audit-work/county-cascade.jsonl';
const evFd = fs.openSync(EVENTS_PATH, 'a');
const emit = (e) => { try { fs.writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: WORKER, ...e }) + '\n', { flag: 'a' }); } catch {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const writeBacklogDelay = (ms) => (outboxDepth() >= 2500 ? ms * 3 : outboxDepth() >= 1000 ? ms * 2 : ms);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

const VOLATILE = new Set(['at', 'authority_verified_at', 'verified_at', 'recheck_at', 'na_at', 'retired_at', 'contact_notes']);
const stableJson = (v) => JSON.stringify(v, (k, x) => {
  if (VOLATILE.has(k)) return undefined;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)));
});
const patchHash = (data) => createHash('sha256').update(stableJson(data || null)).digest('hex');

function recordState(loc, office, status, reasons = []) {
  writeOfficeStateRecord(officeKeyFor(loc.id, office), {
    locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: office.id || null, office_name: office.name,
    status, reasons, missing_roles: [], verification_gaps: [], attempts: 0, last_attempt_at: 0, last_at: new Date().toISOString(),
  });
}

function planAll(localities, zonedKeys) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {} };
  for (const loc of localities) {
    counts.total++;
    const plan = planZoningCommissionPatch(loc, zonedKeys, { now: new Date().toISOString() });
    counts.actions[plan.action] = (counts.actions[plan.action] || 0) + 1;
    counts.reasons[plan.reason] = (counts.reasons[plan.reason] || 0) + 1;
    entries.push({
      locality_id: loc.id, name: loc.name, county: loc.county_name,
      action: plan.action, reason: plan.reason, provider_name: plan.provider_name || null,
      tombstoned: (plan.tombstoned || []).map((t) => t.office), tombstoned_count: (plan.tombstoned || []).length,
      archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      validation_errors: plan.validation_errors || [],
      patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, entries };
}

async function applyPlan(zonedKeys, limit = 0) {
  const planned = readJSON(PLAN_FILE, null);
  if (!planned?.entries?.length) throw new Error(`missing ${PLAN_FILE}; run --plan first`);
  const rows = planned.entries.filter((e) => e.action === 'create' || e.action === 'promote_existing');
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, changed: 0, claimed: 0, errors: 0, tombstoned: 0 };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const plan = planZoningCommissionPatch(live, zonedKeys, { now: new Date().toISOString() });
      if (!['create', 'promote_existing'].includes(plan.action) || plan.data?.offices?.length == null || plan.provider_name !== row.provider_name) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, OH — statutory zoning commission`, priority: 2 });
      fs.appendFileSync(PROMOTIONS_LOG, JSON.stringify({
        at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
        office_id: plan.promoted_office.id, office: plan.promoted_office.name, roles: ['zoning'], timing: [], via: ZONING_COMMISSION_VERIFIER,
      }) + '\n');
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: t.roles || ['zoning'], covering_office: plan.provider_name,
          source_url: ORC_519_URL, cascade_tier: 'oh_zoning_commission', evidence: [plan.evidence_quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'covered_elsewhere', ['covered_elsewhere']);
      }
      recordState(live, plan.promoted_office, 'staff_verified');
      stats.applied++;
      stats.tombstoned += (plan.tombstoned || []).length;
      emit({ stage: 'zoning_commission_applied', address: `${live.name}, OH`, ok: true, detail: `${plan.provider_name}; tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'zoning_commission_error', address: `${row.name}, OH`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function main() {
  fs.mkdirSync('.audit-work/bbs', { recursive: true });
  const extraction = readJSON(EXTRACTION_FILE, null);
  if (!extraction) throw new Error(`missing ${EXTRACTION_FILE}`);
  const zonedKeys = zonedTownshipKeys(extraction);
  const mirror = getMirror('localities');
  const localities = (mirror.rows || []).filter((l) => l?.state === 'OH' && !l?.duplicate_of);
  if (APPLY) {
    console.log(JSON.stringify(await applyPlan(zonedKeys, LIMIT), null, 1));
    return;
  }
  const plan = planAll(localities, zonedKeys);
  fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 1));
  console.log(JSON.stringify({ ...plan.counts, zoned_townships: zonedKeys.size, tombstoned_offices: plan.entries.reduce((a, e) => a + e.tombstoned_count, 0), archived_offices: plan.entries.reduce((a, e) => a + e.archived_count, 0), plan_file: PLAN_FILE }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
