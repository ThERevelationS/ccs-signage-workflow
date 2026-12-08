// Pure Ohio statutory right-of-way authority resolution.
// ORC 5535.01(C): township roads — all public highways other than state or
// county roads — are maintained by the board of township trustees.
// ORC 723.01: the legislative authority of a municipal corporation has care,
// supervision, and control of public highways, streets, avenues, alleys,
// sidewalks, public grounds, bridges, aqueducts, and viaducts within it.
// These resolve right_of_way only; road-class nuance (state/county roads
// inside a township) is handled by any already-verified coverage, which wins.
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';
import { normalizeOfficeArchiveName } from './office-archive.mjs';
import { scanSteps } from '../../src/components/permitting/jurisdictionPermitBridge.js';
import { AUTHORITY_ROLE_LABELS, STATUTORY_ROW_VERIFIER_ID } from './oh-bbs-registry.mjs';

export const STATUTORY_ROW_VERIFIER = STATUTORY_ROW_VERIFIER_ID;
export const ORC_ROW_TOWNSHIP_URL = 'https://codes.ohio.gov/ohio-revised-code/section-5535.01';
export const ORC_ROW_MUNICIPAL_URL = 'https://codes.ohio.gov/ohio-revised-code/section-723.01';
export const ORC_ROW_TOWNSHIP_QUOTE = 'ORC 5535.01(C): "Township roads include all public highways other than state or county roads. The board of township trustees shall maintain all such roads within its township."';
export const ORC_ROW_MUNICIPAL_QUOTE = 'ORC 723.01: "the legislative authority of a municipal corporation shall have the care, supervision, and control of the public highways, streets, avenues, alleys, sidewalks, public grounds, bridges, aqueducts, and viaducts within the municipal corporation."';
export const KRS_ROW_MUNICIPAL_URL = 'https://law.justia.com/codes/kentucky/2024/chapter-178/section-178-010/';
export const KRS_ROW_MUNICIPAL_QUOTE = 'KRS 178.010(2): "Nothing in this chapter shall be construed to take from the jurisdiction or control of the legislative body of any incorporated city any road, bridge, landing or wharf, or any other thing exclusively under the jurisdiction or control of the city." (City streets are under the exclusive control of the city — City of Pioneer Village v. Bullitt County, 104 S.W.3d 757 (Ky. 2003).)';
export const KY_ROW_VERIFIER = 'ky-statutory-row';
export const ORC_ROW_COUNTY_URL = 'https://codes.ohio.gov/ohio-revised-code/section-5543.01';
export const ORC_ROW_COUNTY_QUOTE = 'ORC 5543.01(A)(1): the county engineer has general charge of "Construction, reconstruction, improvement, maintenance, and repair of all bridges and highways within the engineer\'s county, under the jurisdiction of the board of county commissioners".';
export const KRS_ROW_COUNTY_URL = 'https://law.justia.com/codes/kentucky/2024/chapter-178/section-178-010/';
export const KRS_ROW_COUNTY_QUOTE = 'KRS 178.010(1)(b): "County roads are public roads which have been formally accepted by the fiscal court of the county as a part of the county road system" — the fiscal court holds jurisdiction over county roads (City of Pioneer Village v. Bullitt County, 104 S.W.3d 757 (Ky. 2003)).';

export const isStatutoryVerified = (office) => office?.authority_verified_by === STATUTORY_ROW_VERIFIER || office?.verified_by === STATUTORY_ROW_VERIFIER;

const clean = (s) => String(s || '').trim();
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hasRole = (o, role) => (o?.authority_roles || []).includes(role);
const hasNA = (o, role) => Object.prototype.hasOwnProperty.call(o?.not_applicable_roles || {}, role);
const officeKey = (o) => o?.id || o?.name;

const typeOf = (loc) => (/township/i.test(loc?.jurisdiction_type || '') || /township/i.test(loc?.name || '') ? 'township'
  : (/county/i.test(loc?.jurisdiction_type || '') || /county/i.test(loc?.name || '') ? 'county'
    : (/village/i.test(loc?.jurisdiction_type || '') ? 'village'
      : (/city/i.test(loc?.jurisdiction_type || '') ? 'city' : null))));

const municipalDisplay = (loc, type) => {
  const base = clean(loc.name).replace(/^(village|city) of\s+/i, '').replace(/\s+(city|village|township)$/i, '');
  return type === 'village' ? `Village of ${base}` : type === 'city' ? `City of ${base}` : base;
};

// Resolve the statutory right-of-way provider for an Ohio locality.
// Counties are left to the county-engineer cascade path.
export function resolveRowProvider(loc) {
  const skip = (reason) => ({ status: 'skip', reason });
  const state = String(loc?.state || '').toUpperCase();
  if (!loc || (state !== 'OH' && state !== 'KY')) return skip('unsupported_state');
  const type = typeOf(loc);
  // Paper townships are nominal only — they have no trustees or government;
  // their roads are the encompassing municipality's streets.
  if (/paper|no permitting authority/i.test(String(loc.name || ''))) return skip('paper_township');
  if (state === 'KY') {
    // Kentucky has no townships. KRS 178.010(2) reserves city streets to the
    // city legislative body; county rows stay on the fiscal-court path.
    if (type === 'city' || type === 'village' || (!/county/i.test(String(loc?.jurisdiction_type || '')) && type === null)) {
      return {
        status: 'resolved', basis: 'statutory_municipal_streets_ky', provider_kind: 'municipal',
        provider_name: `${municipalDisplay(loc, type === 'village' ? 'village' : 'city')} — Streets & Right-of-Way`, provider_type: 'government',
        quote: KRS_ROW_MUNICIPAL_QUOTE, source_url: KRS_ROW_MUNICIPAL_URL, verifier: KY_ROW_VERIFIER,
      };
    }
    if (type === 'county') {
      const cname = clean(loc.name).replace(/\s+county\s*$/i, '');
      return {
        status: 'resolved', basis: 'statutory_county_roads_ky', provider_kind: 'county',
        provider_name: `${cname} County Fiscal Court — Road Department`, provider_type: 'government',
        quote: KRS_ROW_COUNTY_QUOTE, source_url: KRS_ROW_COUNTY_URL, verifier: KY_ROW_VERIFIER,
      };
    }
    return skip('unknown_jurisdiction_type');
  }
  if (type === 'township') {
    return {
      status: 'resolved', basis: 'statutory_township_roads', provider_kind: 'township',
      provider_name: `${clean(loc.name)} Board of Trustees`, provider_type: 'government',
      quote: ORC_ROW_TOWNSHIP_QUOTE, source_url: ORC_ROW_TOWNSHIP_URL, verifier: STATUTORY_ROW_VERIFIER,
    };
  }
  if (type === 'village' || type === 'city') {
    return {
      status: 'resolved', basis: 'statutory_municipal_streets', provider_kind: 'municipal',
      provider_name: `${municipalDisplay(loc, type)} — Streets & Right-of-Way`, provider_type: 'government',
      quote: ORC_ROW_MUNICIPAL_QUOTE, source_url: ORC_ROW_MUNICIPAL_URL, verifier: STATUTORY_ROW_VERIFIER,
    };
  }
  if (type === 'county') {
    const cname = clean(loc.name).replace(/\s+county\s*$/i, '');
    return {
      status: 'resolved', basis: 'statutory_county_roads', provider_kind: 'county',
      provider_name: `${cname} County Engineer`, provider_type: 'government',
      quote: ORC_ROW_COUNTY_QUOTE, source_url: ORC_ROW_COUNTY_URL, verifier: STATUTORY_ROW_VERIFIER,
    };
  }
  return skip('unknown_jurisdiction_type');
}

function rowVerificationFields(loc, resolution, now) {
  const notes = `${resolution.basis} (${resolution.provider_kind} provider): ${resolution.quote} Source: ${resolution.source_url}.`;
  const date = String(now).slice(0, 10);
  return {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now,
    verified_at: now,
    authority_verified_by: resolution.verifier || STATUTORY_ROW_VERIFIER,
    verified_by: resolution.verifier || STATUTORY_ROW_VERIFIER,
    provider_type: resolution.provider_type,
    service_area: loc.name,
    data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    contact_notes: `[${resolution.verifier || STATUTORY_ROW_VERIFIER}: right_of_way verified ${date} from statute]`,
  };
}

function fillVerificationFields(existing, fields) {
  const out = { ...existing, ...fields };
  for (const f of ['contact_address', 'contact_phone', 'contact_email', 'contact_person', 'contact_website']) {
    if (clean(existing[f])) out[f] = existing[f];
  }
  out.contact_notes = `${clean(existing.contact_notes)} ${fields.contact_notes}`.trim();
  const hasContact = ['contact_phone', 'contact_email', 'contact_website', 'contact_address', 'contact_person'].some((f) => clean(out[f]));
  if (hasContact) delete out.completeness_flag;
  else out.completeness_flag = 'no_contact';
  delete out.auto_verification_gaps;
  delete out.unproven_roles;
  delete out.recheck_reason;
  delete out.recheck_at;
  return out;
}

/**
 * Statutory right_of_way resolution. Creates or promotes the statutory
 * provider office and tombstones right_of_way on every other unverified
 * office. Never touches staff_verified offices or NA tombstones.
 */
export function planRowPatch(loc, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  const lst = String(loc?.state || '').toUpperCase();
  if (!loc || (lst !== 'OH' && lst !== 'KY')) return skip('unsupported_state');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const resolution = resolveRowProvider(loc);
  if (resolution.status !== 'resolved') return skip(resolution.reason);

  const offices = [...(loc.offices || [])];
  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'right_of_way'))) return skip('already_verified');
  if (offices.some((o) => hasNA(o, 'right_of_way'))) return skip('already_resolved');
  if (!offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, 'right_of_way'))) return skip('nothing_to_do');

  const providerNorm = normName(resolution.provider_name);
  const archivedExisting = [...(loc.archived_offices || [])];
  if (archivedExisting.some((o) => normalizeOfficeArchiveName(o.name) === normalizeOfficeArchiveName(resolution.provider_name))) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const fields = rowVerificationFields(loc, resolution, now);
  const officeId = `statutory-${loc.id}-row`;
  const working = offices.map((o) => ({ ...o }));
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => r === 'right_of_way');
  let promoted = null;
  let action = 'create';
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = fillVerificationFields({ ...sameName, authority_roles: ['right_of_way'], not_applicable_roles: undefined }, fields);
    delete promoted.not_applicable_roles;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId,
      name: resolution.provider_name,
      authority_roles: ['right_of_way'],
      office_type: AUTHORITY_ROLE_LABELS.right_of_way,
      office_types: [AUTHORITY_ROLE_LABELS.right_of_way],
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      completeness_flag: 'no_contact',
      ...fields,
    };
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: archivedExisting.map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified' || !hasRole(o, 'right_of_way')) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.99, roles_resolved: ['right_of_way'],
      reason: `Ohio statute: right of way in ${loc.name} is controlled by ${resolution.provider_name} (${resolution.basis}).`,
      evidence_quotes: [resolution.quote], covering_office_name: resolution.provider_name, covering_source_url: resolution.source_url,
      cascade_tier: 'oh_statutory_row',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: STATUTORY_ROW_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === officeKey(o));
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === officeKey(o)) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${STATUTORY_ROW_VERIFIER}: right_of_way assigned to ${resolution.provider_name} (${resolution.basis})${tombstoned.length ? `; tombstoned right_of_way on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action, reason: action, data, promoted_office: promoted, tombstoned, resolution };
}

// --- Township zoning N/A from the OTA/OSU 2024 zoning map ---

export const ZONING_MAP_VERIFIER = 'oh-zoning-map';
export const ZONING_MAP_URL = 'https://assets.noviams.com/novi-file-uploads/ota/pdfs-and-documents/Misc/Township_Zoning_Map_2024.pdf';
const normCounty = (s) => String(s || '').toLowerCase().replace(/\bcounty\b/g, '').replace(/[^a-z]/g, '');
const normTwp = (s) => String(s || '').toLowerCase().replace(/\s+township\s*$/i, '').replace(/[^a-z'\- ]/g, '').replace(/\s+/g, ' ').trim();

/** High-confidence "No Zoning" set from the OTA/OSU map extraction. */
export function noZoningTownshipKeys(extraction) {
  const out = new Set();
  for (const r of extraction?.results || []) {
    if (r.status !== 'no_zoning') continue;
    // Noise-corrected entries (v2): red below 10% is boundary-line artifact, already
    // factored out — the white dominance is the evidence. Original entries need the
    // strict raw gates.
    const reclassed = r.reclass === 'boundary_noise_to_white';
    if (!reclassed && !(r.fracWhite > 0.8 && r.fracRed < 0.03)) continue;
    if (reclassed && !(r.fracWhite > 0.5)) continue;
    if (r.ambiguous && !(r.geo_dist_mi < 15 && r.geo_margin_mi > 10)) continue;
    out.add(`${normTwp(r.name)}|${normCounty(r.county)}`);
  }
  return out;
}

/**
 * Tombstones zoning as not_applicable on every unverified office of an
 * unzoned township. No provider is created — no zoning authority exists.
 */
// In an unzoned township, sign permits and local historic/design review share
// the same fate as zoning: those authorities only exist through an adopted
// zoning resolution (or a local preservation ordinance no unzoned township
// has). All three are tombstoned not_applicable together.
const UNZONED_NA_ROLES = ['zoning', 'sign_permit', 'historic_review'];

export function planZoningNaPatch(loc, noZoningKeys, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const type = typeOf(loc);
  if (type !== 'township') return skip('not_township');
  if (!noZoningKeys.has(`${normTwp(loc.name)}|${normCounty(loc.county_name)}`)) return skip('not_in_no_zoning_set');
  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  const targetRoles = UNZONED_NA_ROLES.filter((role) =>
    offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, role))
    && !offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, role))
    && !all.some((o) => hasNA(o, role)));
  if (!targetRoles.length) {
    if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'zoning'))) return skip('already_verified');
    if (all.some((o) => hasNA(o, 'zoning'))) return skip('already_resolved');
    return skip('nothing_to_do');
  }
  const targets = offices.filter((o) => o.authority_verification_status !== 'staff_verified' && (o.authority_roles || []).some((r) => targetRoles.includes(r)));

  const quote = `Ohio Township Association / OSU Extension "Township Zoning in Ohio" map (2024): ${clean(loc.name)} (${clean(loc.county_name)}) is classified "No Zoning". Under ORC 519, township zoning applies only where the township has adopted a zoning resolution.`;
  let workingLive = { ...loc, offices: offices.map((o) => ({ ...o })), archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  const tombstoned = [];
  for (const o of targets) {
    const id = officeKey(o);
    if (!(workingLive.offices || []).some((x) => officeKey(x) === id)) continue;
    const roles = (o.authority_roles || []).filter((r) => targetRoles.includes(r));
    if (!roles.length) continue;
    const verdict = {
      verdict: 'not_applicable', confidence: 0.95, roles_resolved: roles,
      reason: `${loc.name} is an unzoned township on the 2024 OTA/OSU zoning map; no township zoning resolution (or preservation ordinance) exists to administer.`,
      evidence_quotes: [quote], covering_source_url: ZONING_MAP_URL, cascade_tier: 'oh_zoning_map_na',
    };
    const patch = buildResolutionPatch(workingLive, id, verdict, { by: ZONING_MAP_VERIFIER });
    const check = validateResolutionPatch(workingLive, id, verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === id);
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === id) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, roles, archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${ZONING_MAP_VERIFIER}: ${targetRoles.join('+')} not_applicable (unzoned township per OTA/OSU 2024 map) on ${tombstoned.length} office(s)`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action: 'resolve', reason: 'resolve', data, tombstoned, evidence_url: ZONING_MAP_URL, evidence_quote: quote };
}

// --- Zoned-township zoning commission from the OTA/OSU 2024 map + ORC 519.04 ---

export const ZONING_COMMISSION_VERIFIER = 'oh-zoning-commission';
export const ORC_519_URL = 'https://codes.ohio.gov/ohio-revised-code/section-519.04';
export const ORC_519_QUOTE = 'ORC 519.04(A): "The board of township trustees of any township proceeding under sections 519.01 to 519.99 of the Revised Code, shall create and establish a township zoning commission."';

/** High-confidence "Township Zoning" set — solid-gray fill, decisive identity only. */
export function zonedTownshipKeys(extraction) {
  const out = new Set();
  for (const r of extraction?.results || []) {
    if (r.status !== 'township_zoning') continue;
    // v2 noise-corrected entries are already red-adjusted (boundary lines); original
    // entries need the strict raw red gate.
    const reclassed = r.reclass === 'boundary_noise_to_solid';
    if (!reclassed && !(r.fracSolid > 0.5 && r.fracRed < 0.05)) continue;
    if (reclassed && !(r.fracSolid > 0.5)) continue;
    if (r.ambiguous && !(r.geo_dist_mi < 15 && r.geo_margin_mi > 10)) continue;
    out.add(`${normTwp(r.name)}|${normCounty(r.county)}`);
  }
  return out;
}

/**
 * Creates/promotes the statutory zoning commission for a zoned township and
 * tombstones the zoning role on other unverified offices. Zoning-only:
 * whether the resolution regulates signs needs the resolution text, so
 * sign_permit is left to evidence.
 */
export function planZoningCommissionPatch(loc, zonedKeys, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  if (loc.duplicate_of) return skip('duplicate_locality');
  if (typeOf(loc) !== 'township') return skip('not_township');
  if (/paper|no permitting authority/i.test(String(loc.name || ''))) return skip('paper_township');
  if (!zonedKeys.has(`${normTwp(loc.name)}|${normCounty(loc.county_name)}`)) return skip('not_in_zoned_set');

  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'zoning'))) return skip('already_verified');
  if (all.some((o) => hasNA(o, 'zoning'))) return skip('already_resolved');
  if (!offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, 'zoning'))) return skip('nothing_to_do');

  const providerName = `${clean(loc.name)} Zoning Commission`;
  const providerNorm = normName(providerName);
  const archivedExisting = [...(loc.archived_offices || [])];
  if (archivedExisting.some((o) => normalizeOfficeArchiveName(o.name) === normalizeOfficeArchiveName(providerName))) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const mapQuote = `Ohio Township Association / OSU Extension "Township Zoning in Ohio" map (2024): ${clean(loc.name)} (${clean(loc.county_name)}) is classified "Township Zoning" (zoning resolution adopted under ORC 519).`;
  const date = String(now).slice(0, 10);
  const notes = `statutory_township_zoning (township provider): ${ORC_519_QUOTE} ${mapQuote} Sources: ${ORC_519_URL} ; ${ZONING_MAP_URL}. The commission exists by statute; zoning certificate applications go through the township (the trustees may appoint a zoning inspector under ORC 519.16 — contact the township hall).`;
  const fields = {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now, verified_at: now,
    authority_verified_by: ZONING_COMMISSION_VERIFIER, verified_by: ZONING_COMMISSION_VERIFIER,
    provider_type: 'government', service_area: loc.name, data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    contact_notes: `[${ZONING_COMMISSION_VERIFIER}: zoning verified ${date} — commission exists per ORC 519.04 + OTA/OSU 2024 map; contact township hall for the zoning inspector]`,
  };
  const officeId = `statutory-${loc.id}-zoning`;
  const working = offices.map((o) => ({ ...o }));
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => r === 'zoning');
  let promoted = null;
  let action = 'create';
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = fillVerificationFields({ ...sameName, authority_roles: ['zoning'], not_applicable_roles: undefined }, fields);
    delete promoted.not_applicable_roles;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId, name: providerName,
      authority_roles: ['zoning'],
      office_type: AUTHORITY_ROLE_LABELS.zoning || 'Zoning',
      office_types: [AUTHORITY_ROLE_LABELS.zoning || 'Zoning'],
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      completeness_flag: 'no_contact',
      ...fields,
    };
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: archivedExisting.map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified' || !hasRole(o, 'zoning')) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.95, roles_resolved: ['zoning'],
      reason: `Statute + map: zoning in ${loc.name} is administered by the ${providerName} (ORC 519; township zoned per OTA/OSU 2024 map).`,
      evidence_quotes: [ORC_519_QUOTE, mapQuote], covering_office_name: providerName, covering_source_url: ORC_519_URL,
      cascade_tier: 'oh_zoning_commission',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: ZONING_COMMISSION_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === officeKey(o));
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === officeKey(o)) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, roles: ['zoning'], archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${ZONING_COMMISSION_VERIFIER}: zoning assigned to ${providerName} (ORC 519.04 + OTA/OSU map)${tombstoned.length ? `; tombstoned zoning on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action, reason: action, data, promoted_office: promoted, tombstoned, evidence_url: ORC_519_URL, evidence_quote: `${ORC_519_QUOTE} ${mapQuote}`, provider_name: providerName };
}

// --- County-zoned areas: county rural zoning commission (ORC 303.04) + OTA/OSU 2024 map ---

export const COUNTY_ZONING_VERIFIER = 'oh-county-zoning';
export const ORC_303_URL = 'https://codes.ohio.gov/ohio-revised-code/section-303.04';
export const ORC_303_QUOTE = 'ORC 303.04: "The board of county commissioners of any county proceeding under sections 303.01 to 303.25 of the Revised Code, shall create and establish a county rural zoning commission."';

/** High-confidence "County Zoning" set — decisive identity only. */
export function countyZoningKeys(extraction) {
  const out = new Set();
  for (const r of extraction?.results || []) {
    if (r.status !== 'county_zoning') continue;
    if (r.ambiguous && !(r.geo_dist_mi < 15 && r.geo_margin_mi > 10)) continue;
    out.add(`${normTwp(r.name)}|${normCounty(r.county)}`);
  }
  return out;
}

/**
 * Creates/promotes the statutory county rural zoning commission for a township
 * inside county-zoned territory (ORC 303.04 — mandatory once the county zones),
 * tombstoning the zoning role on other unverified offices. Zoning-only, same
 * conservative sign-permit posture as the township lane.
 */
export function planCountyZoningPatch(loc, czKeys, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  if (loc.duplicate_of) return skip('duplicate_locality');
  if (typeOf(loc) !== 'township') return skip('not_township');
  if (/paper|no permitting authority/i.test(String(loc.name || ''))) return skip('paper_township');
  if (!czKeys.has(`${normTwp(loc.name)}|${normCounty(loc.county_name)}`)) return skip('not_in_county_zoned_set');

  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'zoning'))) return skip('already_verified');
  if (all.some((o) => hasNA(o, 'zoning'))) return skip('already_resolved');
  if (!offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, 'zoning'))) return skip('nothing_to_do');

  const countyName = clean(loc.county_name);
  const providerName = `${countyName} County Rural Zoning Commission`;
  const providerNorm = normName(providerName);
  const archivedExisting = [...(loc.archived_offices || [])];
  if (archivedExisting.some((o) => normalizeOfficeArchiveName(o.name) === normalizeOfficeArchiveName(providerName))) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const mapQuote = `Ohio Township Association / OSU Extension "Township Zoning in Ohio" map (2024): ${clean(loc.name)} (${countyName}) is classified "County Zoning" — the county administers zoning here under ORC 303.`;
  const date = String(now).slice(0, 10);
  const notes = `statutory_county_zoning (county provider): ${ORC_303_QUOTE} ${mapQuote} Sources: ${ORC_303_URL} ; ${ZONING_MAP_URL}. The commission exists by statute once the county zones; zoning certificates issue through the county zoning inspector appointed by the county commissioners (ORC 303.16) — contact the county.`;
  const fields = {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now, verified_at: now,
    authority_verified_by: COUNTY_ZONING_VERIFIER, verified_by: COUNTY_ZONING_VERIFIER,
    provider_type: 'government', service_area: loc.name, data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    contact_notes: `[${COUNTY_ZONING_VERIFIER}: zoning verified ${date} — county rural zoning commission per ORC 303.04 + OTA/OSU 2024 map; county zoning inspector administers (ORC 303.16)]`,
  };
  const officeId = `county-zoning-${loc.id}`;
  const working = offices.map((o) => ({ ...o }));
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => r === 'zoning');
  let promoted = null;
  let action = 'create';
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = fillVerificationFields({ ...sameName, authority_roles: ['zoning'], not_applicable_roles: undefined }, fields);
    delete promoted.not_applicable_roles;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId, name: providerName,
      authority_roles: ['zoning'],
      office_type: AUTHORITY_ROLE_LABELS.zoning || 'Zoning',
      office_types: [AUTHORITY_ROLE_LABELS.zoning || 'Zoning'],
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      completeness_flag: 'no_contact',
      ...fields,
    };
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: archivedExisting.map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified' || !hasRole(o, 'zoning')) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.95, roles_resolved: ['zoning'],
      reason: `Statute + map: zoning in ${loc.name} is administered by the ${providerName} (ORC 303; county-zoned per OTA/OSU 2024 map).`,
      evidence_quotes: [ORC_303_QUOTE, mapQuote], covering_office_name: providerName, covering_source_url: ORC_303_URL,
      cascade_tier: 'oh_county_zoning',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: COUNTY_ZONING_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    tombstoned.push({ office: o.name, office_id: o.id || null, roles: ['zoning'], archived: !(patch.data.offices || []).find((x) => officeKey(x) === officeKey(o)) });
  }
  const summary = `${COUNTY_ZONING_VERIFIER}: zoning -> ${providerName}; tombstoned ${tombstoned.length} office(s)`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length }].slice(-20);
  return { action, reason: 'county_zoning', data: { offices: workingLive.offices, archived_offices: workingLive.archived_offices, office_change_log }, promoted_office: promoted, tombstoned, provider_name: providerName, evidence_url: ORC_303_URL, evidence_quote: ORC_303_QUOTE, target_roles: ['zoning'] };
}
