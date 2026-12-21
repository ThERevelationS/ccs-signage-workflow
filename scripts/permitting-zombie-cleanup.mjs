#!/usr/bin/env node
// Zombie tombstone restoration — one-shot.
// Confirmed adjudications (phantom/not_applicable/covered_elsewhere) whose
// tombstone writes were lost in the Dec 7-8 pre-defense window left offices
// active again carrying resolved roles. The defenses hold now (nothing
// resurrected since), so this restores the confirmed end-state exactly once:
// rebuild each verdict's resolution patch against the LIVE row, validate it,
// write through the outbox. Rows re-verified since adjudication are skipped —
// fresh evidence outranks a stale verdict.
//   node scripts/permitting-zombie-cleanup.mjs --plan
//   node scripts/permitting-zombie-cleanup.mjs --apply [--limit N]
import fs from 'node:fs';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { buildResolutionPatch, validateResolutionPatch } from './lib/needs-review-adjudication.mjs';
import { mirrorGet, getMirror } from './lib/entity-mirror.mjs';
import { enqueue } from './lib/outbox.mjs';
import { claim, releaseClaim } from './lib/research-claims.mjs';
import { writeOfficeStateRecord, officeKeyFor } from './lib/verify-office-state.mjs';

const WORKER = 'zombie-cleanup';
const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const CANDIDATES = '.audit-work/zombie-cleanup-candidates.json';
const DONE_LOG = '.audit-work/zombie-cleanup-done.jsonl';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (e) => { try { fs.appendFileSync(EVENTS_PATH, JSON.stringify({ t: Date.now(), worker: WORKER, ...e }) + '\n'); } catch {} };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// Full verdicts (reason/evidence/covering office) live in the results journal;
// adjudication-state only carries the outcome summary.
function verdictIndex() {
  const idx = new Map();
  try {
    for (const line of fs.readFileSync('.audit-work/adjudication-results.jsonl', 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let row; try { row = JSON.parse(line); } catch { continue; }
      const v = row?.verdict;
      if (!v || typeof v !== 'object') continue;
      const key = `${row.locality_id}:${row.office_id}`;
      idx.set(key, v); // latest wins — file is append-only chronological
    }
  } catch {}
  return idx;
}

function planAll() {
  const candidates = readJSON(CANDIDATES, []);
  const verdicts = verdictIndex();
  const out = [];
  const skipReasons = {};
  for (const c of candidates) {
    if (c.status === 'staff_verified') { skipReasons.reverified = (skipReasons.reverified || 0) + 1; continue; }
    const v = verdicts.get(c.key);
    if (!v) { skipReasons.verdict_missing = (skipReasons.verdict_missing || 0) + 1; continue; }
    if (v.verdict !== c.verdict) { skipReasons.verdict_changed = (skipReasons.verdict_changed || 0) + 1; continue; }
    out.push({ ...c, full_verdict: v });
  }
  return { entries: out, skipReasons, total: candidates.length };
}

async function applyPlan(limit = 0) {
  const plan = planAll();
  const done = new Set();
  try { for (const l of fs.readFileSync(DONE_LOG, 'utf8').split('\n')) { try { done.add(JSON.parse(l).key); } catch {} } } catch {}
  const rows = plan.entries.filter((e) => !done.has(e.key));
  const selected = limit > 0 ? rows.slice(0, limit) : rows;
  const stats = { selected: selected.length, applied: 0, skipped: 0, invalid: 0, claimed: 0, errors: 0, verdict_missing: plan.skipReasons };
  for (const row of selected) {
    const key = `verify-${row.locality_id}`;
    if (!claim(key, WORKER)) { stats.claimed++; continue; }
    try {
      const live = mirrorGet('localities', row.locality_id);
      if (!live) { stats.skipped++; continue; }
      const target = (live.offices || []).find((o) => (o.id || o.name) === row.office_id);
      if (!target) { stats.skipped++; fs.appendFileSync(DONE_LOG, JSON.stringify({ key: row.key, outcome: 'office_gone' }) + '\n'); continue; }
      if (target.authority_verification_status === 'staff_verified') { stats.skipped++; fs.appendFileSync(DONE_LOG, JSON.stringify({ key: row.key, outcome: 'reverified_skip' }) + '\n'); continue; }
      const stillHas = (target.authority_roles || []).some((r) => (row.roles_resolved || []).includes(r));
      if (!stillHas) { stats.skipped++; fs.appendFileSync(DONE_LOG, JSON.stringify({ key: row.key, outcome: 'already_resolved' }) + '\n'); continue; }
      const verdict = { ...row.full_verdict, roles_resolved: row.roles_resolved };
      const patch = buildResolutionPatch(live, row.office_id, verdict, { by: 'zombie-tombstone-restore' });
      const valid = patch?.data ? validateResolutionPatch(live, row.office_id, verdict, patch) : { ok: false, errors: [patch?.error || 'no patch'] };
      if (!valid.ok) {
        stats.invalid++;
        emit({ stage: 'zombie_restore_invalid', address: `${live.name}, ${live.state}`, ok: false, detail: `${target.name}: ${valid.errors.slice(0, 2).join('; ')}`.slice(0, 180) });
        continue;
      }
      enqueue({ entity: 'PermitLocality', op: 'update', id: live.id, data: patch.data, mirror: 'localities', note: `${live.name}, ${live.state} — zombie tombstone restore`, priority: 2 });
      writeOfficeStateRecord(officeKeyFor(live.id, target), {
        locality_id: live.id, jurisdiction: `${live.name}, ${live.state}`, office_id: target.id || null, office_name: target.name,
        status: patch.archived ? 'covered_elsewhere' : 'needs_verification', reasons: [verdict.verdict], missing_roles: [], verification_gaps: [], attempts: 0, last_attempt_at: 0, last_at: new Date().toISOString(),
      });
      fs.appendFileSync(DONE_LOG, JSON.stringify({ key: row.key, outcome: patch.archived ? 'restored_archived' : 'restored_tombstoned', at: new Date().toISOString() }) + '\n');
      stats.applied++;
      emit({ stage: 'zombie_restored', address: `${live.name}, ${live.state}`, ok: true, detail: `${target.name}: ${verdict.verdict} ${row.roles_resolved.join('+')}${patch.archived ? ' — archived' : ''}` });
      await sleep(700);
    } catch (e) {
      stats.errors++;
      emit({ stage: 'zombie_error', address: row.key, ok: false, detail: String(e?.message || e).slice(0, 160) });
    } finally {
      releaseClaim(key);
    }
  }
  return stats;
}

async function main() {
  if (APPLY) { console.log(JSON.stringify(await applyPlan(LIMIT), null, 1)); return; }
  const plan = planAll();
  console.log(JSON.stringify({ total_candidates: plan.total, restorable: plan.entries.length, skips: plan.skipReasons }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
