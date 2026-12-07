// Conservative county-provider coverage cascade.
//
// The verifier may resolve a placeholder role as covered_elsewhere only when
// two independent facts are already true:
//   1. the county provider office itself is staff_verified for that exact role;
//   2. coverage evidence either
//      Tier A — names the target jurisdiction verbatim in coverage position
//      ("Clearcreek Township electrical inspections are ..."), or
//      Tier B — uses legally definitive county-scope language on an official
//      county source ("building permits in the unincorporated areas").
// Tier B is narrower in one crucial way: in Ohio/Kentucky unincorporated
// county territory is not incorporated municipal territory, so it may cascade
// only into township-type (or comparably unambiguous unincorporated) rows.
import { ohioCertifiedDept } from './rosters/certified-depts.mjs';

const normText = (s) => String(s || '').toLowerCase().replace(/[‐-⁓]/g, '-').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const uniq = (a) => [...new Set((a || []).filter(Boolean))];
const countyCore = (name) => normText(name).replace(/\bcounty\b$/,'').trim();
const keyFor = (state, county) => `${String(state || '').toUpperCase().trim()}|${countyCore(county)}`;

const COVERAGE_ACTION = /(\bissues?\b|\bissuing\b|\badministers?\b|\benforces?\b|\bperforms?\b|\bprovides?\b|\bhandles?\b|is responsible for|\binspects?\b|\breviews?\b|\bpermits?\b|\bpermitting\b)/i;
const BUILDING_ELECTRICAL = new Set(['building', 'electrical', 'electrical_permit', 'electrical_inspection']);
// Tier B generic county-scope language is enough only for duties counties
// structurally administer in unincorporated territory. Township zoning/sign
// authority is locally adopted and administered, so those roles require Tier A.
const TIER_B_ROLES = new Set([...BUILDING_ELECTRICAL, 'right_of_way']);
export const CASCADE_TIER_VERBATIM = 'verbatim_jurisdiction';
export const CASCADE_TIER_UNINCORPORATED = 'unincorporated_language';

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
      const postCoverage = /^(is|are)( served| covered| administered| permitted| inspected| enforced)\b/.test(post)
        || /^(building|electrical|zoning|sign|road|street|right of way|permits?|inspections?)\b/.test(post);
      if (prepCoverage || postCoverage) return true;
    }
    at = hay.indexOf(paddedNeedle, at + 1);
  }
  return false;
}

// ── Tier B: unincorporated/county-wide language ─────────────────────────
// User-facing legal rule: in OH/KY, county coverage of "unincorporated areas"
// is affirmative township coverage evidence. It is not evidence for a city or
// village, and it is not affirmative when the sentence negates coverage or
// limits it to a named subset of townships.
const UNINCORPORATED_COVERAGE = /\bunincorporated\b|\boutside\s+(?:the\s+)?(?:incorporated\s+)?(?:cities|villages|municipalities)\b|\bcounty[-\s]?wide\b|\bthroughout\s+the\s+county\b|\ball\s+of\s+(?:the\s+)?county\b/i;
// Tier B has its own action vocabulary because county coverage pages often say
// a regulation "applies" or a department "serves/covers" territory rather than
// using the issuing verbs Tier A expects.
const TIER_B_ACTION = /\b(?:issues?|issuing|administers?|enforces?|performs?|provides?|handles?|inspects?|inspected|reviews?|reviewed|serves?|served|serving|covers?|covered|covering|maintains?|maintained|regulates?|regulated|applies|applied|apply|permits?|permitted|permitting|authority|issued|performed|administered|enforced|provided|handled)\b|\b(?:service|services|service area|area of service|responsibility|jurisdiction|relies on|rely on)\b|(?:is|are) responsible for/i;
const ROLE_SCOPE_TOPIC = {
  sign_permit: /\bsigns?\b|\bzoning\b|\bland use\b/i,
  zoning: /\bzoning\b|\bland use\b|\bplats?\b|\bsubdivisions?\b/i,
  building: /\bbuildings?\b|\bconstruction\b|\bbuilding code\b/i,
  electrical: /\belectric(?:al|ity)?\b/i,
  electrical_permit: /\belectric(?:al|ity)?\b/i,
  electrical_inspection: /\belectric(?:al|ity)?\b/i,
  right_of_way: /\bright[-\s]?of[-\s]?way\b|\broadway\b|\broads?\b|\bstreets?\b|\bhighways?\b|\bencroach(?:ment)?\b/i,
  historic_review: /\bhistoric|\bpreservation\b|\blandmarks?\b|\barchitectural\b/i,
  planning: /\bplanning\b|\bplats?\b|\bsubdivisions?\b|\bzoning\b/i,
  transportation: /\btransportation\b|\broads?\b|\bstreets?\b|\bhighways?\b/i,
  other: /\bpermits?\b|\bpermitting\b/i,
};
// A generic "all permits in unincorporated areas" sentence can be role evidence
// only for permit-issuing roles, and only when the provider belongs to that
// role's department family. ROW/historic/planning never use the generic path.
const GENERIC_PERMIT_ROLES = new Set(['sign_permit', 'zoning', 'building', 'electrical', 'electrical_permit', 'electrical_inspection', 'other']);
const ROLE_PROVIDER_FAMILY = {
  sign_permit: /sign|zoning|planning|building|development|community|code|inspect/i,
  zoning: /zoning|planning|building|development|community|code|inspect/i,
  building: /building|housing|development|community|code|inspect|certified/i,
  electrical: /electr|building|housing|development|community|code|certified|dhbc/i,
  electrical_permit: /electr|building|housing|development|community|code|certified|dhbc/i,
  electrical_inspection: /electr|building|housing|development|community|code|certified|dhbc/i,
  other: /permit|building|planning|zoning|development/i,
};
const GENERIC_PERMIT_LANGUAGE = /\ball\s+(?:the\s+)?permits?\b|\bpermits?\s+(?:required\s+)?(?:for|in|within|throughout)\b|\bpermitting\s+(?:services?\s+)?(?:for|in|within|throughout)\b|\binspections?\s+(?:for|in|within|throughout)\b/i;

function coverageSentences(text) {
  // Extraction uses ellipses for omitted page text. Treat those as joins, not
  // sentence boundaries — otherwise "construction... in unincorporated areas"
  // loses the action half or the coverage half.
  const flat = String(text || '').replace(/\.\.\.|…/g, ' ').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  return flat.match(/[^.!?\n]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) || [flat];
}

function negatedOrLimitedScope(sentence) {
  const s = String(sentence || '');
  if (/\b(?:do|does|did|is|are|was|were|has|have|shall|will|would|could|must)\s+not\b/i.test(s)) return true;
  if (/\b(?:isn't|aren't|don't|doesn't|didn't|won't|cannot)\b/i.test(s)) return true;
  if (/\bnot\s+(?:responsible|required|authorized|issuing|administering|enforcing|performing|providing|covering|serving)\b/i.test(s)) return true;
  if (/\bno\s+(?:county[-\s]?wide\s+)?zoning\b|\bno\s+county\s+building\s+permit\b/i.test(s)) return true;
  if (/\bexcept\b|\bexcluding\b|\bother than\b|\blimited to\b/i.test(s)) return true;
  // "unincorporated areas of Alpha, Beta, and Gamma Townships" is a named
  // subset, not the legal county-wide default. Tier A can still cascade the
  // named townships; Tier B must not generalize it to unlisted townships.
  const un = s.search(/\bunincorporated\b/i);
  const tw = s.search(/\btownships?\b|\btowns?\b/i);
  if (un >= 0 && tw > un) {
    const between = s.slice(un, tw);
    if (/,|\band\b/i.test(between)) return true;
  }
  if (/\b\d+\s+of\s+(?:the\s+)?\d+\s+townships?\b/i.test(s)) return true;
  if (/\b(?:some|certain|most)\s+(?:of\s+the\s+)?townships?\b/i.test(s)) return true;
  return false;
}

function sentenceAboutRole(sentence, role, providerName) {
  if (ROLE_SCOPE_TOPIC[role]?.test(sentence)) return true;
  if (!GENERIC_PERMIT_ROLES.has(role)) return false;
  if (!GENERIC_PERMIT_LANGUAGE.test(sentence)) return false;
  return Boolean(ROLE_PROVIDER_FAMILY[role]?.test(`${sentence} ${providerName || ''}`));
}

/**
 * Tier-B coverage test: county-scope language, coverage action, and role
 * context in the SAME sentence. Negative and subset-only scope statements are
 * excluded even though they contain the same keywords.
 */
export function unincorporatedCoverageEvidence(text, role, { providerName = '' } = {}) {
  for (const sentence of coverageSentences(text)) {
    if (!UNINCORPORATED_COVERAGE.test(sentence)) continue;
    if (negatedOrLimitedScope(sentence)) continue;
    if (!TIER_B_ACTION.test(sentence)) continue;
    if (!sentenceAboutRole(sentence, role, providerName)) continue;
    return true;
  }
  return false;
}

/** True when this exact county-provider cascade is already recorded on the office. */
export function cascadeAlreadyResolved(office, role, providerName) {
  const prior = office?.not_applicable_roles?.[role];
  if (!prior || prior.verdict !== 'covered_elsewhere') return false;
  const covering = normText(prior.covering_office || '');
  const provider = normText(providerName || '');
  return Boolean(covering && provider && covering === provider);
}

/** Tier B may not generalize into incorporated municipalities or ambiguous rows. */
export function townshipCascadeLocality(loc) {
  const type = String(loc?.jurisdiction_type || loc?.type || '').toLowerCase().replace(/[_-]+/g, ' ').trim();
  const name = normText(loc?.name);
  if (/\b(county|city|village|municipality|borough|incorporated)\b/.test(type)) return false;
  if (type.includes('township')) return true;
  if (!type) {
    if (/\b(city|village|municipality|borough)\b/.test(name)) return false;
    return /\b(township|twp)\b/.test(name);
  }
  // Kentucky generally does not use townships. Only explicit unincorporated
  // types are equivalent; a bare "community"/missing type remains ambiguous.
  if (String(loc?.state || '').toUpperCase() === 'KY') {
    return ['unincorporated', 'unincorporated community', 'census designated place', 'cdp'].includes(type);
  }
  return false;
}

/** Tier-B ROW coverage belongs only to the county engineer/engineer's office. */
export function countyEngineerProvider(providerName, countyName) {
  const provider = normText(providerName);
  if (!/\bengineer\b/.test(provider)) return false;
  const core = countyCore(countyName);
  return provider.includes('county') || Boolean(core && provider.includes(core));
}

// A county-locality office that is itself a township/city/village or a generic
// "local offices" placeholder is not a county-wide provider, even if bad data
// marked it verified. Tier A remains unchanged; this guard applies only to B.
function countyLevelProvider(providerName) {
  const provider = normText(providerName);
  if (!provider || /^visit website\b/.test(provider)) return false;
  if (/\b(local|individual)\b/.test(provider) && /\b(township|city|village|municipal)\b/.test(provider)) return false;
  if (/^(township|city|village|municipal)\b/.test(provider)) return false;
  return true;
}

// Official-source discipline mirrors the verifier's county-source heuristic:
// government hosts, the county's own configured site, or a host carrying the
// county name. This rejects content farms even when extraction tagged them as
// potentially applicable.
const REJECT_HOST = /facebook|linkedin|twitter|instagram|yelp|wikipedia|blogspot|wordpress|wixsite|weebly|squarespace|google\.com|mapquest|zoominfo|yellowpages|manta|patch\.com|nextdoor|parcelvision/i;
const hostOf = (u) => { try { return new URL(u).host.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const hostMatch = (a, b) => Boolean(a && b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`)));
export function officialCountySource(url, countyProfile) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return false;
  const host = hostOf(u);
  if (!host || REJECT_HOST.test(host)) return false;
  if (/\.gov$|\.us$|ohio\.gov$|kentucky\.gov$|ky\.gov$/i.test(host)) return true;
  for (const site of [countyProfile?.website_url, countyProfile?.permitting_url, countyProfile?._manual_website_url, countyProfile?._manual_permitting_url]) {
    if (hostMatch(host, hostOf(site))) return true;
  }
  const core = countyCore(countyProfile?.name).replace(/\s+/g, '');
  const compact = host.replace(/[^a-z0-9]/g, '');
  return Boolean(core.length >= 4 && compact.includes(core));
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
 * Return role-level coverage proofs for one unverified local office. Tier A
 * (verbatim target jurisdiction) always wins; Tier B (unincorporated/county-
 * wide language) is tried only for unambiguous township-type rows and under
 * the role-specific conservative guards documented above.
 */
export function countyCoverageForOffice({ loc, office, providers = [], countyProfile = null }) {
  const out = [];
  if (!loc || !office || !Array.isArray(office.authority_roles)) return out;
  const ohioCertified = String(loc.state || '').toUpperCase() === 'OH' && ohioCertifiedDept(loc.name);
  const tierBPlace = townshipCascadeLocality(loc);
  for (const role of uniq(office.authority_roles)) {
    // Same Ohio certified-jurisdiction guard as adjudication: a certified
    // jurisdiction cannot push building/electrical duties back to county/state.
    if (ohioCertified && BUILDING_ELECTRICAL.has(role)) continue;
    for (const provider of providers) {
      if (!provider.roles.includes(role)) continue;
      // A tombstone for this same provider is the cascade already in effect.
      // Bad backfills may temporarily resurrect the role in authority_roles;
      // re-applying the same resolution only rewrites and re-logs the row.
      if (cascadeAlreadyResolved(office, role, provider.name)) continue;
      const candidates = evidenceCandidates(countyProfile, role, provider);
      const hit = candidates.find((e) => explicitCoverageEvidence(e.responsibility_quote, loc.name));
      if (hit) {
        out.push({
          role,
          provider_name: provider.name,
          provider_office_id: provider.office_id,
          county_name: provider.county_name,
          quote: String(hit.responsibility_quote || '').trim(),
          source_url: String(hit.official_source_url || '').trim(),
          cascade_tier: CASCADE_TIER_VERBATIM,
        });
        break;
      }
      if (!tierBPlace) continue;
      if (!countyLevelProvider(provider.name)) continue;
      // County-wide unincorporated language proves township coverage only for
      // building/electrical duties and county-engineer ROW. Ohio townships that
      // adopt zoning administer it themselves, so zoning/sign and every other
      // role require the jurisdiction to be named verbatim (Tier A).
      if (!TIER_B_ROLES.has(role)) continue;
      if (role === 'right_of_way' && !countyEngineerProvider(provider.name, provider.county_name)) continue;
      const tierB = candidates.find((e) => officialCountySource(e.official_source_url, countyProfile)
        && unincorporatedCoverageEvidence(e.responsibility_quote, role, { providerName: provider.name }));
      if (tierB) {
        out.push({
          role,
          provider_name: provider.name,
          provider_office_id: provider.office_id,
          county_name: provider.county_name,
          quote: String(tierB.responsibility_quote || '').trim(),
          source_url: String(tierB.official_source_url || '').trim(),
          cascade_tier: CASCADE_TIER_UNINCORPORATED,
        });
        break;
      }
    }
  }
  return out;
}

/** Group role proofs into one verdict-shaped object per covering provider+tier. */
export function coverageVerdicts(coverage, { confidence = 0.99 } = {}) {
  const groups = new Map();
  for (const c of coverage || []) {
    const tier = c.cascade_tier || CASCADE_TIER_VERBATIM;
    const key = `${normText(c.provider_name)}|${tier}`;
    if (!groups.has(key)) groups.set(key, { provider: c, tier, items: [] });
    groups.get(key).items.push(c);
  }
  return [...groups.values()].map(({ provider, tier, items }) => ({
    verdict: 'covered_elsewhere',
    confidence: tier === CASCADE_TIER_UNINCORPORATED ? Math.min(confidence, 0.95) : confidence,
    cascade_tier: tier,
    roles_resolved: items.map((x) => x.role),
    reason: tier === CASCADE_TIER_UNINCORPORATED
      ? `${provider.provider_name} is staff_verified for ${items.map((x) => x.role).join(', ')} and its official county coverage evidence uses unincorporated/county-wide language, which is affirmative township coverage for this building/electrical/right-of-way role in Ohio/Kentucky.`
      : `${provider.provider_name} is staff_verified for ${items.map((x) => x.role).join(', ')} and its official coverage evidence explicitly names the jurisdiction.`,
    evidence_quotes: uniq(items.map((x) => x.quote)).slice(0, 5),
    covering_office_id: provider.provider_office_id || null,
    covering_office_name: provider.provider_name,
    covering_source_url: provider.source_url || items[0]?.source_url || null,
    coverage_details: items,
  }));
}
