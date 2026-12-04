#!/usr/bin/env node
// D-1 completion repair: canonicals must be LIVE to be useful.
// 159 of the 1,060 merge canonicals carry verification_status 'historical' —
// an artifact of the sweep's same-name collision collapse (losers were marked
// historical; in the mass-dupe clusters cascading collapse rounds could mark
// every copy, including the row that later won canonical selection on content
// merit). Consumers filter 'historical' exactly like 'duplicate', so those
// jurisdictions were invisible even after a perfect merge.
//
// These rows won canonical selection BECAUSE the evidence of existence was
// strongest on them (live locality links, research richness). The status flip
// strips nothing — it re-enters the row into verification, where real
// verification judges the content. Extinct jurisdictions fail honestly there
// instead of hiding.
//
// Same write discipline as the executor: live re-read before write, partial
// patches only, staffEntityBulkWrite batches, mirrorApply after each batch.
// Also repoints the one dangling live locality (Maineville) at its canonical.
// Usage: node scripts/permitting-dedupe-reactivate.mjs [--dry]
import { writeFileSync } from 'node:fs';
import { permitCreds } from './lib/permit-creds.mjs';
import { getMirror, mirrorApply } from './lib/entity-mirror.mjs';

const APP = '68dfcc5e57bbbc35387da97c';
const FN = `https://base44.app/api/apps/${APP}/functions`;
const DRY = process.argv.includes('--dry');

let token = null;
async function login() {
  const t = await fetch(`${FN}/verifyLogin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: permitCreds().user, password: permitCreds().pass }) }).then((r) => r.json()).catch(() => null);
  token = t?.session_token || t?.token || null;
  if (!token) throw new Error('login failed');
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

await login();

const profiles = [...(getMirror('profiles-oh')?.rows || []), ...(getMirror('profiles-ky')?.rows || [])];
const byId = new Map(profiles.map((r) => [r.id, r]));
const canonIds = new Set();
for (const r of profiles) {
  const m = String(r.notes || '').match(/duplicate_of=([0-9a-f]{24})/);
  if (m) canonIds.add(m[1]);
}
const targets = [...canonIds].filter((id) => String(byId.get(id)?.verification_status || '').toLowerCase() === 'historical');
console.log(`historical canonicals to reactivate: ${targets.length}`);

const NOTE = '[dedupe 2026-12-04] reactivated — this row is the canonical of its merged duplicate group; the historical status was a sweep-collapse artifact, not evidence the jurisdiction is extinct.';
const writes = [];
let skipped = 0;
for (const id of targets) {
  const live = await call('staffDataRead', { entity: 'JurisdictionProfile', id, cursor: `ra${Date.now()}${Math.random().toString(36).slice(2, 7)}` }).then((r) => r?.item || null);
  if (!live) { skipped++; console.log(`  skip ${id.slice(0, 8)} — live read missing`); continue; }
  if (String(live.verification_status || '').toLowerCase() !== 'historical') { skipped++; console.log(`  skip ${id.slice(0, 8)} — live status drifted to ${live.verification_status}`); continue; }
  const notes = String(live.notes || '').trim();
  writes.push({ entity: 'JurisdictionProfile', op: 'update', id, data: { verification_status: 'needs_verification', notes: notes ? `${notes}\n${NOTE}` : NOTE } });
}
console.log(`writes prepared: ${writes.length} · skipped: ${skipped}`);
if (DRY) { console.log('dry run — no writes'); process.exit(0); }

let written = 0, failed = 0;
for (let i = 0; i < writes.length; i += 50) {
  const chunk = writes.slice(i, i + 50);
  const res = await call('staffEntityBulkWrite', { writes: chunk.map((w) => ({ entity: w.entity, op: w.op, id: w.id, data: w.data })) });
  const results = res?.results || [];
  chunk.forEach((w, idx) => {
    const ok = results[idx]?.ok !== false && res?.ok !== false;
    if (ok) {
      written++;
      mirrorApply(`profiles-${String(byId.get(w.id)?.state || 'oh').toLowerCase()}`, { id: w.id, ...w.data });
    } else {
      failed++;
      console.log(`  FAIL ${w.id.slice(0, 8)} — ${JSON.stringify(results[idx] || res).slice(0, 120)}`);
    }
  });
  console.log(`  batch ${Math.floor(i / 50) + 1}: ${written} written so far`);
  await new Promise((r) => setTimeout(r, 2000)); // gentle pacing under the shared budget
}

// Maineville repoint: the one dangling live locality → terminal canonical
let repoint = 'skipped';
{
  const locs = getMirror('localities')?.rows || [];
  const loc = locs.find((l) => l.id === '6ae87034af46a9eda6b131de');
  if (loc && loc.jurisdiction_profile_id === '69a5fe9b3619358134efecde') {
    const live = await call('staffDataRead', { entity: 'PermitLocality', id: loc.id, cursor: `ra${Date.now()}x` }).then((r) => r?.item || null);
    if (live?.jurisdiction_profile_id === '69a5fe9b3619358134efecde') {
      const res = await call('staffEntityBulkWrite', { writes: [{ entity: 'PermitLocality', op: 'update', id: loc.id, data: { jurisdiction_profile_id: '6adf5739843a77ea3eb7e6c3' } }] });
      repoint = res?.results?.[0]?.ok !== false ? 'repointed → 6adf5739 (village canonical)' : 'FAILED: ' + JSON.stringify(res).slice(0, 120);
      if (!repoint.startsWith('FAILED')) mirrorApply('localities', { id: loc.id, jurisdiction_profile_id: '6adf5739843a77ea3eb7e6c3' });
    } else repoint = 'skipped — live reference drifted';
  } else repoint = 'skipped — already repointed or missing';
}

const report = { at: new Date().toISOString(), targets: targets.length, written, failed, skipped, maineville_repoint: repoint };
writeFileSync('.audit-work/dedupe-reactivate-report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(failed ? 1 : 0);
