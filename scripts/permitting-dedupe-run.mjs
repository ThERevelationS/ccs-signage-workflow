#!/usr/bin/env node
// Dedupe executor — applies .audit-work/dedupe-plan.json to live data.
// DRY-RUN by default; pass --apply to write. Resumable via
// .audit-work/dedupe-run-state.json (completed group keys + failures).
//
// Correctness model: work is processed in chunks — a set of groups whose
// writes are collected, fully flushed and confirmed BEFORE the groups are
// marked done. A crash mid-chunk simply re-processes those groups on resume;
// all writes are idempotent (tombstones check existing state, fills only
// write into still-empty fields because unionFill is recomputed live).
//
// Rules of engagement (DATA_INTEGRITY_MASTERPLAN): never delete; every record
// re-read live immediately before its write is composed; staff_verified never
// overwritten; ~85 rec/min sustained write pace (fleet stopped, but the live
// site shares the 140/min entity_update budget).
//
// Tombstones: profiles get verification_status:'duplicate' + notes marker
// "duplicate_of=<canonical-id>" (the duplicate_of FIELD cannot stick on
// JurisdictionProfile — the platform drops undeclared fields on write for
// that entity, verified empirically 2026-12-04). Localities get
// duplicate_of:<winner> (round-trips fine on PermitLocality).
import { EVENTS_PATH } from './lib/events-path.mjs';
import { readFileSync, writeFileSync, openSync, existsSync } from 'node:fs';
import { permitCreds } from './lib/permit-creds.mjs';
import { mirrorApply } from './lib/entity-mirror.mjs';
import { unionFill, mergeLocality, localityMergeBlockers } from './lib/dedupe-merge.mjs';

const APPLY = process.argv.includes('--apply');
const limitFlag = process.argv.indexOf('--limit');
const LIMIT = limitFlag > -1 ? Number(process.argv[limitFlag + 1]) : 0;
const phaseFlag = process.argv.indexOf('--phase');
const PHASE = phaseFlag > -1 ? process.argv[phaseFlag + 1] : 'all';

const FN = 'https://base44.app/api/apps/68dfcc5e57bbbc35387da97c/functions';
const PLAN_PATH = '.audit-work/dedupe-plan.json';
const STATE_PATH = '.audit-work/dedupe-run-state.json';
const REPORT_PATH = '.audit-work/dedupe-final-report.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evFd = openSync(EVENTS_PATH, 'a');
const emit = (e) => { try { writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: 'dedupe', ...e }) + '\n', { flag: 'a' }); } catch {} };
const TOMBSTONE_DAY = '2026-12-04';

// ── http ──
let token = null;
async function login() {
  for (let i = 0; i < 6; i++) {
    const t = await fetch(`${FN}/verifyLogin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: permitCreds().user, password: permitCreds().pass }) }).then((r) => r.json()).catch(() => null);
    if (t?.token) { token = t.token; return true; }
    await sleep(3000 + i * 2000);
  }
  throw new Error('login failed');
}
async function call(fn, body, retried = false) {
  const res = await fetch(`${FN}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_token: token, ...body }) })
    .then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }))
    .catch((e) => ({ status: 0, json: { error: String(e?.message || e) } }));
  if ((res.status === 401 || /auth/i.test(String(res.json?.error || ''))) && !retried) {
    await login();
    return call(fn, body, true);
  }
  return res.json;
}
const readOne = (entity, id) => call('staffDataRead', { entity, id, cursor: `dd${Date.now()}${Math.random().toString(36).slice(2, 7)}` }).then((r) => r?.item || null);

const stats = { reads: 0, writes: 0, failed_writes: 0, groups_done: 0 };
const failures = [];
const BATCH = 50;
const SPACING_MS = 35000;
let lastInvokeStart = 0;

// flush a batch (≤BATCH) of writes; returns per-write results with payloads attached
async function flushWrites(batch, label) {
  if (!batch.length) return [];
  if (!APPLY) return batch.map((w, i) => ({ ...w, i, ok: true, dry: true }));
  const wait = Math.max(0, SPACING_MS - (Date.now() - lastInvokeStart));
  if (wait) await sleep(wait);
  lastInvokeStart = Date.now();
  const res = await call('staffEntityBulkWrite', { writes: batch.map((w) => w.payload) });
  const arr = Array.isArray(res) ? res : (res?.results || []);
  const out = batch.map((w, i) => {
    const r = arr.find((x) => x?.i === i) || {};
    return { ...w, i, ok: !!r.ok, error: r.error || null };
  });
  const allFailed = out.every((x) => !x.ok);
  if (allFailed && out.length > 2) throw new Error(`systemic write failure — entire ${label} batch failed: ${out[0]?.error}`);
  return out;
}

// flush a chunk's full write list in BATCH-sized pieces; mirror-warm confirmed rows
async function flushChunk(writes, label) {
  const confirmed = [], failed = [];
  for (let i = 0; i < writes.length; i += BATCH) {
    const piece = writes.slice(i, i + BATCH);
    const results = await flushWrites(piece, label);
    for (const r of results) {
      if (r.ok) {
        confirmed.push(r);
        if (!r.dry) {
          stats.writes++;
          if (r.mirror) mirrorApply(r.mirror, { id: r.payload.id, ...r.payload.data });
        }
      } else {
        failed.push(r);
        stats.failed_writes++;
        failures.push({ payload: r.payload, mirror: r.mirror, tag: r.tag, error: r.error });
      }
    }
    emit({ stage: 'dedupe_batch', ok: true, detail: `${label} — ${results.filter((x) => x.ok).length}/${results.length} writes confirmed` });
  }
  return { confirmed, failed };
}

const state = existsSync(STATE_PATH)
  ? JSON.parse(readFileSync(STATE_PATH, 'utf8'))
  : { done_profiles: [], done_localities: [], done_repoints: [], skipped: [], failures: [], started_at: new Date().toISOString() };
const saveState = () => { if (APPLY) writeFileSync(STATE_PATH, JSON.stringify(state, null, 1)); };
const plan = JSON.parse(readFileSync(PLAN_PATH, 'utf8'));
const isTombstoned = (r) => ['duplicate', 'superseded_duplicate'].includes(String(r?.verification_status || '').toLowerCase());

async function readMembers(entity, ids) {
  const live = new Map();
  let missing = 0;
  for (const id of ids) {
    const row = await readOne(entity, id);
    stats.reads++;
    if (row?.id) live.set(id, row); else missing++;
    await sleep(120);
  }
  return { live, missing };
}

// ── profiles ──
async function runProfiles() {
  const groups = plan.profiles.filter((p) => !state.done_profiles.includes(p.key));
  const todo = (LIMIT ? groups.slice(0, LIMIT) : groups);
  console.log(`profiles: ${todo.length} groups queued (${state.done_profiles.length} done)`);
  // chunk: accumulate groups until ~45 pending writes, then flush everything
  let chunk = [];
  let chunkWriteEstimate = 0;
  const processChunk = async () => {
    if (!chunk.length) return;
    const writes = [];
    const chunkKeys = [];
    for (const { g, live } of chunk) {
      const canonical = live.get(g.canonical_id);
      if (!canonical || isTombstoned(canonical)) {
        state.skipped.push({ key: g.key, why: 'canonical missing or itself tombstoned live — needs re-plan' });
        continue;
      }
      const losers = g.losers.map((l) => live.get(l.id)).filter((r) => r && !isTombstoned(r));
      const { fill } = unionFill(canonical, losers);
      const before = writes.length;
      if (Object.keys(fill).length) {
        writes.push({ payload: { entity: 'JurisdictionProfile', op: 'update', id: canonical.id, data: fill }, mirror: `profiles-${String(canonical.state || g.state || '').toLowerCase()}`, tag: `fill ${g.key}` });
      }
      for (const loser of losers) {
        const tomb = `[dedupe ${TOMBSTONE_DAY}] duplicate_of=${canonical.id} — merged into canonical "${canonical.name}", not deleted`;
        const curNotes = String(loser.notes || '');
        if (curNotes.includes(`duplicate_of=${canonical.id}`)) continue;
        const notes = curNotes.trim() ? `${curNotes.trim()}\n${tomb}` : tomb;
        writes.push({ payload: { entity: 'JurisdictionProfile', op: 'update', id: loser.id, data: { verification_status: 'duplicate', notes } }, mirror: `profiles-${String(loser.state || g.state || '').toLowerCase()}`, tag: `tombstone ${g.key}` });
      }
      chunkKeys.push({ key: g.key, writes: writes.length - before });
    }
    const { confirmed, failed } = await flushChunk(writes, 'profiles');
    // a group is done when none of its writes failed (failures are retried at end-of-run;
    // groups with failures stay out of done so resume reprocesses them if needed)
    for (const ck of chunkKeys) {
      const groupWritesFailed = failed.filter((f) => f.tag?.endsWith(ck.key)).length;
      if (!groupWritesFailed) { state.done_profiles.push(ck.key); stats.groups_done++; }
    }
    emit({ stage: 'dedupe_chunk', ok: true, detail: `profiles chunk — ${confirmed.length} writes confirmed, ${failed.length} failed`, groups: chunkKeys.length });
    chunk = [];
    chunkWriteEstimate = 0;
    saveState();
  };
  let n = 0;
  for (const g of todo) {
    n++;
    const ids = [g.canonical_id, ...g.losers.map((l) => l.id)];
    const { live, missing } = await readMembers('JurisdictionProfile', ids);
    if (missing) { state.skipped.push({ key: g.key, why: `${missing} member(s) unreadable live` }); continue; }
    chunk.push({ g, live });
    chunkWriteEstimate += 1 + g.losers.length;
    if (chunkWriteEstimate >= 45) {
      await processChunk();
      console.log(`  progress: ${n}/${todo.length} groups read · ${state.done_profiles.length} done · ${stats.writes} writes · ${stats.reads} reads`);
    }
  }
  await processChunk();
  saveState();
  console.log(`profiles phase complete — done_total ${state.done_profiles.length}`);
}

// ── localities ──
async function runLocalities() {
  const groups = plan.localities.filter((p) => !state.done_localities.includes(p.key));
  const todo = (LIMIT ? groups.slice(0, LIMIT) : groups);
  console.log(`localities: ${todo.length} groups queued (${state.done_localities.length} done)`);
  let chunk = [];
  let chunkWriteEstimate = 0;
  const processChunk = async () => {
    if (!chunk.length) return;
    const writes = [];
    const chunkKeys = [];
    for (const { g, live } of chunk) {
      const canonical = live.get(g.canonical_id);
      if (!canonical) { state.skipped.push({ key: g.key, why: 'canonical locality unreadable' }); continue; }
      const losers = g.losers.map((l) => live.get(l.id)).filter(Boolean);
      const unmarkedLosers = losers.filter((l) => !l.duplicate_of);
      const canonicalPatch = mergeLocality(canonical, unmarkedLosers);
      const blockers = [...new Set([...(g.blockers || []), ...localityMergeBlockers([canonical, ...unmarkedLosers], canonicalPatch)])];
      if (canonical.duplicate_of || losers.length !== g.losers.length || losers.some((l) => l.duplicate_of && l.duplicate_of !== canonical.id)) blockers.push('stale_members');
      if (blockers.length) {
        state.skipped.push({ key: g.key, why: blockers.join(', ') });
        continue;
      }
      if (g.profile_repoint && g.profile_repoint !== canonical.jurisdiction_profile_id) canonicalPatch.jurisdiction_profile_id = g.profile_repoint;
      const changes = Object.entries(canonicalPatch).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(canonical[k]));
      const before = writes.length;
      if (changes.length) {
        writes.push({ payload: { entity: 'PermitLocality', op: 'update', id: canonical.id, data: canonicalPatch }, mirror: 'localities', tag: `loc-merge ${g.key}` });
      }
      for (const loser of unmarkedLosers) {
        writes.push({ payload: { entity: 'PermitLocality', op: 'update', id: loser.id, data: { duplicate_of: canonical.id } }, mirror: 'localities', tag: `loc-tombstone ${g.key}` });
      }
      chunkKeys.push({ key: g.key, writes: writes.length - before });
    }
    const { confirmed, failed } = await flushChunk(writes, 'localities');
    for (const ck of chunkKeys) {
      const groupWritesFailed = failed.filter((f) => f.tag?.endsWith(ck.key)).length;
      if (!groupWritesFailed) { state.done_localities.push(ck.key); stats.groups_done++; }
    }
    emit({ stage: 'dedupe_chunk', ok: true, detail: `localities chunk — ${confirmed.length} confirmed, ${failed.length} failed`, groups: chunkKeys.length });
    chunk = [];
    chunkWriteEstimate = 0;
    saveState();
  };
  for (const g of todo) {
    const ids = [g.canonical_id, ...g.losers.map((l) => l.id)];
    const { live, missing } = await readMembers('PermitLocality', ids);
    if (missing) { state.skipped.push({ key: g.key, why: `${missing} locality member(s) unreadable` }); continue; }
    chunk.push({ g, live });
    chunkWriteEstimate += 1 + g.losers.length;
    if (chunkWriteEstimate >= 45) await processChunk();
  }
  await processChunk();
  saveState();
  console.log(`localities phase complete — done_total ${state.done_localities.length}`);
}

// ── repoints ──
async function runRepoints() {
  const todo = (plan.repoints || []).filter((r) => !state.done_repoints.includes(r.locality_id));
  console.log(`repoints: ${todo.length}`);
  if (!todo.length) return;
  const writes = [];
  for (const r of todo) {
    const row = await readOne('PermitLocality', r.locality_id);
    stats.reads++;
    await sleep(120);
    if (!row?.id) { state.skipped.push({ key: `repoint:${r.locality_id}`, why: 'unreadable' }); continue; }
    if (row.jurisdiction_profile_id !== r.from) { state.skipped.push({ key: `repoint:${r.locality_id}`, why: `drifted — now ${row.jurisdiction_profile_id}` }); continue; }
    writes.push({ payload: { entity: 'PermitLocality', op: 'update', id: r.locality_id, data: { jurisdiction_profile_id: r.to } }, mirror: 'localities', tag: `repoint ${r.locality_name}`, repoint_id: r.locality_id });
  }
  const { confirmed } = await flushChunk(writes, 'repoints');
  for (const c of confirmed) if (c.repoint_id) state.done_repoints.push(c.repoint_id);
  saveState();
}

// ── troy quarantine retry ──
async function runTroy() {
  const quarantine = JSON.parse(readFileSync('.audit-work/quarantine-list.json', 'utf8'));
  const inQuarantine = new Set((Array.isArray(quarantine) ? quarantine : quarantine.rows || []).map((q) => q.id));
  const { getMirror } = await import('./lib/entity-mirror.mjs');
  const rows = getMirror('profiles-oh.slim')?.rows || [];
  const troy = rows.filter((r) => /troy/i.test(r.name || '') && /township/i.test(r.type || '') && /geauga/i.test(r.parent_county?.name || ''));
  console.log(`geauga Troy township candidates: ${troy.length}`);
  for (const t of troy) {
    const live = await readOne('JurisdictionProfile', t.id);
    stats.reads++;
    await sleep(120);
    if (!live?.id) continue;
    const contaminated = /troyohio/i.test(String(live.website_url || '') + String(live.permitting_url || ''));
    if (!contaminated) { console.log(`  ${t.id.slice(-6)} not contaminated — no action`); continue; }
    const wasListed = inQuarantine.has(t.id);
    console.log(`  ${t.id.slice(-6)} CONTAMINATED — ${wasListed ? 'earlier quarantine write failed' : 'POST-QUARANTINE RECONTAMINATION — prevention gap!'}`);
    const tomb = `[quarantined ${TOMBSTONE_DAY}: cross-county contamination — carried Troy city (Miami) data; stripped, will re-research]`;
    const notes = String(live.notes || '').includes('quarantin') ? String(live.notes) : `${String(live.notes || '').trim()}\n${tomb}`.trim();
    const results = await flushWrites([{ payload: { entity: 'JurisdictionProfile', op: 'update', id: t.id, data: { website_url: '', permitting_url: '', office_research: null, notes } }, mirror: 'profiles-oh', tag: 'troy-quarantine' }], 'troy');
    for (const r of results) {
      if (r.ok) { stats.writes++; if (!r.dry) mirrorApply('profiles-oh', { id: t.id, ...results[0].payload.data }); }
    }
    state.troy = { id: t.id, was_listed: wasListed, recontamination: !wasListed, cleaned: true };
    saveState();
  }
}

// ── main ──
console.log(`dedupe-run — ${APPLY ? 'APPLY (writes live!)' : 'DRY RUN'} · phase ${PHASE}${LIMIT ? ` · limit ${LIMIT}` : ''}`);
await login();
if (PHASE === 'profiles' || PHASE === 'all') await runProfiles();
if (PHASE === 'localities' || PHASE === 'all') await runLocalities();
if (PHASE === 'repoints' || PHASE === 'all') await runRepoints();
if (PHASE === 'troy' || PHASE === 'all') await runTroy();

// retry failures once at the end
if (APPLY && failures.length) {
  console.log(`retrying ${failures.length} failed writes once…`);
  const retryBatch = failures.splice(0, failures.length);
  const results = await flushWrites(retryBatch, 'retry');
  const stillFailed = [];
  for (const r of results) {
    if (r.ok) { stats.writes++; if (r.mirror) mirrorApply(r.mirror, { id: r.payload.id, ...r.payload.data }); }
    else stillFailed.push({ payload: r.payload, error: r.error, tag: r.tag });
  }
  state.failures = stillFailed;
  saveState();
} else {
  state.failures = failures;
  saveState();
}

const report = {
  finished_at: new Date().toISOString(),
  apply: APPLY,
  stats,
  skipped: state.skipped,
  failures: state.failures,
  groups_completed: { profiles: state.done_profiles.length, localities: state.done_localities.length, repoints: state.done_repoints.length },
  troy: state.troy || null,
};
writeFileSync(REPORT_PATH, JSON.stringify(report, null, 1));
emit({ stage: 'dedupe_run_done', ok: true, detail: `${stats.writes} writes · ${stats.groups_done} groups · ${stats.failed_writes} failed` });
console.log(JSON.stringify({ stats, failures: state.failures.length, skipped: state.skipped.length, done: report.groups_completed }, null, 1));
