#!/usr/bin/env node
// Ohio statutory right-of-way authority verifier.
//   node scripts/permitting-statutory-row.mjs --plan   (writes only .audit-work/bbs/statutory-row-plan.json)
//   node scripts/permitting-statutory-row.mjs --apply [--limit N]
//   node scripts/permitting-statutory-row.mjs --zoning --plan|--apply [--limit N]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { planRowPatch, planZoningNaPatch, noZoningTownshipKeys, STATUTORY_ROW_VERIFIER, ZONING_MAP_VERIFIER, ZONING_MAP_URL } from './lib/oh-statutory-authority.mjs';
import { mirrorGet, getMirror } from './lib/entity-mirror.mjs';
import { enqueue, outboxDepth } from './lib/outbox.mjs';
import { claim, releaseClaim } from './lib/research-claims.mjs';
import { writeOfficeStateRecord, officeKeyFor } from './lib/verify-office-state.mjs';

const WORKER = 'statutory-row';
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const ZONING = args.includes('--zoning');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const MIRROR_FILE = '.audit-work/mirrors/localities.json';
const ZONING_EXTRACTION = '.audit-work/bbs/oh-township-zoning-v2.json';
const PLAN_FILE = '.audit-work/bbs/statutory-row-plan.json';
const ZONING_PLAN_FILE = '.audit-work/bbs/zoning-na-plan.json';
const PROMOTIONS_LOG = '.audit-work/verify-promotions.jsonl';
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

function planAll(localities) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {}, bases: {} };
  const bump = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };
  for (const loc of localities) {
    counts.total++;
    const plan = planRowPatch(loc, { now: new Date().toISOString() });
    bump(counts.actions, plan.action);
    bump(counts.reasons, plan.reason);
    if (plan.resolution?.basis) bump(counts.bases, plan.resolution.basis);
    entries.push({
      locality_id: loc.id, name: loc.name, county: loc.county_name, jurisdiction_type: loc.jurisdiction_type || null,
      action: plan.action, reason: plan.reason, basis: plan.resolution?.basis || null,
      provider_name: plan.resolution?.provider_name || null,
      tombstoned: (plan.tombstoned || []).map((t) => t.office), tombstoned_count: (plan.tombstoned || []).length,
      archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      validation_errors: plan.validation_errors || [],
      quote: plan.resolution?.quote || null, source_url: plan.resolution?.source_url || null,
      patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, entries };
}

function recordState(loc, office, status, reasons = []) {
  const key = officeKeyFor(loc.id, office);
  writeOfficeStateRecord(key, {
    locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: office.id || null, office_name: office.name,
    status, reasons, missing_roles: [], verification_gaps: [], attempts: 0, last_attempt_at: 0, last_at: new Date().toISOString(),
  });
}

function planZoningAll(localities, noZoningKeys) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {} };
  const bump = (k) => { counts.reasons[k] = (counts.reasons[k] || 0) + 1; };
  for (const loc of localities) {
    counts.total++;
    const plan = planZoningNaPatch(loc, noZoningKeys, { now: new Date().toISOString() });
    counts.actions[plan.action] = (counts.actions[plan.action] || 0) + 1;
    bump(plan.reason);
    entries.push({
      locality_id: loc.id, name: loc.name, county: loc.county_name,
      action: plan.action, reason: plan.reason,
      tombstoned: (plan.tombstoned || []).map((t) => t.office), tombstoned_count: (plan.tombstoned || []).length,
      archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      validation_errors: plan.validation_errors || [],
      patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, entries };
}

async function applyZoningPlan(noZoningKeys, limit = 0) {
  const planned = readJSON(ZONING_PLAN_FILE, null);
  if (!planned?.entries?.length) throw new Error(`missing ${ZONING_PLAN_FILE}; run --zoning --plan first`);
  const rows = planned.entries.filter((e) => e.action === 'resolve');
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, changed: 0, claimed: 0, errors: 0, tombstoned: 0 };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const plan = planZoningNaPatch(live, noZoningKeys, { now: new Date().toISOString() });
      if (plan.action !== 'resolve' || plan.data?.offices == null) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, OH — zoning N/A (unzoned township)`, priority: 2 });
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: t.roles || ['zoning'], covering_office: null,
          source_url: ZONING_MAP_URL, cascade_tier: 'oh_zoning_map_na', evidence: [plan.evidence_quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'not_applicable', ['not_applicable']);
      }
      stats.applied++;
      stats.tombstoned += (plan.tombstoned || []).length;
      emit({ stage: 'zoning_na_applied', address: `${live.name}, OH`, ok: true, detail: `zoning N/A; tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'zoning_na_error', address: `${row.name}, OH`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function applyPlan(limit = 0) {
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
      const plan = planRowPatch(live, { now: new Date().toISOString() });
      // The claimed live row is authoritative: write its fresh plan unless the
      // decision itself (action/provider) moved since planning.
      if (!['create', 'promote_existing'].includes(plan.action) || plan.data?.offices?.length == null || plan.resolution.provider_name !== row.provider_name) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, ${live.state} — statutory right-of-way`, priority: 2 });
      fs.appendFileSync(PROMOTIONS_LOG, JSON.stringify({
        at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
        office_id: plan.promoted_office.id, office: plan.promoted_office.name, roles: ['right_of_way'], timing: [], via: plan.promoted_office.authority_verified_by || STATUTORY_ROW_VERIFIER,
      }) + '\n');
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: ['right_of_way'], covering_office: plan.resolution.provider_name,
          source_url: plan.resolution.source_url, cascade_tier: 'oh_statutory_row', evidence: [plan.resolution.quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'covered_elsewhere', ['covered_elsewhere']);
      }
      recordState(live, plan.promoted_office, 'staff_verified');
      stats.applied++;
      stats.tombstoned += (plan.tombstoned || []).length;
      emit({ stage: 'statutory_row_applied', address: `${live.name}, ${live.state}`, ok: true, detail: `${plan.resolution.provider_name} (${plan.resolution.basis}); tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'statutory_row_error', address: `${row.name}, OH`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function main() {
  fs.mkdirSync('.audit-work/bbs', { recursive: true });
  const mirror = getMirror('localities') || readJSON(MIRROR_FILE, { rows: [] });
  const localities = (mirror.rows || []).filter((l) => (l?.state === 'OH' || l?.state === 'KY') && !l?.duplicate_of);
  if (ZONING) {
    const extraction = readJSON(ZONING_EXTRACTION, null);
    if (!extraction) throw new Error(`missing ${ZONING_EXTRACTION}; run extract-zoning-map.mjs first`);
    const noZoningKeys = noZoningTownshipKeys(extraction);
    if (APPLY) {
      const stats = await applyZoningPlan(noZoningKeys, LIMIT);
      console.log(JSON.stringify(stats, null, 1));
      return;
    }
    const plan = planZoningAll(localities, noZoningKeys);
    fs.writeFileSync(ZONING_PLAN_FILE, JSON.stringify(plan, null, 1));
    console.log(JSON.stringify({ ...plan.counts, no_zoning_townships: noZoningKeys.size, tombstoned_offices: plan.entries.reduce((a, e) => a + e.tombstoned_count, 0), archived_offices: plan.entries.reduce((a, e) => a + e.archived_count, 0), plan_file: ZONING_PLAN_FILE }, null, 1));
    return;
  }
  if (APPLY) {
    const stats = await applyPlan(LIMIT);
    console.log(JSON.stringify(stats, null, 1));
    return;
  }
  const plan = planAll(localities);
  fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 1));
  console.log(JSON.stringify({ ...plan.counts, tombstoned_offices: plan.entries.reduce((a, e) => a + e.tombstoned_count, 0), archived_offices: plan.entries.reduce((a, e) => a + e.archived_count, 0), plan_file: PLAN_FILE }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
