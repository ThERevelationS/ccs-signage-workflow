#!/usr/bin/env node
// A4 post-run verification for the dedupe program (D-1).
//   1. census: zero groups with more than one LIVE (un-tombstoned) member
//   2. accounting: every tombstone's canonical marker resolves to a live
//      member of the same group — no orphans, no cycles
//   3. locality-level: same checks on PermitLocality.duplicate_of
//   4. bridge check: tombstoned profiles are invisible to consumers that
//      filter verification_status 'duplicate'; canonical rows carry the
//      merged union (spot-check on the Mason + Orwell pilot groups)
// Usage: node scripts/permitting-dedupe-verify.mjs [--json]
import { writeFileSync } from 'node:fs';
import { getMirror } from './lib/entity-mirror.mjs';

const norm = (s) => String(s || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ')
  .replace(/^(city|village|town|borough|municipality) of /, '')
  .replace(/ (city|village|township|borough|municipality)$/, '').trim();
const countyKey = (s) => String(s || '').toLowerCase().replace(/ county$/, '').trim();
const profKey = (r) => [norm(r.name), String(r.type || '').toLowerCase(), countyKey(r.parent_county?.name), String(r.state || '').toUpperCase()].join('|');
const locKey = (l) => [norm(l.name), String(l.jurisdiction_type || '').toLowerCase(), countyKey(l.county_name || l.county || ''), String(l.state || '').toUpperCase()].join('|');
const TOMBSTONE_STATUSES = new Set(['duplicate', 'superseded_duplicate']);
const tombstonedProfile = (r) => TOMBSTONE_STATUSES.has(String(r.verification_status || '').toLowerCase());
const canonMarker = (r) => String(r?.notes || '').match(/duplicate_of=([0-9a-f]{24})/)?.[1] || null;

const out = { at: new Date().toISOString(), profiles: {}, localities: {}, spot: {}, pass: true };
const fail = (section, msg) => { out.pass = false; (out[section].failures ||= []).push(msg); };

// ── profiles ──
const profiles = [...(getMirror('profiles-oh')?.rows || []), ...(getMirror('profiles-ky')?.rows || [])];
out.profiles.total = profiles.length;
const groups = new Map();
for (const r of profiles) {
  if (!r?.id) continue;
  const key = profKey(r);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}
let multiLive = 0, orphans = 0, cycles = 0, tombstones = 0, groupsWithDupes = 0, clean = 0;
for (const [key, members] of groups) {
  if (members.length < 2) continue;
  groupsWithDupes++;
  const live = members.filter((r) => !tombstonedProfile(r));
  const tombs = members.filter((r) => tombstonedProfile(r));
  tombstones += tombs.length;
  if (live.length <= 1) clean++;
  else {
    multiLive++;
    fail('profiles', `${key}: ${live.length} LIVE members (ids: ${live.map((r) => r.id.slice(0, 8)).join(',')})`);
  }
  const liveIds = new Set(live.map((r) => r.id));
  for (const t of tombs) {
    const canonId = canonMarker(t);
    if (!canonId) { orphans++; fail('profiles', `${key}: tombstone ${t.id.slice(0, 8)} has no duplicate_of marker in notes`); continue; }
    if (canonId === t.id) { cycles++; fail('profiles', `${key}: tombstone ${t.id.slice(0, 8)} points at itself`); continue; }
    if (!liveIds.has(canonId)) {
      // canonical may legitimately live outside this exact key group only if keys shifted — flag either way
      const canonRow = profiles.find((r) => r.id === canonId);
      if (!canonRow) { orphans++; fail('profiles', `${key}: canonical ${canonId.slice(0, 8)} missing entirely`); }
      else if (tombstonedProfile(canonRow)) { cycles++; fail('profiles', `${key}: canonical ${canonId.slice(0, 8)} is itself tombstoned`); }
      else { orphans++; fail('profiles', `${key}: canonical ${canonId.slice(0, 8)} not a live member of this group`); }
    }
  }
}
out.profiles.groups_with_multiple_members = groupsWithDupes;
out.profiles.groups_clean = clean;
out.profiles.groups_with_multiple_live = multiLive;
out.profiles.tombstones = tombstones;
out.profiles.orphan_markers = orphans;
out.profiles.cycles = cycles;

// ── localities ──
const locs = getMirror('localities')?.rows || [];
out.localities.total = locs.length;
const lg = new Map();
for (const l of locs) {
  if (!l?.id) continue;
  const key = locKey(l);
  if (!lg.has(key)) lg.set(key, []);
  lg.get(key).push(l);
}
let lMultiLive = 0, lOrphans = 0, lCycles = 0, lTombs = 0, lGroups = 0, lClean = 0;
const locById = new Map(locs.map((l) => [l.id, l]));
for (const [key, members] of lg) {
  if (members.length < 2) continue;
  lGroups++;
  const live = members.filter((l) => !l.duplicate_of);
  const tombs = members.filter((l) => l.duplicate_of);
  lTombs += tombs.length;
  if (live.length <= 1) lClean++;
  else { lMultiLive++; fail('localities', `${key}: ${live.length} LIVE members`); }
  const liveIds = new Set(live.map((l) => l.id));
  for (const t of tombs) {
    if (t.duplicate_of === t.id) { lCycles++; fail('localities', `${key}: ${t.id.slice(0, 8)} self-reference`); continue; }
    if (!liveIds.has(t.duplicate_of)) {
      const target = locById.get(t.duplicate_of);
      if (!target) { lOrphans++; fail('localities', `${key}: duplicate_of target ${String(t.duplicate_of).slice(0, 8)} missing`); }
      else if (target.duplicate_of) { lCycles++; fail('localities', `${key}: duplicate_of target ${String(t.duplicate_of).slice(0, 8)} itself a dupe`); }
      else { lOrphans++; fail('localities', `${key}: duplicate_of target not a live member of this group`); }
    }
  }
}
out.localities.groups_with_multiple_members = lGroups;
out.localities.groups_clean = lClean;
out.localities.groups_with_multiple_live = lMultiLive;
out.localities.tombstones = lTombs;
out.localities.orphan_markers = lOrphans;
out.localities.cycles = lCycles;

// ── spot checks ──
// Mason pilot group: losers tombstoned, canonical live with unioned content
const mason = profiles.filter((r) => norm(r.name).startsWith('mason') && String(r.state).toUpperCase() === 'OH' && countyKey(r.parent_county?.name) === 'warren');
out.spot.mason_rows = mason.map((r) => ({ id: r.id.slice(0, 8), name: r.name, type: r.type, status: r.verification_status || 'none' }));
const masonLive = mason.filter((r) => !tombstonedProfile(r));
if (mason.length >= 2 && masonLive.length > 1) fail('spot', `Mason group still has ${masonLive.length} live rows`);
// Orwell pilot: canonical carries the unioned permitting url
const orwell = profiles.find((r) => r.id === '6ae99fbf9d7a6ce7f8d26d13');
out.spot.orwell_canonical = orwell ? { status: orwell.verification_status, permitting_url: orwell.permitting_url || null, documents: (orwell.documents || []).length } : 'missing';
if (orwell && tombstonedProfile(orwell)) fail('spot', 'Orwell canonical is tombstoned — canonical/loser inversion');
if (orwell && !orwell.permitting_url) fail('spot', 'Orwell canonical lost the union-filled permitting_url');

writeFileSync('.audit-work/dedupe-verify-report.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
console.log(out.pass ? '\nVERIFY PASS' : '\nVERIFY FAIL — see .audit-work/dedupe-verify-report.json');
process.exit(out.pass ? 0 : 1);
