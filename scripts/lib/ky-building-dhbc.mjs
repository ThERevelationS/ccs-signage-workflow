// Kentucky building authority from the DHBC per-county inspector sheets
// (dhbc.ky.gov/Documents/<County> County.pdf) — the Department of Housing,
// Buildings and Construction's own published reference for who enforces the
// Kentucky Building Code in each county.
//
// Two resolutions:
//   no_program   — the sheet lists no local building inspector. Per DHBC,
//                  "all construction projects, except single-family dwellings,
//                  in those jurisdictions that do not have a local building
//                  inspection program, shall be submitted to the Division of
//                  Building Codes Enforcement." State fallback, like the
//                  electrical one — the department's own rule, not inference.
//   county_rows  — the sheet names the county's local building inspector;
//                  county rows (unincorporated area) resolve to that inspector.
//                  City rows are NOT resolved here: city coverage inside a
//                  county program varies and needs the explicit sheet mention.
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';
import { scanSteps } from '../../src/components/permitting/jurisdictionPermitBridge.js';
import { AUTHORITY_ROLE_LABELS } from './oh-bbs-registry.mjs';

export const KY_BUILDING_VERIFIER = 'ky-dhbc-building';
export const KY_BUILDING_STATE_URL = 'https://dhbc.ky.gov/newstatic_info.aspx?static_id=333';
export const KY_STATE_QUOTE = 'Kentucky DHBC: "All construction projects, except single-family dwellings, in those jurisdictions that do not have a local building inspection program, shall be submitted to the Division of Building Codes Enforcement for review and approval prior to the start of a construction project."';
export const KY_STATE_PROVIDER = 'Kentucky Dept. of Housing, Buildings & Construction — Division of Building Codes Enforcement';

const clean = (s) => String(s || '').trim();
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const officeKey = (o) => o?.id || o?.name;
const hasRole = (o, role) => (o?.authority_roles || []).includes(role);
const hasNA = (o, role) => o?.not_applicable_roles?.[role]?.verdict === 'not_applicable';
const countyKeyOf = (loc) => String(loc?.county_name || '').replace(/\s*\/.*$/, '').replace(/\s+County$/i, '').trim().toLowerCase();
const isCountyRow = (loc) => /county/i.test(String(loc?.jurisdiction_type || '')) || (/county/i.test(String(loc?.name || '')) && !/county\//i.test(String(loc?.name || '')));

export function countyClassifications(classesFile) {
  const out = {};
  for (const [county, v] of Object.entries(classesFile || {})) out[county.toLowerCase()] = v.cls;
  return out;
}

const stripHeader = (s) => String(s || '').replace(/^L\s*o\s*c\s*a\s*l\s*B\s*u\s*i\s*l\s*d\s*i\s*n\s*g\s*(I\s*n\s*s\s*p\s*e\s*c\s*t\s*o\s*r)?\s*:?\s*/i, '').trim();

// Extract contact details from a sheet's local-building block.
export function parseInspectorContact(block) {
  const body = stripHeader(block);
  const phone = (body.match(/\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]\d{4}/) || [])[0] || null;
  const email = (body.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0] || null;
  const website = (body.match(/(?:https?:\/\/)?(www\.[\w.-]+\.[a-z]{2,})/i) || [])[0] || null;
  // name-ish leading text: before first phone/email/&/http, stripped of qualifiers
  let lead = body.split(/\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]\d{4}|[\w.+-]+@[\w-]+\.[\w.]+|&|http/i)[0] || '';
  lead = lead.replace(/\((includes?|including|excludes?)[^)]*\)/gi, '').replace(/[-–—,;]/g, ' ').replace(/\s+/g, ' ').trim();
  return { body, phone, email, website, lead };
}

function verificationFields(loc, now, { notes, phone, website, email }) {
  const date = String(now).slice(0, 10);
  return {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now, verified_at: now,
    authority_verified_by: KY_BUILDING_VERIFIER, verified_by: KY_BUILDING_VERIFIER,
    provider_type: 'government', service_area: loc.name, data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    ...(phone ? { contact_phone: phone } : {}),
    ...(website ? { contact_website: website.startsWith('http') ? website : `http://${website}` } : {}),
    ...(email ? { contact_email: email } : {}),
    contact_notes: `[${KY_BUILDING_VERIFIER}: building verified ${date} from the DHBC ${loc.county_name} inspector sheet]`,
  };
}

export function planKyBuildingPatch(loc, sheets, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'KY') return skip('not_kentucky');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const countyKey = countyKeyOf(loc);
  const sheet = sheets?.[countyKey];
  if (!sheet) return skip('no_sheet');
  const cls = sheet.cls;
  const countyRow = isCountyRow(loc);

  // Decide provider for this row.
  let providerName = null; let notes = null; let contact = { phone: null, website: null, email: null }; let quote = null; let sourceUrl = null;
  if (cls === 'no_program') {
    providerName = KY_STATE_PROVIDER;
    quote = KY_STATE_QUOTE;
    sourceUrl = KY_BUILDING_STATE_URL;
    notes = `state_building_fallback (state provider): ${quote} The DHBC ${loc.county_name} sheet lists no local building inspection program. Source: ${sourceUrl}.`;
    contact = { phone: '502-573-0373', website: 'https://dhbc.ky.gov', email: null };
  } else if ((cls === 'county_program_explicit' || cls === 'bare_inspector') && countyRow) {
    const info = parseInspectorContact(sheet.lb);
    const cname = clean(loc.county_name).replace(/\s*\/.*$/, '').replace(/\s+County$/i, '');
    providerName = `${cname} County Building Inspector`;
    quote = `Kentucky DHBC ${cname} County inspector sheet: "Local Building Inspector: ${info.body.slice(0, 180)}"`;
    sourceUrl = `https://dhbc.ky.gov/Documents/${encodeURIComponent(cname)}%20County.pdf`;
    notes = `county_building_program (county provider): ${quote} Source: ${sourceUrl}.`;
    contact = info;
  } else if (cls === 'county_program_explicit' && !countyRow) {
    // City rows are covered only where the sheet explicitly names them in the
    // county program's include-list (e.g. "Includes cities of Florence, Union").
    const inc = sheet.lb.match(/includ\w*\s+(?:the\s+)?(?:cities|city)\s+of[:\s]+([^)&]+)/i)
      || sheet.lb.match(/cities of[:\s]+([^)&]+)/i);
    if (!inc) return skip('city_not_in_include_list');
    const cityNames = inc[1].replace(/\band\b/gi, ',').split(',').map((x) => x.trim().toLowerCase().replace(/\s+city$/i, '')).filter((x) => x.length > 2);
    const rowName = clean(loc.name).replace(/^(city of|village of)\s+/i, '').replace(/\s+(city|village)$/i, '').trim().toLowerCase();
    if (!cityNames.some((cn) => rowName === cn || rowName.startsWith(`${cn} `))) return skip('city_not_in_include_list');
    const info = parseInspectorContact(sheet.lb);
    const cname = clean(loc.county_name).replace(/\s*\/.*$/, '').replace(/\s+County$/i, '');
    providerName = `${cname} County Building Inspector`;
    quote = `Kentucky DHBC ${cname} County inspector sheet: "Local Building Inspector: ${info.body.slice(0, 180)}" — the sheet explicitly includes ${loc.name} in the county program.`;
    sourceUrl = `https://dhbc.ky.gov/Documents/${encodeURIComponent(cname)}%20County.pdf`;
    notes = `county_building_program (county provider, city explicitly included): ${quote} Source: ${sourceUrl}.`;
    contact = info;
  } else if (cls === 'city_only' || cls === 'city_only?') {
    // A named city has the only program; every other row falls to the state.
    const info = parseInspectorContact(sheet.lb);
    const cityMatch = info.body.match(/city of ([\w\s]+?)( only|\)|–|-|—|,|$)/i) || info.body.match(/^([\w\s]+?)\s*[-–—]/);
    const cityName = cityMatch ? cityMatch[1].trim().toLowerCase() : null;
    const rowName = clean(loc.name).replace(/^(city of|village of)\s+/i, '').trim().toLowerCase();
    if (cityName && rowName.startsWith(cityName)) return skip('city_has_local_program');
    providerName = KY_STATE_PROVIDER;
    quote = KY_STATE_QUOTE;
    sourceUrl = KY_BUILDING_STATE_URL;
    notes = `state_building_fallback (state provider): ${quote} The DHBC ${loc.county_name} sheet shows a local program only for ${cityName || 'the named city'}; this jurisdiction has none. Source: ${sourceUrl}.`;
    contact = { phone: '502-573-0373', website: 'https://dhbc.ky.gov', email: null };
  } else {
    return skip(countyRow ? 'unclear_county_coverage' : 'city_row_needs_evidence');
  }

  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'building'))) return skip('already_verified');
  if (all.some((o) => hasNA(o, 'building'))) return skip('already_resolved');
  if (!offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, 'building'))) return skip('nothing_to_do');

  const providerNorm = normName(providerName);
  if ((loc.archived_offices || []).some((o) => normName(o.name) === providerNorm)) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const fields = verificationFields(loc, now, { notes, ...contact });
  const working = offices.map((o) => ({ ...o }));
  const officeId = `dhbc-${loc.id}-building`;
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => r === 'building');
  let promoted = null;
  let action = 'create';
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = { ...sameName, ...fields, authority_roles: ['building'] };
    delete promoted.not_applicable_roles;
    delete promoted.recheck_reason;
    delete promoted.recheck_at;
    delete promoted.completeness_flag;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId, name: providerName,
      authority_roles: ['building'],
      office_type: AUTHORITY_ROLE_LABELS.building || 'Building',
      office_types: [AUTHORITY_ROLE_LABELS.building || 'Building'],
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      ...fields,
    };
    if (!contact.phone && !contact.website && !contact.email) promoted.completeness_flag = 'no_contact';
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified' || !hasRole(o, 'building')) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.92, roles_resolved: ['building'],
      reason: `Kentucky DHBC county sheet: building enforcement in ${loc.name} is handled by ${providerName}.`,
      evidence_quotes: [quote], covering_office_name: providerName, covering_source_url: sourceUrl,
      cascade_tier: 'ky_dhbc_building',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: KY_BUILDING_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === officeKey(o));
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === officeKey(o)) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, roles: ['building'], archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${KY_BUILDING_VERIFIER}: building assigned to ${providerName}${tombstoned.length ? `; tombstoned building on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action, reason: action, data, promoted_office: promoted, tombstoned, provider_name: providerName, evidence_url: sourceUrl, evidence_quote: quote };
}
