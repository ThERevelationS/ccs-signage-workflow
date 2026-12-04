#!/usr/bin/env node
// Dedupe planner — census + merge plan for duplicate JurisdictionProfile and
// PermitLocality rows across OH+KY. READ-ONLY: produces .audit-work/dedupe-plan.json
// for review before permitting-dedupe-run.mjs writes anything.
//
// Tombstone channels (empirically verified 2026-12-04):
//   JurisdictionProfile — the platform silently drops undeclared fields on write
//     (duplicate_of never lands), so losers get verification_status:'duplicate'
//     (fleet consumers already filter ['historical','duplicate']) plus a
//     machine-parseable notes tombstone "duplicate_of=<canonical-id>".
//   PermitLocality — duplicate_of round-trips fine; losers get duplicate_of:<winner>.
//
// Canonical preference: live-locality link → staff_verified/verified → research
// richness → manual flags → web presence → scalar richness → oldest created.
import { writeFileSync } from 'node:fs';
import { getMirror } from './lib/entity-mirror.mjs';

// ── normalization (same shape as contamination-scan.cjs) ──
const norm = (s) => String(s || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ')
  .replace(/^(city|village|town|borough|municipality) of /, '')
  .replace(/ (city|village|township|borough|municipality)$/, '').trim();
const countyKey = (s) => String(s || '').toLowerCase().replace(/ county$/, '').trim();
const profKey = (r) => [norm(r.name), String(r.type || '').toLowerCase(), countyKey(r.parent_county?.name)].join('|');
const locKey = (l) => [norm(l.name), String(l.jurisdiction_type || '').toLowerCase(), countyKey(l.county_name || l.county || '')].join('|');

const nonEmpty = (v) => v != null && String(v).trim() !== '';
const scalarRichness = (r, skip = new Set()) => Object.entries(r || {}).filter(([k, v]) => !skip.has(k) && nonEmpty(v) && !Array.isArray(v) && typeof v !== 'object').length;

// ── profile canonical scoring ──
function profileScore(r, linkedByLiveLocality) {
  let s = 0;
  if (linkedByLiveLocality.has(r.id)) s += 1000;
  const research = r.office_research;
  if (research?.verification_status === 'staff_verified' || r.verification_status === 'verified') s += 500;
  const roles = research?.roles?.length || 0;
  if (roles) s += Math.min(150, 50 + roles * 10);
  else if (research) s += 25;
  if (r._manual_website_url || r._manual_permitting_url || r._manual_requirements || r._manual_documents) s += 30;
  if (nonEmpty(r.website_url) || nonEmpty(r.permitting_url)) s += 20;
  s += Math.min(10, scalarRichness(r));
  return s;
}

// ── union-fill: loser values into EMPTY canonical fields only ──
const NO_FILL = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'verification_status', 'verified_at', 'verified_by', 'verification_notes', 'activity_log', 'duplicate_of', 'last_updated', 'discovery_scan_state', '_mirror']);
const FILLABLE_OBJECT_MERGE = new Set(['contact_info', 'permit_requirements']);
function unionFill(canonical, losers) {
  const fill = {};
  const sources = {};
  for (const loser of losers) {
    for (const [k, v] of Object.entries(loser)) {
      if (NO_FILL.has(k) || v == null) continue;
      if (k === 'office_research') {
        if (!canonical.office_research && !fill.office_research) { fill.office_research = v; sources.office_research = loser.id; }
        continue;
      }
      if (k === 'notes') continue; // concatenation handled below
      if (Array.isArray(v)) {
        if (!v.length) continue;
        const cur = fill[k] !== undefined ? fill[k] : canonical[k];
        if (!Array.isArray(cur) || !cur.length) { fill[k] = v; sources[k] = loser.id; }
        else {
          const keyOf = (x) => (x && typeof x === 'object') ? (x.id || x.url || x.file_url || JSON.stringify(x)) : String(x);
          const seen = new Set(cur.map(keyOf));
          const add = v.filter((x) => !seen.has(keyOf(x)));
          if (add.length) { fill[k] = [...cur, ...add]; sources[k] = (sources[k] ? sources[k] + ',' : '') + loser.id; }
        }
        continue;
      }
      if (typeof v === 'object') {
        if (FILLABLE_OBJECT_MERGE.has(k)) {
          const cur = fill[k] !== undefined ? fill[k] : canonical[k];
          if (!cur || typeof cur !== 'object') { fill[k] = v; sources[k] = loser.id; }
          else {
            const addKeys = Object.entries(v).filter(([kk, vv]) => nonEmpty(vv) && !nonEmpty(cur[kk]));
            if (addKeys.length) { fill[k] = { ...cur, ...Object.fromEntries(addKeys) }; sources[k] = (sources[k] ? sources[k] + ',' : '') + loser.id; }
          }
        } else if (canonical[k] == null && fill[k] == null) {
          fill[k] = v; sources[k] = loser.id;
        }
        continue;
      }
      // scalar
      if (!nonEmpty(canonical[k]) && !nonEmpty(fill[k])) { fill[k] = v; sources[k] = loser.id; }
    }
  }
  // notes concatenation: canonical keeps its own; loser notes appended if distinct
  const extraNotes = losers.map((l) => (l.notes || '').trim()).filter((n) => n && !(canonical.notes || '').includes(n.slice(0, 60)));
  if (extraNotes.length) {
    const joined = [canonical.notes || '', ...extraNotes.map((n) => `[merged from dup] ${n}`)].filter(Boolean).join('\n').trim();
    if (nonEmpty(joined) && joined !== (canonical.notes || '').trim()) {
      fill.notes = joined;
      sources.notes = losers.map((l) => l.id).join(',');
    }
  }
  return { fill, sources };
}

// ── load mirrors ──
const profiles = [];
for (const st of ['oh', 'ky']) {
  const m = getMirror(`profiles-${st}.slim`);
  for (const r of (m?.rows || [])) profiles.push({ ...r, _mirror: `profiles-${st}` });
}
const locs = getMirror('localities')?.rows || [];
console.log(`loaded ${profiles.length} profiles · ${locs.length} localities`);

// ── profile grouping ──
const liveLocs = locs.filter((l) => !l.duplicate_of);
const linkedByLiveLocality = new Set(liveLocs.map((l) => l.jurisdiction_profile_id).filter(Boolean));
const pGroups = new Map();
for (const r of profiles) {
  if (r.is_sample) continue;
  const k = profKey(r) + '|' + String(r.state || '').toUpperCase();
  if (!pGroups.has(k)) pGroups.set(k, []);
  pGroups.get(k).push(r);
}
const dupeProfGroups = [];
for (const [k, g] of pGroups) {
  if (g.length < 2) continue;
  const active = g.filter((r) => !['duplicate', 'superseded_duplicate'].includes(String(r.verification_status || '').toLowerCase()));
  if (active.length < 2) continue;
  dupeProfGroups.push([k, g]);
}
console.log(`profile dupe groups needing action: ${dupeProfGroups.length}`);

// ── profile plan ──
const profilePlans = [];
const loserToCanonical = new Map();
for (const [k, g] of dupeProfGroups) {
  const scored = g.map((r) => ({ r, s: profileScore(r, linkedByLiveLocality) }));
  scored.sort((a, b) => b.s - a.s || String(a.r.created_date || '').localeCompare(String(b.r.created_date || '')));
  const canonical = scored[0].r;
  const losers = scored.slice(1).map((x) => x.r);
  const { fill, sources } = unionFill(canonical, losers);
  for (const l of losers) loserToCanonical.set(l.id, canonical.id);
  profilePlans.push({
    key: k, state: canonical.state, mirror: canonical._mirror,
    canonical_id: canonical.id, canonical_name: canonical.name, canonical_type: canonical.type,
    county: canonical.parent_county?.name || null,
    canonical_score: scored[0].s,
    member_count: g.length,
    losers: losers.map((l) => ({ id: l.id, name: l.name, verification_status: l.verification_status || null, has_research: !!l.office_research, score: profileScore(l, linkedByLiveLocality) })),
    fill_fields: fill, fill_sources: sources,
    fill_field_count: Object.keys(fill).length,
    linked_live_localities: liveLocs.filter((l) => g.some((r) => r.id === l.jurisdiction_profile_id)).map((l) => ({ id: l.id, name: l.name, points_at: l.jurisdiction_profile_id })),
  });
}

// ── locality grouping ──
const lGroups = new Map();
for (const l of locs) {
  if (l.is_sample) continue;
  const k = locKey(l) + '|' + String(l.state || '').toUpperCase();
  if (!lGroups.has(k)) lGroups.set(k, []);
  lGroups.get(k).push(l);
}
const locPlans = [];
for (const [k, g] of lGroups) {
  if (g.length < 2) continue;
  const unmarked = g.filter((l) => !l.duplicate_of);
  if (unmarked.length < 2) continue; // already resolved in a prior pass
  const score = (l) => {
    let s = 0;
    if (!l.duplicate_of) s += 1000;
    if (l.jurisdiction_profile_id && !loserToCanonical.has(l.jurisdiction_profile_id)) s += 100;
    if (l.jurisdiction_profile_id && loserToCanonical.has(l.jurisdiction_profile_id)) s += 60;
    s += Math.min(150, (l.offices || []).length * 15);
    s += (l.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length * 100;
    s += Math.min(10, scalarRichness(l, new Set(['offices'])));
    return s;
  };
  const scored = unmarked.map((l) => ({ l, s: score(l) }));
  scored.sort((a, b) => b.s - a.s || String(a.l.created_date || '').localeCompare(String(b.l.created_date || '')));
  const canonical = scored[0].l;
  const losers = scored.slice(1).map((x) => x.l);

  // office merge — union across members by normalized office name, richest row wins base
  const normOffice = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const richness = (o) => (o?.authority_verification_status === 'staff_verified' ? 1000 : 0)
    + (o?.authority_roles?.length || 0) * 10 + (o?.contacts?.length || o?.contact_info ? 3 : 0)
    + Object.values(o || {}).filter((v) => v != null && String(v).trim() !== '').length;
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const allOffices = unmarked.flatMap((l) => (l.offices || []).map((o) => ({ ...o, _loc: l.id })));
  const officeGroups = new Map();
  for (const o of allOffices) {
    const kk = normOffice(o?.name);
    if (!officeGroups.has(kk)) officeGroups.set(kk, []);
    officeGroups.get(kk).push(o);
  }
  const mergedOffices = [];
  let officesAdded = 0;
  for (const grp of officeGroups.values()) {
    const base = [...grp].sort((a, b) => richness(b) - richness(a))[0];
    const out = { ...base };
    delete out._loc;
    out.authority_roles = uniq(grp.flatMap((o) => o.authority_roles || []));
    const held = new Set(out.authority_roles);
    out.auto_verification_gaps = uniq(grp.flatMap((o) => o.auto_verification_gaps || [])).filter((x) => !held.has(String(x).split(':')[0]));
    out.unproven_roles = uniq(grp.flatMap((o) => o.unproven_roles || [])).filter((x) => !held.has(x));
    if (!out.auto_verification_gaps?.length) delete out.auto_verification_gaps;
    if (!out.unproven_roles?.length) delete out.unproven_roles;
    if (grp.some((o) => o.authority_verification_status === 'staff_verified')) out.authority_verification_status = 'staff_verified';
    for (const o of grp) for (const [kk2, vv] of Object.entries(o)) {
      if (kk2 === '_loc') continue;
      if (out[kk2] == null || String(out[kk2]).trim() === '') out[kk2] = vv;
    }
    mergedOffices.push(out);
    if (!((canonical.offices || []).some((o) => normOffice(o?.name) === normOffice(out.name)))) officesAdded++;
  }
  // scalar union-fill for the canonical locality
  const LOC_NO_FILL = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'duplicate_of', 'offices', 'office_change_log', 'change_log', 'pending_applies', 'archived_offices']);
  const locFill = {};
  for (const loser of losers) {
    for (const [kk, vv] of Object.entries(loser)) {
      if (LOC_NO_FILL.has(kk) || vv == null) continue;
      if (Array.isArray(vv)) {
        if (!vv.length) continue;
        const cur = locFill[kk] !== undefined ? locFill[kk] : canonical[kk];
        if (!Array.isArray(cur) || !cur.length) locFill[kk] = vv;
        else {
          const add = vv.filter((x) => !cur.some((y) => JSON.stringify(y) === JSON.stringify(x)));
          if (add.length) locFill[kk] = [...cur, ...add];
        }
        continue;
      }
      if (typeof vv === 'object') { if (canonical[kk] == null && locFill[kk] == null) locFill[kk] = vv; continue; }
      if (!nonEmpty(canonical[kk]) && !nonEmpty(locFill[kk])) locFill[kk] = vv;
    }
  }
  // profile link: prefer canonical profile of the linked profile's group
  let profileRepoint = null;
  const curLink = canonical.jurisdiction_profile_id;
  if (curLink && loserToCanonical.has(curLink)) profileRepoint = loserToCanonical.get(curLink);
  else if (!curLink) {
    const loserLinks = losers.map((l) => l.jurisdiction_profile_id).filter(Boolean);
    for (const ll of loserLinks) { profileRepoint = loserToCanonical.get(ll) || ll; if (profileRepoint) break; }
  }
  locPlans.push({
    key: k, canonical_id: canonical.id, canonical_name: canonical.name, state: canonical.state,
    member_count: unmarked.length, already_marked: g.length - unmarked.length,
    losers: losers.map((l) => ({ id: l.id, name: l.name, offices: (l.offices || []).length, staff_verified: (l.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length })),
    merged_office_count: mergedOffices.length, canonical_office_count: (canonical.offices || []).length, offices_added: officesAdded,
    offices: mergedOffices, loc_fill: locFill, loc_fill_count: Object.keys(locFill).length,
    profile_repoint: profileRepoint,
  });
}
console.log(`locality dupe groups needing action: ${locPlans.length}`);

// ── repoints for NON-dupe-group live localities pointing at loser profiles ──
const dupeLocIds = new Set(locPlans.flatMap((p) => [p.canonical_id, ...p.losers.map((l) => l.id)]));
const repoints = [];
for (const l of liveLocs) {
  if (dupeLocIds.has(l.id)) continue;
  if (l.jurisdiction_profile_id && loserToCanonical.has(l.jurisdiction_profile_id)) {
    repoints.push({ locality_id: l.id, locality_name: l.name, from: l.jurisdiction_profile_id, to: loserToCanonical.get(l.jurisdiction_profile_id) });
  }
}
console.log(`standalone repoints: ${repoints.length}`);

const plan = {
  generated_at: new Date().toISOString(),
  summary: {
    profiles_loaded: profiles.length, localities_loaded: locs.length,
    profile_groups: profilePlans.length,
    profile_rows_covered: profilePlans.reduce((a, p) => a + p.member_count, 0),
    profile_fills: profilePlans.filter((p) => p.fill_field_count).length,
    locality_groups: locPlans.length,
    locality_rows_covered: locPlans.reduce((a, p) => a + p.member_count, 0),
    standalone_repoints: repoints.length,
  },
  profiles: profilePlans,
  localities: locPlans,
  repoints,
};
writeFileSync('.audit-work/dedupe-plan.json', JSON.stringify(plan, null, 1));
console.log('plan written → .audit-work/dedupe-plan.json');
console.log(JSON.stringify(plan.summary, null, 1));
