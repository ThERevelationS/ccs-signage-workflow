#!/usr/bin/env node
// Export the deterministic residue as a human call list.
//
// Every locality/role pair that no statute, registry, or map lane could
// resolve lands here, grouped state -> county -> locality so a caller can
// batch by geography. Each row carries the best phone lead the fleet has
// already found (even unverified offices are useful contact leads), which
// roles are still open, and a suggested question script.
//
// A role counts as RESOLVED when any office carries it staff_verified, or
// when every office that held it has it in not_applicable_roles (the NA
// tombstones). Anything else — needs_verification, needs_recheck, never
// researched, or no office at all — is a gap a phone call can close.
import fs from 'node:fs';

const ROLES = ['sign_permit', 'zoning', 'building', 'electrical_permit', 'electrical_inspection', 'right_of_way', 'historic_review'];
const canon = (r) => String(r || '').replace(/_2$/, '');

const rows = JSON.parse(fs.readFileSync('.audit-work/mirrors/localities.json', 'utf8'));
const arr = Array.isArray(rows) ? rows : (rows.rows || Object.values(rows));

const phoneOf = (o) => {
  for (const k of Object.keys(o || {})) {
    if (/phone/i.test(k) && typeof o[k] === 'string' && /\d{3}/.test(o[k])) return o[k];
  }
  return null;
};

const asArr = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.keys(v).filter((k) => v[k]) : []);

const roleState = (loc, role) => {
  const live = loc.offices || [];
  const all = [...live, ...(loc.archived_offices || [])];
  let verified = false, tombstoned = false;
  for (const o of live) {
    if (asArr(o.authority_roles).map(canon).includes(role) && o.authority_verification_status === 'staff_verified') verified = true;
  }
  for (const o of all) {
    if (asArr(o.not_applicable_roles).map(canon).includes(role)) tombstoned = true;
  }
  if (verified) return 'verified';
  if (tombstoned) return 'na';
  return 'gap';
};

const out = [];
for (const loc of arr) {
  if (!['OH', 'KY'].includes(loc.state)) continue;
  if (loc.duplicate_of) continue;
  if (loc.not_permitting || /paper|no permitting authority/i.test(String(loc.name || ""))) continue;
  const gaps = ROLES.filter((r) => roleState(loc, r) === 'gap');
  if (!gaps.length) continue;

  // best phone lead: prefer offices whose names look like government functions
  let bestPhone = null, bestOffice = null;
  const offices = loc.offices || [];
  const ranked = [...offices].sort((a, b) => {
    const score = (o) => /zoning|building|planning|permits?|clerk|fiscal|trustee|engineer|admin/i.test(o.name || '') ? 1 : 0;
    return score(b) - score(a);
  });
  for (const o of ranked) {
    const p = phoneOf(o);
    if (p) { bestPhone = p; bestOffice = o.name; break; }
  }

  const type = loc.type || loc.locality_type || '';
  const scripts = [];
  if (gaps.includes('zoning') || gaps.includes('sign_permit')) {
    scripts.push(type === 'township'
      ? 'Ask: does the township have a zoning resolution, and who is the zoning inspector? Do signs require a permit?'
      : 'Ask: does the city have zoning, who administers it, and are sign permits required?');
  }
  if (gaps.includes('building')) scripts.push('Ask: who enforces the building code here — the city, the county, or the state?');
  if (gaps.some((r) => r.startsWith('electrical'))) scripts.push('Ask: who performs electrical plan review/inspections — local inspector, a bureau, or the state?');
  if (gaps.includes('right_of_way')) scripts.push('Ask: who issues right-of-way permits?');
  if (gaps.includes('historic_review')) scripts.push('Ask: is there a local historic preservation commission or design review board?');

  out.push({
    state: loc.state,
    county: loc.county_name || '',
    locality: loc.name,
    type,
    gap_roles: gaps.join('; '),
    offices_on_file: offices.length,
    best_phone: bestPhone || '',
    phone_source_office: bestOffice || '',
    suggested_questions: scripts.join(' '),
    research_notes: String(loc.research_notes || '').replace(/[\r\n]+/g, ' ').slice(0, 200),
  });
}

out.sort((a, b) => a.state.localeCompare(b.state) || a.county.localeCompare(b.county) || a.locality.localeCompare(b.locality));

const esc = (v) => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
const header = Object.keys(out[0] || {});
const csv = [header.join(','), ...out.map((r) => header.map((h) => esc(String(r[h] ?? ''))).join(','))].join('\n');
fs.writeFileSync('.audit-work/call-list.csv', csv);

// county-grouped summary
const byCounty = {};
for (const r of out) {
  const k = `${r.state}|${r.county}`;
  byCounty[k] = byCounty[k] || { rows: 0, withPhone: 0, roles: {} };
  byCounty[k].rows++;
  if (r.best_phone) byCounty[k].withPhone++;
  for (const g of r.gap_roles.split('; ')) byCounty[k].roles[g] = (byCounty[k].roles[g] || 0) + 1;
}
const md = ['# Permitting call list — residue summary', '',
  `Total localities with open roles: **${out.length}**`,
  `With a phone lead already on file: **${out.filter((r) => r.best_phone).length}**`, '',
  '| State | County | Localities | With phone | Top open roles |', '|---|---|---|---|---|'];
for (const [k, v] of Object.entries(byCounty).sort()) {
  const [st, co] = k.split('|');
  const top = Object.entries(v.roles).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([r, n]) => `${r} (${n})`).join(', ');
  md.push(`| ${st} | ${co || '—'} | ${v.rows} | ${v.withPhone} | ${top} |`);
}
fs.writeFileSync('.audit-work/call-list-summary.md', md.join('\n'));

const roleTally = {};
for (const r of out) for (const g of r.gap_roles.split('; ')) roleTally[g] = (roleTally[g] || 0) + 1;
console.log(JSON.stringify({ total_rows: out.length, with_phone: out.filter((r) => r.best_phone).length, role_gaps: roleTally, files: ['.audit-work/call-list.csv', '.audit-work/call-list-summary.md'] }, null, 1));
