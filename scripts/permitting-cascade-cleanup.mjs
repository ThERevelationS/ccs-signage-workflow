// Deterministic structural cleanup for cascade-blocked offices. The Ohio BBS
// certified roster is binary legal fact: a non-certified jurisdiction has no
// local building/electrical enforcement (ORC 3781). Offices already seeded
// with those roles there are phantoms by construction — the same conclusion
// the adjudicator reaches with an LLM, except this needs no model judgment.
// Writes the SAME tombstone shape adjudication produces (reversible: archive
// + not_applicable_roles + change log) and emits the same provider_resolution
// boost so researchers find who actually covers the duty. Dry-run default;
// --apply writes. Roles outside building/electrical are never touched.
import { readFileSync } from 'node:fs';
import { enqueue } from './lib/outbox.mjs';
import { mirrorApply, getMirror } from './lib/entity-mirror.mjs';
import { buildResolutionPatch } from './lib/needs-review-adjudication.mjs';
import { ohioCertifiedDept } from './lib/rosters/certified-depts.mjs';
import { addBoostsOnce } from './lib/research-boost.mjs';

const APPLY = process.argv.includes('--apply');
const CASCADE_BLOCKED = new Set(['building', 'electrical_permit', 'electrical_inspection']);
const mirror = getMirror('localities');
const rows = mirror?.rows || [];
const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Scope is deliberately narrow. NEVER touched: staff_verified offices (proof
// beats roster inference — verified county/state/contract providers are the
// coverage answer itself), needs_recheck (they carry evidence history), any
// office with evidence rows, and any real-named provider (county/state/
// bureau/corporation/division offices are coverage, not phantoms). Only
// zero-evidence template stubs in needs_verification — rows the seeder
// synthesized from role applicability with no observation behind them —
// are structurally impossible enough to resolve without a model.
const PROVIDER_WORDS = /county|state|corporation|division|bureau|inc|llc|national|resources/i;
const plan = [];
for (const loc of rows) {
  if (loc?.duplicate_of || String(loc?.state || '').toUpperCase() !== 'OH') continue;
  if (ohioCertifiedDept(loc.name)) continue;
  const ln = norm(loc.name).replace(/ (city|village|twp|township)$/, '');
  for (const o of loc.offices || []) {
    if ((o.authority_verification_status || '') !== 'needs_verification') continue;
    if ((o.authority_evidence || []).length) continue;
    const blocked = (o.authority_roles || []).filter((r) => CASCADE_BLOCKED.has(r));
    const already = Object.keys(o.not_applicable_roles || {});
    const todo = blocked.filter((r) => !already.includes(r));
    if (!todo.length) continue;
    const on = norm(o.name);
    const template = (on.startsWith(ln) || /^(electrical|building|zoning|sign|permit)/.test(on)) && !PROVIDER_WORDS.test(o.name || '');
    if (!template) continue;
    plan.push({ loc, office: o, roles: todo });
  }
}
console.log(`non-certified OH localities scanned; offices with cascade-blocked roles: ${plan.length}`);
const byAction = { archive: 0, strip: 0 };
for (const p of plan) {
  const remaining = (p.office.authority_roles || []).filter((r) => !p.roles.includes(r));
  byAction[remaining.length ? 'strip' : 'archive']++;
}
console.log(`would archive fully: ${byAction.archive} | strip roles partially: ${byAction.strip}`);
if (!APPLY) {
  console.log('sample:', JSON.stringify({ jurisdiction: plan[0]?.loc?.name, office: plan[0]?.office?.name, roles: plan[0]?.roles }, null, 1));
  console.log('dry-run — rerun with --apply');
  process.exit(0);
}
const boosts = [];
let written = 0, errors = 0;
for (const { loc, office, roles } of plan) {
  const county = String(loc.county_name || loc.parent_county_name || '').replace(/\s+county$/i, '');
  const countyCertified = county && ohioCertifiedDept(`${county} County`) || (county && ohioCertifiedDept(county));
  const covering = countyCertified ? `${county} County building department` : 'the Ohio Division of Industrial Compliance (state)';
  const verdict = {
    verdict: 'covered_elsewhere', confidence: 1.0, roles_resolved: roles,
    reason: `${loc.name} is not on the Ohio Board of Building Standards certified-jurisdiction roster, so building/electrical enforcement is not local by law (ORC 3781) — it falls to ${covering}. Deterministic structural resolution; no local office can exist for these roles.`,
    evidence_quotes: [], structural_fact_keys: ['ohio_bbs_certification'],
    covering_office_name: covering, covering_source_url: null,
  };
  try {
    const patch = buildResolutionPatch(loc, office.id || office.name, verdict, { by: 'cascade-structural-cleanup' });
    if (patch.error) { errors++; continue; }
    enqueue({ entity: 'PermitLocality', op: 'update', id: loc.id, data: patch.data, priority: 1, mirror: 'localities', note: `cascade structural cleanup — ${office.name}` });
    mirrorApply('localities', { id: loc.id, ...patch.data });
    written++;
  } catch { errors++; }
}
// One provider-resolution boost per affected county — find who actually
// covers these duties so future adjudications have quotable coverage proof.
const counties = new Set(plan.map((p) => `${p.loc.county_name || p.loc.parent_county_name || ''}|${p.loc.state}`));
const allLocs = rows;
for (const c of counties) {
  const [countyName, state] = c.split('|');
  const bare = String(countyName || '').replace(/\s+county$/i, '').trim();
  if (!bare) continue;
  const countyLoc = allLocs.find((l) => l.state === state && new RegExp(`^${bare} county`, 'i').test(l.name || ''));
  if (!countyLoc) continue;
  boosts.push({
    type: 'provider_resolution', locality_id: countyLoc.id, jurisdiction: countyLoc.name, state: countyLoc.state,
    finding: { type: 'provider_resolution', roles: ['building', 'electrical_permit', 'electrical_inspection'], offices: [], reason: `Non-certified townships in ${bare} County were structurally resolved — find the county/state/contracted provider that actually issues building and electrical permits for unincorporated/non-certified areas of ${bare} County, with a verbatim quote.` },
  });
}
const br = addBoostsOnce(boosts);
console.log(`offices resolved: ${written} | errors: ${errors} | county provider boosts written: ${br.filter((b) => b?.bid && !b.already).length} (of ${boosts.length} counties)`);
