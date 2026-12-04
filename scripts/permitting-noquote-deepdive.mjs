#!/usr/bin/env node
// E2-04 stage 2 — why do shape-PASSING quotes stay blocked? Runs the
// verifier's own roleEvidence gate chain over every no_quote office's role
// entries and records which gate actually fires. Also decomposes the
// quote_empty bucket: do those entries carry extraction diagnostics?
// Usage: node scripts/permitting-noquote-deepdive.mjs
import { writeFileSync } from 'node:fs';
import { loadOfficeState } from './lib/verify-office-state.mjs';
import { getMirror } from './lib/entity-mirror.mjs';
import { quoteEvidences } from './lib/evidence-shape.mjs';
import { roleEvidence, strictRoleEvidence } from './permitting-authority-verifier.mjs';

const st = loadOfficeState().offices || {};
const locs = getMirror('localities')?.rows || [];
const profiles = [...(getMirror('profiles-oh')?.rows || []), ...(getMirror('profiles-ky')?.rows || [])];
const profById = new Map(profiles.map((p) => [p.id, p]));
const locById = new Map(locs.map((l) => [l.id, l]));
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const gates = {};
const applicabilityDist = {};
const emptyDiagnostics = {};
const samples = {};

for (const [, rec] of Object.entries(st)) {
  if (!rec || rec.status !== 'needs_verification') continue;
  if (!(rec.reasons || []).includes('no_quote')) continue;
  const loc = locById.get(rec.locality_id);
  const prof = loc ? profById.get(loc.jurisdiction_profile_id) : null;
  const roles = Array.isArray(prof?.office_research?.roles) ? prof.office_research.roles : [];
  if (!roles.length) continue;
  for (const role of (Array.isArray(rec.missing_roles) && rec.missing_roles.length ? rec.missing_roles : [])) {
    const entries = roles.filter((r) => r.role === role);
    const entry = entries.find((r) => normName(r.office_name) && normName(r.office_name) === normName(rec.office_name)) || entries[0];
    if (!entry) continue;
    const q = String(entry.responsibility_quote || '').trim();
    applicabilityDist[entry.applicability || 'null'] = (applicabilityDist[entry.applicability || 'null'] || 0) + 1;
    if (!q) {
      // quote_empty: what DOES the entry carry? diagnostic fields reveal extraction behavior
      const keys = Object.keys(entry).filter((k) => entry[k] != null && entry[k] !== '');
      const keySig = keys.sort().join(',');
      emptyDiagnostics[keySig] = (emptyDiagnostics[keySig] || 0) + 1;
      (samples.quote_empty_keys ||= []).length < 3 && samples.quote_empty_keys.push({ jurisdiction: rec.jurisdiction, role, entry: JSON.stringify(entry).slice(0, 400) });
      continue;
    }
    if (!quoteEvidences(q)) continue; // stage-1 buckets already cover these
    // shape passes — run the real gate chain
    const gaps = roleEvidence(role, entry, prof);
    const strict = strictRoleEvidence ? strictRoleEvidence(role, entry, prof) : [];
    if (!gaps.length && !(strict || []).length) {
      gates.PASSES_ALL_GATES = (gates.PASSES_ALL_GATES || 0) + 1;
      if ((samples.PASSES_ALL_GATES ||= []).length < 5) samples.PASSES_ALL_GATES.push({ jurisdiction: rec.jurisdiction, office: rec.office_name, role, quote: q.slice(0, 130), url: entry.official_source_url, applicability: entry.applicability });
      continue;
    }
    for (const g of gaps) {
      const gate = g.split(':')[1] || g;
      gates[gate] = (gates[gate] || 0) + 1;
      if ((samples[gate] ||= []).length < 3) samples[gate].push({ jurisdiction: rec.jurisdiction, office: rec.office_name, entry_office: entry.office_name, role, quote: q.slice(0, 110), url: String(entry.official_source_url || '').slice(0, 90) });
    }
    for (const g of (strict || [])) {
      const gate = `strict_${String(g).split(':')[1] || g}`;
      gates[gate] = (gates[gate] || 0) + 1;
    }
  }
}

const report = { at: new Date().toISOString(), gates_blocking_shape_passing_quotes: Object.fromEntries(Object.entries(gates).sort((a, b) => b[1] - a[1])), entry_applicability_distribution: applicabilityDist, quote_empty_field_signatures: Object.fromEntries(Object.entries(emptyDiagnostics).sort((a, b) => b[1] - a[1]).slice(0, 8)), samples };
writeFileSync('.audit-work/e2-04-noquote-deepdive.json', JSON.stringify(report, null, 1));
console.log('gates blocking shape-passing quotes:', JSON.stringify(report.gates_blocking_shape_passing_quotes, null, 1));
console.log('applicability:', JSON.stringify(applicabilityDist));
console.log('\nsamples:');
for (const [k, arr] of Object.entries(samples)) {
  console.log(`[${k}]`);
  for (const s of arr.slice(0, 2)) console.log(' ', JSON.stringify(s).slice(0, 230));
}
