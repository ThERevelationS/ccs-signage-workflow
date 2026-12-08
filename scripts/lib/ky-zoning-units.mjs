// Kentucky zoning authority from the KYTC statewide inventory of local planning
// units ("Planning Units 2010", transportation.ky.gov — the biennial-update inventory
// every planning unit reports into), cross-checked against the current KADIS county
// planning directory (kadisonline.org).
//
// Legal frame (KRS Chapter 100):
//   - Kentucky cities are NOT required to zone; zoning is optional.
//   - Zoning may exist ONLY inside a planning unit with a planning commission that
//     first adopts a comprehensive plan (KRS 100.133, 100.201). No planning unit =>
//     zoning is legally impossible.
//   - Enforcement runs through the zoning enforcement officer (KRS 100.271), in
//     practice the commission's staff.
//
// Three resolutions:
//   zoned_unit   — the city/county is covered by a unit the inventory records with
//                  zoning; zoning + sign_permit verify to that commission.
//   zoning_na    — the county's inventory record is "NONE - X County" (no planning
//                  unit exists) AND the county is absent from the current KADIS
//                  directory: zoning is statutorily impossible => zoning N/A.
//                  (sign_permit is NOT tombstoned: unlike Ohio townships, Kentucky
//                  cities hold general police powers and could regulate signs by
//                  ordinance outside zoning.)
//   everything else skips — uncertain membership is left to evidence research.
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';
import { scanSteps } from '../../src/components/permitting/jurisdictionPermitBridge.js';
import { loadKyPlanningUnits, loadKadisCounties, KYTC_UNITS_URL, KADIS_URL } from './ky-planning-units.mjs';

export const KY_ZONING_VERIFIER = 'ky-planning-units';
export { KYTC_UNITS_URL, KADIS_URL };

const KRS_QUOTE = 'KRS 100.201: land use regulations are adopted only within a planning unit; KRS 100.133: a planning commission is required for any planning unit; KRS 100.271: administration and enforcement of zoning regulations runs through the zoning enforcement officer.';

const clean = (s) => String(s || '').trim();
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const countyKeyOf = (loc) => norm(loc?.county_name).replace(/ county$/, '');
const officeKey = (o) => o?.id || o?.name;
const hasRole = (o, role) => (o?.authority_roles || []).includes(role);
const hasNA = (o, role) => o?.not_applicable_roles?.[role]?.verdict === 'not_applicable';
const isCountyRow = (loc) => /county/i.test(String(loc?.jurisdiction_type || '')) || (/county/i.test(String(loc?.name || '')) && !/county\//i.test(String(loc?.name || '')));
const cityNameOf = (loc) => norm(clean(loc?.name).replace(/^city of /i, '').replace(/\s+(city|village)$/i, ''));

function verificationFields(now, { notes, phone, website, email }) {
  const date = String(now).slice(0, 10);
  return {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now, verified_at: now,
    authority_verified_by: KY_ZONING_VERIFIER, verified_by: KY_ZONING_VERIFIER,
    provider_type: 'government', data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    ...(phone ? { contact_phone: phone } : {}),
    ...(website ? { contact_website: website.startsWith('http') ? website : `http://${website}` } : {}),
    ...(email ? { contact_email: email } : {}),
    contact_notes: `[${KY_ZONING_VERIFIER}: zoning verified ${date} from the KYTC statewide planning-unit inventory]`,
  };
}

export function planKyZoningPatch(loc, model, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'KY') return skip('not_kentucky');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const { cityMap, countyWide, noneCounties, kadis } = model;
  const ck = countyKeyOf(loc);
  const countyRow = isCountyRow(loc);
  const cname = cityNameOf(loc);

  // Jefferson County is NOT ambiguous once the Louisville Metro Land Development
  // Code is read: LDC §1.1.2 (citing KRS 100.137) puts all of Jefferson County in
  // the Louisville Metro planning unit; exactly twelve cities hold their own
  // zoning authority (Metro publishes the list), and Louisville Metro holds
  // zoning authority over everything else, including fifth/sixth-class cities.
  let providerName = null, notes = null, quote = null, sourceUrl = null, contact = {};
  let naMode = false;
  let jeffersonMode = null;
  const LDC_URL = 'https://codelibrary.amlegal.com/codes/louisvillemetro/latest/loukyldc/0-0-0-10112';
  const METRO_LIST_URL = 'https://louisvilleky.gov/government/office-planning/land-development-code';
  const SELF_ZONING_JEFFERSON = new Set(['anchorage', 'douglashills', 'graymoordevondale', 'hurstbourne', 'indianhills', 'jeffersontown', 'lyndon', 'middletown', 'prospect', 'shively', 'stmatthews', 'stregispark']);
  if (ck === 'jefferson') {
    if (countyRow) return skip('county_row_unclear');
    if (!SELF_ZONING_JEFFERSON.has(cname)) {
      providerName = 'Louisville Metro Planning Commission';
      quote = 'Louisville Metro Land Development Code §1.1.2: "Pursuant to KRS 100.137, all incorporated and unincorporated areas of Jefferson County shall be a part of said Planning Unit... Louisville Metro shall have zoning authority over all other areas in Jefferson County, including cities of the fifth and sixth classes"; Louisville Metro publishes that this city is not among the twelve cities holding their own zoning authority.';
      sourceUrl = LDC_URL;
      notes = `louisville_metro_zoning_authority: ${quote} The LDC expressly includes signage regulations among its rules. Sources: ${LDC_URL} + ${METRO_LIST_URL}.`;
      contact = { phone: '502.574.6230', email: null, website: 'https://louisvilleky.gov/government/office-planning' };
      jeffersonMode = 'metro';
    } else {
      providerName = `City of ${clean(loc.name).replace(/^city of /i, '').replace(/\s+city$/i, '')} — Planning & Zoning`;
      quote = `Louisville Metro Office of Planning publishes that ${loc.name} is one of the twelve Jefferson County cities holding their own zoning authority, adopting and administering a local Land Development Code (per KRS 100.137(3), zoning legislation in cities of the first through fourth classes is enacted by such cities).`;
      sourceUrl = METRO_LIST_URL;
      notes = `jefferson_self_zoning_city: ${quote} Zoning-only: whether the city's adopted code regulates signs as administered needs the code text. Source: ${METRO_LIST_URL}.`;
      contact = { phone: null, email: null, website: null };
      jeffersonMode = 'self';
    }
  }

  const countyZonedUnit = countyWide[ck];
  const cityUnit = cityMap[cname];
  const countyKadisPresent = [...kadis].some((k) => k.split('/').some((p) => p.trim() === ck) || k.startsWith(ck));


  if (jeffersonMode) {
    // provider/notes/roles already set from the Louisville Metro LDC chain
  } else if (!countyRow && cityUnit && cityUnit.zoned) {
    providerName = cityUnit.unit;
    quote = `KYTC statewide inventory of local planning units (biennial update): "${cityUnit.county} — ${cityUnit.unit}, Zoning: Yes ${cityUnit.zoning_coverage || ''}".`;
    sourceUrl = KYTC_UNITS_URL;
    notes = `zoned_planning_unit (commission provider): ${quote} ${KRS_QUOTE} Source: ${sourceUrl}.`;
    contact = { phone: cityUnit.phone || null, email: cityUnit.email || null, website: null };
  } else if (countyRow && countyZonedUnit && countyZonedUnit.zoned) {
    if (!countyKadisPresent) return skip('county_unit_not_confirmed_current');
    providerName = countyZonedUnit.unit;
    quote = `KYTC statewide inventory of local planning units: "${countyZonedUnit.county} — ${countyZonedUnit.unit}, Zoning: Yes ${countyZonedUnit.zoning_coverage || ''}"; county confirmed in the current KADIS planning directory.`;
    sourceUrl = KYTC_UNITS_URL;
    notes = `zoned_county_unit (commission provider): ${quote} ${KRS_QUOTE} Sources: ${sourceUrl} + ${KADIS_URL}.`;
    contact = { phone: countyZonedUnit.phone || null, email: countyZonedUnit.email || null, website: null };
  } else if (noneCounties.has(ck) && !countyKadisPresent && !cityUnit) {
    naMode = true;
    quote = `KYTC statewide inventory of local planning units records "NONE - ${loc.county_name}" (no planning unit in the county); the county is likewise absent from the current KADIS planning directory.`;
    sourceUrl = KYTC_UNITS_URL;
    notes = `zoning_not_applicable (no planning unit): ${quote} Under KRS Chapter 100 zoning exists only within a planning unit (KRS 100.133/.201), so zoning is impossible here. Sources: ${sourceUrl} + ${KADIS_URL}.`;
  } else {
    return skip(countyRow ? 'county_row_unclear' : (cityUnit ? 'city_unit_unzoned_or_blank' : 'no_unit_membership_evidence'));
  }

  const ROLES = naMode || jeffersonMode === 'self' ? ['zoning'] : ['zoning', 'sign_permit'];
  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];

  if (naMode) {
    if (all.some((o) => hasNA(o, 'zoning'))) return skip('already_resolved');
    const targets = offices.filter((o) => hasRole(o, 'zoning') && o.authority_verification_status !== 'staff_verified'
      && (o.authority_roles || []).every((r) => r === 'zoning'));
    if (!targets.length) return skip(offices.some((o) => hasRole(o, 'zoning')) ? 'already_verified' : 'nothing_to_do');
    let workingLive = { ...loc, offices: offices.map((o) => ({ ...o })), archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
    const tombstoned = [];
    for (const o of targets) {
      const verdict = {
        verdict: 'not_applicable', confidence: 0.93, roles_resolved: ['zoning'],
        reason: `No planning unit covers ${loc.name} per the KYTC statewide inventory, and zoning in Kentucky exists only inside a planning unit (KRS 100.133/.201) — no zoning authority can exist.`,
        evidence_quotes: [quote], covering_office_name: null, covering_source_url: sourceUrl,
        cascade_tier: 'ky_planning_units',
      };
      const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: KY_ZONING_VERIFIER });
      const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
      if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
      workingLive = { ...workingLive, ...patch.data };
      tombstoned.push({ office: o.name, office_id: o.id || null, roles: ['zoning'], archived: !(patch.data.offices || []).find((x) => officeKey(x) === officeKey(o)) });
    }
    const summary = `${KY_ZONING_VERIFIER}: zoning not_applicable (no planning unit) on ${tombstoned.length} office(s)`;
    const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length }].slice(-20);
    return { action: 'tombstone_na', reason: 'zoning_na', data: { offices: workingLive.offices, archived_offices: workingLive.archived_offices, office_change_log }, promoted_office: null, tombstoned, provider_name: null, evidence_url: sourceUrl, evidence_quote: quote, target_roles: ROLES };
  }

  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && ROLES.every((r) => hasRole(o, r) || hasNA(o, r)))) return skip('already_verified');
  if (!offices.some((o) => o.authority_verification_status !== 'staff_verified' && ROLES.some((r) => hasRole(o, r)))) return skip('nothing_to_do');

  const providerNorm = normName(providerName);
  if ((loc.archived_offices || []).some((o) => normName(o.name) === providerNorm)) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const fields = verificationFields(now, { notes, ...contact });
  const working = offices.map((o) => ({ ...o }));
  const officeId = `kyzone-${loc.id}`;
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => ROLES.includes(r));
  let promoted = null;
  let action = 'create';
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = { ...sameName, ...fields, authority_roles: ROLES };
    delete promoted.not_applicable_roles;
    delete promoted.recheck_reason;
    delete promoted.recheck_at;
    delete promoted.completeness_flag;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId, name: providerName,
      authority_roles: [...ROLES],
      office_type: 'Zoning/Planning',
      office_types: ['Zoning/Planning'],
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      service_area: loc.name,
      ...fields,
    };
    if (!contact.phone && !contact.website && !contact.email) promoted.completeness_flag = 'no_contact';
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified') continue;
    const hitRoles = ROLES.filter((r) => hasRole(o, r));
    if (!hitRoles.length) continue;
    // Never strip an office that carries roles outside this lane — the resolution
    // machinery archives whole offices, and those need the audit lane, not us.
    if ((o.authority_roles || []).some((r) => !ROLES.includes(r))) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.9, roles_resolved: hitRoles,
      reason: `KYTC statewide planning-unit inventory: zoning and sign enforcement in ${loc.name} runs through ${providerName}.`,
      evidence_quotes: [quote], covering_office_name: providerName, covering_source_url: sourceUrl,
      cascade_tier: 'ky_planning_units',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: KY_ZONING_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    tombstoned.push({ office: o.name, office_id: o.id || null, roles: hitRoles, archived: !(patch.data.offices || []).find((x) => officeKey(x) === officeKey(o)) });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${KY_ZONING_VERIFIER}: zoning/sign assigned to ${providerName}${tombstoned.length ? `; tombstoned on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  return { action, reason: 'zoned_unit', data: { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log }, promoted_office: promoted, tombstoned, provider_name: providerName, evidence_url: sourceUrl, evidence_quote: quote, target_roles: ROLES };
}
