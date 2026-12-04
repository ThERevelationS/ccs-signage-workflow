#!/usr/bin/env node
// E2-04 — no_quote evidence diagnosis. 12,784 needs_verification office×reason
// mentions are no_quote: research exists but the verifier finds no quotable
// responsibility passage. WHY? This script classifies every no_quote office
// into the failure mode its evidence actually exhibits:
//
//   role_absent        — the profile's research has no entry for the missing role at all
//   quote_empty        — entries exist but responsibility_quote is empty/missing
//   quote_title_only   — quote is a page title/nav label (fails titleOnly)
//   quote_off_topic    — quote carries no permitting-topic vocabulary
//   quote_inert        — topic present but no action verb and too short (boilerplate)
//   quote_passes_shape — quote PASSES quoteEvidences yet the office is still blocked
//                        (downstream gate: role-office coherence, applicability, …)
//   no_research_obj    — profile missing / no office_research at all
//
// Distribution + samples answer the masterplan question: thin pages,
// js-rendered content, extraction windows, or validator mismatch?
// Usage: node scripts/permitting-noquote-diagnosis.mjs [--samples N]
import { writeFileSync } from 'node:fs';
import { loadOfficeState } from './lib/verify-office-state.mjs';
import { getMirror } from './lib/entity-mirror.mjs';
import { quoteEvidences, titleOnly, QUOTE_TOPIC, QUOTE_ACTION } from './lib/evidence-shape.mjs';

const SAMPLES = Number(process.argv[process.argv.indexOf('--samples') + 1]) || 4;

const st = loadOfficeState().offices || {};
const locs = getMirror('localities')?.rows || [];
const profiles = [...(getMirror('profiles-oh')?.rows || []), ...(getMirror('profiles-ky')?.rows || [])];
const profById = new Map(profiles.map((p) => [p.id, p]));
const locById = new Map(locs.map((l) => [l.id, l]));

const dist = {};
const samples = {};
const officeAttempts = {};
let examined = 0, roleExaminations = 0;

function classify(roleEntry) {
  if (!roleEntry) return 'role_absent';
  const q = String(roleEntry.responsibility_quote || '').trim();
  if (!q) return 'quote_empty';
  if (quoteEvidences(q)) return 'quote_passes_shape';
  if (!QUOTE_TOPIC.test(q)) return 'quote_off_topic';
  if (titleOnly(q)) return 'quote_title_only';
  if (!QUOTE_ACTION.test(q) && q.length < 60) return 'quote_inert';
  return 'quote_other_fail';
}

for (const [key, rec] of Object.entries(st)) {
  if (!rec || rec.status !== 'needs_verification') continue;
  if (!(rec.reasons || []).includes('no_quote')) continue;
  examined++;
  const loc = locById.get(rec.locality_id);
  const prof = loc ? profById.get(loc.jurisdiction_profile_id) : null;
  const research = prof?.office_research;
  const roles = Array.isArray(research?.roles) ? research.roles : [];
  if (!research || !roles.length) {
    dist.no_research_obj = (dist.no_research_obj || 0) + 1;
    if (!(samples.no_research_obj ||= []).push({ jurisdiction: rec.jurisdiction, office: rec.office_name })) {}
    continue;
  }
  const missing = Array.isArray(rec.missing_roles) && rec.missing_roles.length ? rec.missing_roles : [null];
  // office verdict = worst (most fixable-first) classification across its missing roles
  const perRole = [];
  for (const role of missing) {
    roleExaminations++;
    const entries = roles.filter((r) => r.role === role);
    // prefer an entry matching the office name; otherwise any entry for the role
    const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const entry = entries.find((r) => normName(r.office_name) && normName(r.office_name) === normName(rec.office_name)) || entries[0] || null;
    const cls = classify(entry);
    perRole.push({ role, cls, quote: entry ? String(entry.responsibility_quote || '').slice(0, 140) : null, entries: entries.length });
  }
  // count each role examination in the distribution (volume of work blocked)
  for (const pr of perRole) {
    dist[pr.cls] = (dist[pr.cls] || 0) + 1;
    const arr = (samples[pr.cls] ||= []);
    if (arr.length < SAMPLES) arr.push({ jurisdiction: rec.jurisdiction, office: rec.office_name, role: pr.role, quote: pr.quote, entries_for_role: pr.entries });
  }
  officeAttempts[rec.attempts || 0] = (officeAttempts[rec.attempts || 0] || 0) + 1;
}

// quote-length stats for the passing/failing split
const report = {
  at: new Date().toISOString(),
  offices_examined: examined,
  role_examinations: roleExaminations,
  classification_distribution: Object.fromEntries(Object.entries(dist).sort((a, b) => b[1] - a[1])),
  attempts_distribution: Object.fromEntries(Object.entries(officeAttempts).sort((a, b) => Number(a[0]) - Number(b[0]))),
  samples,
};
writeFileSync('.audit-work/e2-04-noquote-diagnosis.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.classification_distribution, null, 1));
console.log('offices:', examined, '· role examinations:', roleExaminations);
console.log('attempts histogram:', JSON.stringify(report.attempts_distribution));
console.log('\n— samples —');
for (const [cls, arr] of Object.entries(samples)) {
  console.log(`\n[${cls}]`);
  for (const s of arr.slice(0, 2)) console.log(' ', JSON.stringify(s).slice(0, 220));
}
