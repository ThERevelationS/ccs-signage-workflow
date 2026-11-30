// Conservative county-provider coverage cascade.
//
// The verifier may resolve a placeholder role as covered_elsewhere only when
// two independent facts are already true:
//   1. the county provider office itself is staff_verified for that exact role;
//   2. the coverage evidence names the target jurisdiction verbatim in an
//      action sentence ("Clearcreek Township electrical inspections are ...").
// County-wide/unincorporated-area language is deliberately insufficient — it
// does not prove coverage for a named incorporated municipality or township.
import { ohioCertifiedDept } from './rosters/certified-depts.mjs';

const normText = (s) => String(s || '').toLowerCase().replace(/[‐-⁓]/g, '-').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const uniq = (a) => [...new Set((a || []).filter(Boolean))];
const countyCore = (name) => normText(name).replace(/\bcounty\b$/,'').trim();
const keyFor = (state, county) => `${String(state || '').toUpperCase().trim()}|${countyCore(county)}`;

const COVERAGE_ACTION = /(\bissues?\b|\bissuing\b|\badministers?\b|\benforces?\b|\bperforms?\b|\bprovides?\b|\bhandles?\b|is responsible for|\binspects?\b|\breviews?\b|\bpermits?\b|\bpermitting\b)/i;
const BUILDING_ELECTRICAL = new Set(['building', 'electrical', 'electrical_permit', 'electrical_inspection']);

/** True only when the full jurisdiction name appears as a bounded phrase. */
export function jurisdictionNamedVerbatim(text, jurisdictionName) {
  const needle = normText(jurisdictionName);
  if (!needle) return false;
  const hay = ` ${normText(text)} `;
  const paddedNeedle = ` ${needle} `;
  let at = hay.indexOf(paddedNeedle);
  while (at >= 0) {
    // Similar-name guard: "North Alpha Township" is not "Alpha Township",
    // and "Carroll County" is not the village/city named "Carroll". Plain
    // substring boundaries alone cannot see those proper-name extensions.
    const before = hay.slice(0, at).trim().split(' ').filter(Boolean);
    const after = hay.slice(at + paddedNeedle.length).trim().split(' ').filter(Boolean);
    const prior = before.at(-1) || '';
    const next = after[0] || '';
    const prefixed = /^(north|south|east|west|upper|lower|new)$/.test(prior);
    const kindExtended = ['county', 'township', 'city', 'village', 'borough'].includes(next) && !needle.endsWith(` ${next}`);
    if (!prefixed && !kindExtended) return true;
    at = hay.indexOf(paddedNeedle, at + 1);
  }
  return false;
}

/**
 * Coverage must both act like permitting/enforcement and name this jurisdiction
 * IN COVERAGE POSITION. A provider name ("Lima/Allen County Building
 * Department") or street address ("...CO Road G, Bryan") can mention a city
 * verbatim without saying that city is covered; those mentions are leads, not
 * coverage evidence.
 */
export function explicitCoverageEvidence(text, jurisdictionName) {
  const raw = String(text || '');
  if (!COVERAGE_ACTION.test(raw) || !jurisdictionNamedVerbatim(raw, jurisdictionName)) return false;
  const needle = normText(jurisdictionName);
  const hay = ` ${normText(raw)} `;
  const paddedNeedle = ` ${needle} `;
  let at = hay.indexOf(paddedNeedle);
  while (at >= 0) {
    const before = hay.slice(0, at).trim().split(' ').filter(Boolean);
    const after = hay.slice(at + paddedNeedle.length).trim().split(' ').filter(Boolean);
    const prior = before.at(-1) || '';
    const next = after[0] || '';
    const prefixed = /^(north|south|east|west|upper|lower|new)$/.test(prior);
    const kindExtended = ['county', 'township', 'city', 'village', 'borough'].includes(next) && !needle.endsWith(` ${next}`);
    if (!prefixed && !kindExtended) {
      const pre = before.slice(-6).join(' ');
      const post = after.slice(0, 5).join(' ');
      // "permits in/for/within X", "X is served/covered by...", or the
      // jurisdiction immediately attaching to the duty noun ("X building
      // permits") count. Bare mentions inside names/addresses do not.
      const prepCoverage = /(?:^| )(in|within|for|throughout|inside|serving|serves|served|covers|covered|covering|including|under)( [a-z0-9]+){0,4}$/.test(pre);
      const postCoverage = /^(is|are)( served| covered| administered| permitted| inspected| enforced)/.test(post)
        || /^(building|electrical|zoning|sign|road|street|right of way|permits?|inspections?)/.test(post);
      if (prepCoverage || postCoverage) return true;
    }
    at = hay.indexOf(paddedNeedle, at + 1);
  }
  return false;
}

/** Index verified provider offices on county-type PermitLocality rows. */
export function buildCountyOfficeIndex(localities) {
  const map = new Map();
  for (const loc of localities || []) {
    const type = String(loc?.jurisdiction_type || loc?.type || '').toLowerCase();
    if (type !== 'county' || loc?.duplicate_of) continue;
    const key = keyFor(loc.state, loc.name);
    const list = map.get(key) || [];
    for (const o of loc.offices || []) {
      if (o?.authority_verification_status !== 'staff_verified') continue;
      if (!Array.isArray(o.authority_roles) || !o.authority_roles.length) continue;
      if (list.some((x) => normText(x.name) === normText(o.name))) continue;
      list.push({
        name: o.name,
        office_id: o.id || null,
        roles: [...o.authority_roles],
        county_locality_id: loc.id || null,
        county_name: loc.name,
        state: loc.state,
      });
    }
    if (list.length) map.set(key, list);
  }
  return map;
}

export function countyProvidersFor(loc, countyOfficeIndex) {
  const type = String(loc?.jurisdiction_type || loc?.type || '').toLowerCase();
  if (type === 'county') return [];
  const names = String(loc?.county_name || loc?.parent_county_name || '').split('/').map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const name of names) {
    for (const p of countyOfficeIndex?.get(keyFor(loc.state, name)) || []) {
      if (!out.some((x) => normText(x.name) === normText(p.name))) out.push(p);
    }
  }
  return out;
}

function providerEntryMatch(entry, providerName) {
  const provider = normText(providerName);
  if (!provider || provider.split(' ').length < 2) return false;
  return [entry?.office_name, entry?.label].map(normText).filter(Boolean)
    .some((n) => n === provider || n.includes(provider) || provider.includes(n));
}

function evidenceCandidates(countyProfile, role, provider) {
  const rows = Array.isArray(countyProfile?.office_research?.roles) ? countyProfile.office_research.roles : [];
  return rows.filter((e) => e?.role === role
    && String(e?.applicability) === 'potentially_applicable'
    && /^https?:\/\//i.test(String(e?.official_source_url || ''))
    && String(e?.responsibility_quote || '').trim().length >= 30
    && providerEntryMatch(e, provider.name));
}

/**
 * Return role-level coverage proofs for one unverified local office. The shape
 * is deliberately small and deterministic so the verifier can group it into
 * adjudication-compatible covered_elsewhere patches.
 */
export function countyCoverageForOffice({ loc, office, providers = [], countyProfile = null }) {
  const out = [];
  if (!loc || !office || !Array.isArray(office.authority_roles)) return out;
  const ohioCertified = String(loc.state || '').toUpperCase() === 'OH' && ohioCertifiedDept(loc.name);
  for (const role of uniq(office.authority_roles)) {
    // Same Ohio certified-jurisdiction guard as adjudication: a certified
    // jurisdiction cannot push building/electrical duties back to county/state.
    if (ohioCertified && BUILDING_ELECTRICAL.has(role)) continue;
    for (const provider of providers) {
      if (!provider.roles.includes(role)) continue;
      const hit = evidenceCandidates(countyProfile, role, provider)
        .find((e) => explicitCoverageEvidence(e.responsibility_quote, loc.name));
      if (hit) {
        out.push({
          role,
          provider_name: provider.name,
          provider_office_id: provider.office_id,
          county_name: provider.county_name,
          quote: String(hit.responsibility_quote || '').trim(),
          source_url: String(hit.official_source_url || '').trim(),
        });
        break;
      }
    }
  }
  return out;
}

/** Group role proofs into one verdict-shaped object per covering provider. */
export function coverageVerdicts(coverage, { confidence = 0.99 } = {}) {
  const groups = new Map();
  for (const c of coverage || []) {
    const key = normText(c.provider_name);
    if (!groups.has(key)) groups.set(key, { provider: c, items: [] });
    groups.get(key).items.push(c);
  }
  return [...groups.values()].map(({ provider, items }) => ({
    verdict: 'covered_elsewhere',
    confidence,
    roles_resolved: items.map((x) => x.role),
    reason: `${provider.provider_name} is staff_verified for ${items.map((x) => x.role).join(', ')} and its official coverage evidence explicitly names the jurisdiction.`,
    evidence_quotes: uniq(items.map((x) => x.quote)).slice(0, 5),
    covering_office_id: provider.provider_office_id || null,
    covering_office_name: provider.provider_name,
    covering_source_url: provider.source_url,
    coverage_details: items,
  }));
}
