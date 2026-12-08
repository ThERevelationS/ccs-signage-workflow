#!/usr/bin/env node
// Ohio BBS registry building-role verifier.
//   node scripts/permitting-bbs-registry.mjs --plan     (default; writes only .audit-work/bbs/registry-plan.json)
//   node scripts/permitting-bbs-registry.mjs --apply [--limit N]
//   node scripts/permitting-bbs-registry.mjs --refresh  (re-download registry rows)
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { buildRegistryIndex, resolveBuildingProvider, planRegistryPatch, planElectricalPatch, bureauCounties, BBS_LAYER_URL, REGISTRY_VERIFIER } from './lib/oh-bbs-registry.mjs';
import { mirrorGet, getMirror } from './lib/entity-mirror.mjs';
import { enqueue, outboxDepth } from './lib/outbox.mjs';
import { claim, releaseClaim } from './lib/research-claims.mjs';
import { writeOfficeStateRecord, officeKeyFor } from './lib/verify-office-state.mjs';

const WORKER = 'bbs-registry';
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const REFRESH = args.includes('--refresh');
const ELECTRICAL = args.includes('--electrical');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const DATA_FILE = '.audit-work/bbs/jurisdictions.json';
const PLAN_FILE = '.audit-work/bbs/registry-plan.json';
const ELECTRICAL_PLAN_FILE = '.audit-work/bbs/registry-electrical-plan.json';
const MIRROR_FILE = '.audit-work/mirrors/localities.json';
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
// Semantic patch identity for apply-time drift detection: wall-clock stamps
// and note dates are intentionally excluded, while roles/statuses/providers/
// tombstones/archive movement remain part of the hash.
const patchHash = (data) => createHash('sha256').update(stableJson(data || null)).digest('hex');

async function refreshRegistry() {
  const rows = [];
  for (let offset = 0; ; offset += 2000) {
    const u = `${BBS_LAYER_URL}/query?where=${encodeURIComponent('1=1')}&outFields=*&returnGeometry=false&orderByFields=objectid&resultOffset=${offset}&resultRecordCount=2000&f=json`;
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 CCS permit verification' } });
    if (!r.ok) throw new Error(`BBS registry HTTP ${r.status}`);
    const j = await r.json();
    const feats = Array.isArray(j.features) ? j.features : [];
    for (const f of feats) rows.push({ ...(f.attributes || {}) });
    if (feats.length < 2000) break;
  }
  fs.mkdirSync('.audit-work/bbs', { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(rows));
  return rows.length;
}

function loadInputs() {
  const registryRows = readJSON(DATA_FILE, []);
  // Same source apply re-reads (mirrorGet), so plan and apply agree.
  const mirror = getMirror('localities') || readJSON(MIRROR_FILE, { rows: [] });
  const localities = (mirror.rows || []).filter((l) => l?.state === 'OH');
  // The slim profile mirror retains office_research but avoids the multi-minute
  // parse cost of document bodies in the full OH mirror.
  const profiles = getMirror('profiles-oh.slim')?.rows || getMirror('profiles-oh')?.rows || [];
  return { registryRows, localities, profiles };
}

function planAll(localities, index) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {}, bases: {}, provider_types: {}, provider_kinds: {} };
  const bump = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };
  for (const loc of localities) {
    counts.total++;
    const resolution = resolveBuildingProvider(loc, index);
    const plan = planRegistryPatch(loc, resolution, { now: new Date().toISOString() });
    bump(counts.actions, plan.action);
    bump(counts.reasons, plan.reason);
    if (resolution.basis) bump(counts.bases, resolution.basis);
    if (resolution.provider_type) bump(counts.provider_types, resolution.provider_type);
    if (resolution.provider_kind) bump(counts.provider_kinds, resolution.provider_kind);
    entries.push({
      locality_id: loc.id, name: loc.name, county: loc.county_name, jurisdiction_type: loc.jurisdiction_type || null,
      action: plan.action, reason: plan.reason, basis: resolution.basis || null, provider_name: resolution.provider_name || null, provider_type: resolution.provider_type || null, provider_kind: resolution.provider_kind || null,
      tombstoned: (plan.tombstoned || []).map((t) => t.office), tombstoned_count: (plan.tombstoned || []).length, archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      registry_records: (resolution.records || []).map((r) => ({
        politicaldescription: r.politicaldescription, entity: r.entity, countyname: r.countyname, commercial_certified: r.commercial_certified,
        commercial_buildingaddress: r.commercial_buildingaddress, commercial_buildingphone1: r.commercial_buildingphone1, commercial_email: r.commercial_email,
        commercial_buildingofficer: r.commercial_buildingofficer, exceptions: r.exceptions, jurisdictionid: r.jurisdictionid, objectid: r.objectid, last_edited_date: r.last_edited_date,
      })),
      quote: resolution.quote || null, source_url: resolution.source_url || null, patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, entries };
}

function planElectricalAll(localities, bureauSet) {
  const entries = [];
  const counts = { total: 0, actions: {}, reasons: {}, bases: {}, roles: {}, extended_roles: 0 };
  const bump = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };
  for (const loc of localities) {
    counts.total++;
    const plan = planElectricalPatch(loc, { bureauCounties: bureauSet, now: new Date().toISOString() });
    bump(counts.actions, plan.action);
    bump(counts.reasons, plan.reason);
    if (plan.basis) bump(counts.bases, plan.basis);
    for (const role of plan.target_roles || []) {
      bump(counts.roles, role);
      counts.extended_roles++;
    }
    entries.push({
      locality_id: loc.id, name: loc.name, county: loc.county_name, jurisdiction_type: loc.jurisdiction_type || null,
      action: plan.action, reason: plan.reason, basis: plan.basis || null,
      provider_name: plan.promoted_office?.name || null, target_roles: plan.target_roles || [], target_role_count: (plan.target_roles || []).length,
      tombstoned: (plan.tombstoned || []).map((t) => ({ office: t.office, roles: t.roles || [], archived: !!t.archived })),
      tombstoned_count: (plan.tombstoned || []).length, archived_count: (plan.tombstoned || []).filter((t) => t.archived).length,
      validation_errors: plan.validation_errors || [], evidence_url: plan.evidence_url || null,
      patch_hash: plan.data ? patchHash(plan.data) : null,
    });
  }
  return { generated_at: new Date().toISOString(), counts, bureau_counties: [...bureauSet].sort(), entries };
}

function recordState(loc, office, status, reasons = []) {
  const key = officeKeyFor(loc.id, office);
  writeOfficeStateRecord(key, {
    locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: office.id || null, office_name: office.name,
    status, reasons, missing_roles: [], verification_gaps: [], attempts: 0, last_attempt_at: 0, last_at: new Date().toISOString(),
  });
}

async function applyPlan(index, limit = 0) {
  const planned = readJSON(PLAN_FILE, null);
  if (!planned?.entries?.length) throw new Error(`missing ${PLAN_FILE}; run --plan first`);
  const rows = planned.entries.filter((e) => e.action === 'create' || e.action === 'promote_existing');
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, changed: 0, claimed: 0, errors: 0 };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const resolution = resolveBuildingProvider(live, index);
      const plan = planRegistryPatch(live, resolution, { now: new Date().toISOString() });
      // The claimed live row is authoritative: write its fresh plan unless the
      // decision itself (action/provider) moved since planning.
      if (!['create', 'promote_existing'].includes(plan.action) || plan.data?.offices?.length == null || resolution.provider_name !== row.provider_name) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, OH — bbs registry building`, priority: 2 });
      fs.appendFileSync(PROMOTIONS_LOG, JSON.stringify({
        at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
        office_id: plan.promoted_office.id, office: plan.promoted_office.name, roles: ['building'], timing: [], via: REGISTRY_VERIFIER,
      }) + '\n');
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: ['building'], covering_office: resolution.provider_name,
          source_url: resolution.source_url, cascade_tier: 'oh_bbs_registry', evidence: [resolution.quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'covered_elsewhere', ['covered_elsewhere']);
      }
      recordState(live, plan.promoted_office, 'staff_verified');
      stats.applied++;
      emit({ stage: 'bbs_registry_applied', address: `${live.name}, OH`, ok: true, detail: `${resolution.provider_name} (${resolution.basis}); tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'bbs_registry_error', address: `${row.name}, OH`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function applyElectricalPlan(bureauSet, limit = 0) {
  const planned = readJSON(ELECTRICAL_PLAN_FILE, null);
  if (!planned?.entries?.length) throw new Error(`missing ${ELECTRICAL_PLAN_FILE}; run --electrical --plan first`);
  const rows = planned.entries.filter((e) => e.action === 'extend');
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, changed: 0, claimed: 0, errors: 0, roles: 0, tombstoned: 0 };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const plan = planElectricalPatch(live, { bureauCounties: bureauSet, now: new Date().toISOString() });
      // The claimed live row is authoritative: write its fresh plan unless the
      // extension decision itself (provider or target-role set) moved since planning.
      const sameRoles = JSON.stringify(plan.target_roles || []) === JSON.stringify(row.target_roles || []);
      if (plan.action !== 'extend' || plan.data?.offices?.length == null || plan.promoted_office?.name !== row.provider_name || !sameRoles) { stats.changed++; continue; }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: plan.data, mirror: 'localities', note: `${live.name}, OH — bbs registry electrical`, priority: 2 });
      for (const t of plan.tombstoned || []) {
        fs.appendFileSync(CASCADE_LOG, JSON.stringify({
          at: Date.now(), locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`,
          office_id: t.office_id, office: t.office, roles: t.roles || [], covering_office: plan.promoted_office.name,
          source_url: plan.evidence_url, cascade_tier: 'oh_bbs_registry_electrical', evidence: [plan.evidence_quote], archived: !!t.archived,
        }) + '\n');
        recordState(live, { id: t.office_id, name: t.office }, 'covered_elsewhere', ['covered_elsewhere']);
      }
      stats.applied++;
      stats.roles += (plan.target_roles || []).length;
      stats.tombstoned += (plan.tombstoned || []).length;
      emit({ stage: 'bbs_registry_electrical_applied', address: `${live.name}, OH`, ok: true, detail: `${plan.promoted_office.name}: ${(plan.target_roles || []).join('+')}; tombstoned ${(plan.tombstoned || []).length}` });
      await sleep(writeBacklogDelay(900));
    } catch (e) {
      stats.errors++;
      emit({ stage: 'bbs_registry_electrical_error', address: `${row.name}, OH`, ok: false, detail: String(e?.message || e).slice(0, 180) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function main() {
  fs.mkdirSync('.audit-work/bbs', { recursive: true });
  if (REFRESH) {
    const n = await refreshRegistry();
    console.log(`refreshed ${n} BBS registry rows`);
    if (!APPLY && !args.includes('--plan')) return;
  }
  const { registryRows, localities, profiles } = loadInputs();
  if (ELECTRICAL) {
    const bureauSet = bureauCounties(localities, profiles, { officeOnly: true });
    if (APPLY) {
      const stats = await applyElectricalPlan(bureauSet, LIMIT);
      console.log(JSON.stringify(stats, null, 1));
      return;
    }
    const electricalPlan = planElectricalAll(localities, bureauSet);
    fs.writeFileSync(ELECTRICAL_PLAN_FILE, JSON.stringify(electricalPlan, null, 1));
    console.log(JSON.stringify({
      ...electricalPlan.counts,
      bureau_counties: electricalPlan.bureau_counties.length,
      tombstoned_offices: electricalPlan.entries.reduce((a, e) => a + e.tombstoned_count, 0),
      archived_offices: electricalPlan.entries.reduce((a, e) => a + e.archived_count, 0),
      plan_file: ELECTRICAL_PLAN_FILE,
    }, null, 1));
    return;
  }
  if (!registryRows.length) throw new Error(`missing or empty ${DATA_FILE}`);
  const index = buildRegistryIndex(registryRows);
  if (APPLY) {
    const stats = await applyPlan(index, LIMIT);
    console.log(JSON.stringify(stats, null, 1));
    return;
  }
  const plan = planAll(localities, index);
  fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 1));
  console.log(JSON.stringify({ ...plan.counts, tombstoned_offices: plan.entries.reduce((a, e) => a + e.tombstoned_count, 0), archived_offices: plan.entries.reduce((a, e) => a + e.archived_count, 0), plan_file: PLAN_FILE }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
