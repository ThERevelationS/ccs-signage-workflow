#!/usr/bin/env node
// Contact-person miner — Brett's resolution of the person+title standards
// question (2026-12-04): attestations like "Scott Burkey Zoning Inspector"
// stay valid evidence (they must never fail offices), and the person named
// is contact data the product wants. This pass mines those names into the
// office contact_person field — fill-only-empty, live re-read before write,
// same pacing/mirror discipline as the dedupe executor. Re-runnable: it is
// idempotent by construction, so run it again after fleet sessions.
// Usage: node scripts/permitting-contact-person-mine.mjs [--apply] [--limit N]
import { readFileSync, writeFileSync } from 'node:fs';
import { extractPersonTitle } from './lib/evidence-shape.mjs';
import { permitCreds } from './lib/permit-creds.mjs';
import { mirrorApply } from './lib/entity-mirror.mjs';

const APPLY = process.argv.includes('--apply');
const LIMIT = process.argv.includes('--limit') ? Number(process.argv[process.argv.indexOf('--limit') + 1]) : Infinity;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const rowsOf = (x) => Array.isArray(x) ? x : (x.rows || Object.values(x).find((v) => Array.isArray(v)) || []);

const FN = 'https://base44.app/api/apps/68dfcc5e57bbbc35387da97c/functions';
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
  if ((res.status === 401 || /auth/i.test(String(res.json?.error || ''))) && !retried) { await login(); return call(fn, body, true); }
  return res.json;
}
const readOne = (entity, id) => call('staffDataRead', { entity, id, cursor: `cp${Date.now()}${Math.random().toString(36).slice(2, 7)}` }).then((r) => r?.item || null);

// ── plan ──
const localities = rowsOf(JSON.parse(readFileSync('.audit-work/mirrors/localities.json', 'utf8')));
const profiles = ['profiles-oh.json', 'profiles-ky.json'].flatMap((f) => rowsOf(JSON.parse(readFileSync('.audit-work/mirrors/' + f, 'utf8'))));
const profById = new Map(profiles.map((p) => [p.id, p]));

const plan = []; // {locality_id, office_id, office_name, person, quote}
for (const loc of localities) {
  const prof = profById.get(loc.jurisdiction_profile_id);
  if (!prof) continue;
  const entries = Array.isArray(prof.office_research?.roles) ? prof.office_research.roles : [];
  const jurisdiction = `${loc.name} ${loc.county_name || ''}`;
  for (const entry of entries) {
    const hit = extractPersonTitle(entry.responsibility_quote, jurisdiction);
    if (!hit) continue;
    const en = norm(entry.office_name);
    if (!en) continue;
    // match the entry to an office: normalized-name overlap in either direction
    const offices = Array.isArray(loc.offices) ? loc.offices : [];
    const match = offices.find((o) => {
      const on = norm(o.name);
      return on && en && (on.includes(en) || en.includes(on) || en.split(' ').filter((w) => w.length > 4 && on.includes(w)).length >= 2);
    });
    if (!match || String(match.contact_person || '').trim()) continue;
    if (plan.some((p) => p.office_id === match.id && p.locality_id === loc.id)) continue;
    plan.push({ locality_id: loc.id, office_id: match.id, office_name: match.name, person: hit.name, quote: String(entry.responsibility_quote).slice(0, 100), jurisdiction: `${loc.name}, ${loc.state}` });
    if (plan.length >= LIMIT) break;
  }
  if (plan.length >= LIMIT) break;
}
writeFileSync('.audit-work/contact-person-plan.json', JSON.stringify({ at: new Date().toISOString(), count: plan.length, plan }, null, 1));
console.log(`plan: ${plan.length} contact_person fills (dry=${!APPLY})`);
if (!APPLY) { plan.slice(0, 8).forEach((p) => console.log(` - ${p.jurisdiction} | ${p.office_name} → ${p.person}`)); console.log('re-run with --apply to write'); process.exit(0); }

// ── execute ──
await login();
const stats = { written: 0, failed: 0, skipped_live: 0 };
const journal = [];
for (const item of plan) {
  const live = await readOne('PermitLocality', item.locality_id);
  if (!live) { stats.failed++; journal.push({ ...item, result: 'locality-read-failed' }); continue; }
  const offices = Array.isArray(live.offices) ? live.offices.map((o) => ({ ...o })) : [];
  const target = offices.find((o) => o.id === item.office_id);
  if (!target) { stats.skipped_live++; journal.push({ ...item, result: 'office-gone-live' }); continue; }
  if (String(target.contact_person || '').trim()) { stats.skipped_live++; journal.push({ ...item, result: 'already-filled-live' }); continue; }
  target.contact_person = item.person;
  const res = await call('staffEntityBulkWrite', { writes: [{ entity: 'PermitLocality', op: 'update', id: item.locality_id, data: { offices } }] });
  const arr = Array.isArray(res) ? res : (res?.results || []);
  const r = arr.find((x) => x?.i === 0) || arr[0] || {};
  if (r.ok) {
    stats.written++;
    journal.push({ ...item, result: 'written' });
    mirrorApply('localities', { id: item.locality_id, offices });
  } else {
    stats.failed++;
    journal.push({ ...item, result: 'write-failed', error: r.error || 'unknown' });
  }
  if ((stats.written + stats.failed + stats.skipped_live) % 25 === 0) console.log(`progress: ${stats.written} written, ${stats.failed} failed, ${stats.skipped_live} skipped`);
  await sleep(700); // ~85 writes/min inside the write allowance
}
writeFileSync('.audit-work/contact-person-mine-journal.json', JSON.stringify({ at: new Date().toISOString(), stats, journal }, null, 1));
console.log(`DONE — written: ${stats.written}, failed: ${stats.failed}, skipped (live state): ${stats.skipped_live}`);
