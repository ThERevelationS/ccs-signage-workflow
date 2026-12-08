// Pure Ohio Board of Building Standards jurisdiction-registry resolution.
// ORC 3791.04(A)(1)(a): commercial plans go to the certified local building
// department having jurisdiction; if none is certified for nonresidential
// buildings, they go to the superintendent of industrial compliance (DIC).
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';
import { normalizeOfficeArchiveName } from './office-archive.mjs';
import { scanSteps } from '../../src/components/permitting/jurisdictionPermitBridge.js';

export const REGISTRY_VERIFIER = 'oh-bbs-registry';
export const BBS_LAYER_URL = 'https://maps.ohio.gov/arcgis/rest/services/Hosted/BBS_Jurisdictions/FeatureServer/0';
export const DIC_NAME = 'Ohio Division of Industrial Compliance — Bureau of Building Code Compliance';
export const DIC_WEBSITE = 'https://com.ohio.gov/divisions-and-programs/industrial-compliance';
export const ORC_URL = 'https://codes.ohio.gov/ohio-revised-code/section-3791.04';
export const ORC_STATUTORY_SENTENCE = 'If no municipal, township, or county building department certified for nonresidential buildings pursuant to division (E) of section 3781.10 of the Revised Code has jurisdiction, the owner shall make the submissions described in division (A)(1) of this section to the superintendent of industrial compliance.';
export const ORC_QUOTE = `ORC 3791.04(A)(1)(a): "${ORC_STATUTORY_SENTENCE}"`;
export const OAC_ELECTRICAL_URL = 'https://codes.ohio.gov/ohio-administrative-code/rule-4101:7-2-01';
// Fetched 2026-12-07 from OAC 4101:7-2-01, paragraph (B)(2)(a)(iii)
// (non-residential building department personnel). The rule formats this as an
// enumerated item rather than a stand-alone grammatical sentence; this is the
// complete verbatim item naming the electrical safety inspector specialization.
export const OAC_ELECTRICAL_QUOTE = '(iii) Level 4 or 6 combination inspector, or level 3 building inspector specialization, level 3 electrical safety inspector specialization, level 3 energy inspector specialization, level 3 fire protection inspector specialization, level 3 mechanical inspector specialization, and level 3 plumbing inspector specialization if the department is certified to enforce plumbing provisions.';
export const ELECTRICAL_ROLES = ['electrical_permit', 'electrical_inspection', 'electrical'];
export const ELECTRICAL_BUREAU_RE = /inspection bureau|central electric|national inspection corp|\bNIC\b|\bIBI\b|electric(al)? bureau|safebuilt|middle department/i;
// DIC contact fields are intentionally blank: the page cited above was fetched
// with a browser user-agent on 2026-12-07 and returned HTTP 404, so no bureau
// address/phone/email was verbatim on that page to hard-code.

export const STATUTORY_ROW_VERIFIER_ID = 'oh-statutory-row';
// Deterministic (non-web-evidence) verifiers whose staff_verified offices the
// auditor/recheck/retro lanes must not demote for lacking a page quote.
export const CLG_NA_VERIFIER_ID = 'nps-clg-historic-na';
export const ZONING_MAP_VERIFIER_ID = 'oh-zoning-map-na';
export const DETERMINISTIC_VERIFIERS = new Set([REGISTRY_VERIFIER, STATUTORY_ROW_VERIFIER_ID, CLG_NA_VERIFIER_ID, ZONING_MAP_VERIFIER_ID, 'ky-statutory-row', 'ky-state-electrical-default', 'oh-zoning-commission', 'oh-county-zoning', 'ky-dhbc-building', 'ky-planning-units']);
export const isRegistryVerified = (office) => DETERMINISTIC_VERIFIERS.has(office?.authority_verified_by) || DETERMINISTIC_VERIFIERS.has(office?.verified_by);
export const normEntity = (s) => String(s || '').toLowerCase().replace(/\b(county|township|city|village|of)\b/g, '').replace(/[^a-z]/g, '');
export const normAddress = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
export const registryKey = (type, entity, county) => `${type}|${normEntity(entity)}|${normEntity(county)}`;

const clean = (s) => String(s || '').trim();
const yes = (r) => clean(r?.commercial_certified).toLowerCase() === 'yes';
const sig = (r) => `${clean(r?.commercial_certified).toLowerCase()}|${normAddress(r?.commercial_buildingaddress)}`;
const typeOf = (loc) => (/township/i.test(loc?.jurisdiction_type || '') || /township/i.test(loc?.name || '') ? 'Township' : (/county/i.test(loc?.jurisdiction_type || '') || /county/i.test(loc?.name || '') ? 'County' : 'Municipal'));
const splitExceptions = (s) => [...new Set(String(s || '').split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z][A-Z0-9]?$/.test(x)))];
const maxEdited = (records) => Math.max(0, ...(records || []).map((r) => Number(r?.last_edited_date) || 0));

function rowLabel(r) {
  return `${r.politicaldescription} "${clean(r.entity)}" (${clean(r.countyname).split('||')[0]} County)`;
}

function recordText(r) {
  const bits = [`commercial_certified=${clean(r.commercial_certified) || 'null'}`];
  if (clean(r.commercial_buildingaddress)) bits.push(`commercial_buildingaddress="${clean(r.commercial_buildingaddress)}"`);
  if (clean(r.commercial_buildingphone1)) bits.push(`commercial_buildingphone1="${clean(r.commercial_buildingphone1)}"`);
  if (clean(r.commercial_email)) bits.push(`commercial_email="${clean(r.commercial_email)}"`);
  if (clean(r.commercial_buildingofficer)) bits.push(`commercial_buildingofficer="${clean(r.commercial_buildingofficer)}"`);
  if (clean(r.exceptions)) bits.push(`exceptions="${clean(r.exceptions)}"`);
  return `${rowLabel(r)} ${bits.join(', ')}`;
}

function registrySourceUrl(r) {
  let where;
  if (clean(r?.jurisdictionid)) where = `jurisdictionid='${String(r.jurisdictionid).replace(/'/g, "''")}'`;
  else if (Number(r?.objectid)) where = `objectid=${Number(r.objectid)}`;
  else {
    // The owner's 2026-12-07 attributes-only extract omitted objectid even
    // though the layer exposes it. Municipal rows have no jurisdictionid, so
    // use the unique registry identity still present in that extract. Rows
    // whose identity is not unique are marked AMBIGUOUS and never reach here.
    const esc = (v) => String(v || '').replace(/'/g, "''");
    where = `politicaldescription='${esc(r?.politicaldescription)}' AND entity='${esc(r?.entity)}' AND countyname='${esc(r?.countyname)}'`;
  }
  return `${BBS_LAYER_URL}/query?where=${encodeURIComponent(where)}&outFields=*&returnGeometry=false&f=json`;
}

export function buildRegistryIndex(rows) {
  const byKey = new Map();
  const byAddress = new Map();
  const ambiguous = new Set();
  const usable = (Array.isArray(rows) ? rows : []).filter((r) => r && r.politicaldescription !== 'State Owned Property');
  for (const r of usable) {
    for (const county of String(r.countyname || '').split('||').map((x) => x.trim()).filter(Boolean)) {
      const k = registryKey(r.politicaldescription, r.entity, county);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(r);
    }
    const a = normAddress(r.commercial_buildingaddress);
    if (a) {
      if (!byAddress.has(a)) byAddress.set(a, []);
      byAddress.get(a).push(r);
    }
  }
  for (const [k, rs] of byKey.entries()) if (new Set(rs.map(sig)).size > 1) ambiguous.add(k);
  return { rows: usable, byKey, byAddress, ambiguous };
}

function rowsAt(index, key) { return index.byKey.get(key) || []; }

function pickNamed(rows, type, address) {
  return rows.filter((r) => r?.politicaldescription === type && yes(r) && normAddress(r.commercial_buildingaddress) === address);
}

function emailEntityMatch(rows) {
  const entities = [...new Set(rows.map((r) => normEntity(r.entity)).filter(Boolean))];
  if (entities.length <= 1) return rows[0] || null;
  const matches = new Set();
  for (const r of rows) {
    const email = String(r.commercial_email || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ent = normEntity(r.entity);
    if (ent && email.includes(ent)) matches.add(ent);
  }
  if (matches.size !== 1) return null;
  const want = [...matches][0];
  return rows.find((r) => normEntity(r.entity) === want) || null;
}

// Resolve which certified department an address belongs to. County first,
// then township, then municipal; municipal shared addresses use the registry
// e-mail domain/local part as the disambiguator when exactly one matches.
export function resolveProviderForAddress(address, index) {
  const a = normAddress(address);
  if (!a) return null;
  const at = index.byAddress.get(a) || [];
  const countyRows = pickNamed(at, 'County', a);
  if (countyRows.length === 1) return { row: countyRows[0], provider_kind: 'county', provider_name: `${clean(countyRows[0].entity)} County Building Department`, records: [countyRows[0]] };
  if (countyRows.length > 1) {
    // Regional building departments list every contracted county as certified
    // at the host county's address. The host is identifiable only when exactly
    // one of those county names appears in the registry e-mail (domain or
    // local part). Opaque host domains (wcgov.org, ecohba.com) stay unresolved.
    const row = emailEntityMatch(countyRows);
    if (!row) return null;
    return { row, provider_kind: 'county', provider_name: `${clean(row.entity)} County Building Department`, records: [row] };
  }
  const townshipRows = pickNamed(at, 'Township', a);
  if (townshipRows.length === 1) return { row: townshipRows[0], provider_kind: 'township', provider_name: `${clean(townshipRows[0].entity)} Township Building Department`, records: [townshipRows[0]] };
  if (townshipRows.length > 1) return null;
  const municipalRows = pickNamed(at, 'Municipal', a);
  if (!municipalRows.length) return null;
  const row = emailEntityMatch(municipalRows);
  if (!row) return null;
  return { row, provider_kind: 'municipal', provider_name: `${clean(row.entity)} Building Department`, records: [row] };
}

function stateProvider(records, quoteRows) {
  const quotes = quoteRows.map(recordText).join('; ');
  return {
    status: 'resolved', reason: 'state_no_certified_dept', provider_name: DIC_NAME, provider_type: 'government', provider_kind: 'state', basis: 'state_no_certified_dept',
    address: '', phone: '', email: '', officer: '', contact_website: DIC_WEBSITE,
    exceptions: [], records,
    quote: `Ohio Board of Building Standards jurisdiction registry: ${quotes}. ${ORC_QUOTE}`,
    source_url: registrySourceUrl(quoteRows[0]),
    notes: ORC_URL,
  };
}

function schemaProviderType(provider, loc) {
  if (provider.provider_kind === 'county') {
    return normEntity(provider.row.entity) === normEntity(loc.county_name) ? 'county' : 'regional';
  }
  return 'government';
}

export function resolveBuildingProvider(loc, index) {
  const skip = (reason, extra = {}) => ({ status: 'skip', reason, records: [], exceptions: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  const type = typeOf(loc);
  const key = registryKey(type, loc.name, loc.county_name);
  if (index.ambiguous.has(key)) return skip('ambiguous_registry');
  const ownRows = rowsAt(index, key);
  if (!ownRows.length) return skip('no_registry_match');
  const own = ownRows[0];
  const countyRows = type === 'Township' ? rowsAt(index, registryKey('County', loc.county_name, loc.county_name)) : [];
  const county = countyRows[0] || null;
  const records = [own, ...(county && county !== own ? [county] : [])];
  const exceptions = [...new Set(records.flatMap((r) => splitExceptions(r.exceptions)))];

  if (yes(own)) {
    const provider = resolveProviderForAddress(own.commercial_buildingaddress, index);
    if (!provider) return skip('provider_unresolved', { records });
    const ownProvider = normEntity(provider.row.entity) === normEntity(loc.name) && provider.row.politicaldescription === type;
    const quoteRows = [own, ...provider.records.filter((r) => r !== own)];
    const quote = `Ohio Board of Building Standards jurisdiction registry: ${quoteRows.map(recordText).join('; ')}.`;
    return {
      status: 'resolved', reason: ownProvider ? 'own_certified' : 'contracted', provider_name: provider.provider_name,
      provider_type: schemaProviderType(provider, loc), provider_kind: provider.provider_kind,
      basis: ownProvider ? 'own_certified' : 'contracted', address: clean(own.commercial_buildingaddress), phone: clean(own.commercial_buildingphone1),
      email: clean(own.commercial_email), officer: clean(own.commercial_buildingofficer), exceptions, records: [...new Set([...records, ...provider.records])],
      quote, source_url: registrySourceUrl(quoteRows[0]), notes: '',
    };
  }

  if (type === 'Township' && county && yes(county)) {
    const provider = resolveProviderForAddress(county.commercial_buildingaddress, index);
    if (!provider) return skip('provider_unresolved', { records });
    if (provider.provider_kind !== 'county') return skip('provider_unresolved', { records });
    const quoteRows = [own, county];
    return {
      status: 'resolved', reason: 'county_unincorporated', provider_name: provider.provider_name,
      provider_type: schemaProviderType(provider, loc), provider_kind: 'county', basis: 'county_unincorporated',
      address: clean(county.commercial_buildingaddress), phone: clean(county.commercial_buildingphone1), email: clean(county.commercial_email), officer: clean(county.commercial_buildingofficer),
      exceptions, records: [...new Set([...records, ...provider.records])],
      quote: `Ohio Board of Building Standards jurisdiction registry: ${quoteRows.map(recordText).join('; ')}.`, source_url: registrySourceUrl(own), notes: '',
    };
  }

  const dic = stateProvider(records, [own, ...(type === 'Township' && county ? [county] : [])]);
  dic.exceptions = exceptions;
  return dic;
}

const workflowStepsFor = (officeId) => scanSteps(null, null, officeId);

const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hasRole = (o, role) => (o?.authority_roles || []).includes(role);
const hasNA = (o, role) => Object.prototype.hasOwnProperty.call(o?.not_applicable_roles || {}, role);
const officeKey = (o) => o?.id || o?.name;

function registryVerificationFields(loc, resolution, now) {
  const edited = maxEdited(resolution.records);
  const exceptionsNote = resolution.exceptions?.length ? ` Excludes occupancy groups ${resolution.exceptions.join(', ')} (state enforces).` : '';
  const orc = resolution.provider_kind === 'state' ? ` ${ORC_URL}` : '';
  const notes = `${resolution.basis} (${resolution.provider_kind} provider): ${resolution.quote} Source: ${resolution.source_url}${orc}.${exceptionsNote}`;
  const date = String(now).slice(0, 10);
  return {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now,
    verified_at: now,
    authority_verified_by: REGISTRY_VERIFIER,
    verified_by: REGISTRY_VERIFIER,
    provider_type: resolution.provider_type,
    service_area: loc.name,
    data_as_of: edited ? new Date(edited).toISOString() : now,
    contact_address: resolution.address || '',
    contact_phone: resolution.phone || '',
    contact_email: resolution.email || '',
    contact_person: resolution.officer || '',
    contact_website: resolution.contact_website || '',
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    contact_notes: `[oh-bbs-registry: building verified ${date} from Ohio BBS jurisdiction registry]`,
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

export function planRegistryPatch(loc, resolution, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const offices = [...(loc.offices || [])];
  if (offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, 'building'))) return skip('already_verified');
  if (offices.some((o) => hasNA(o, 'building'))) return skip('already_resolved');
  if (!resolution || resolution.status !== 'resolved') return skip(resolution?.reason || 'unresolved');
  const archivedExisting = [...(loc.archived_offices || [])];
  const providerNorm = normName(resolution.provider_name);
  if (archivedExisting.some((o) => normName(o.name) === providerNorm || normalizeOfficeArchiveName(o.name) === normalizeOfficeArchiveName(resolution.provider_name))) return skip('provider_archived');

  const fields = registryVerificationFields(loc, resolution, now);
  const officeId = `bbs-${loc.id}-building`;
  const matchIndex = offices.findIndex((o) => normName(o.name) === providerNorm && (o.id || '') !== officeId);
  let action = 'create';
  const working = offices.map((o) => ({ ...o }));
  let promoted;
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified' && (o.authority_roles || []).every((r) => r === 'building');
  if (matchIndex >= 0 && canPromote(working[matchIndex])) {
    const existing = working[matchIndex];
    action = 'promote_existing';
    promoted = fillVerificationFields({ ...existing, authority_roles: ['building'] }, fields);
    working[matchIndex] = promoted;
  }
  if (!promoted) {
    const ix = working.findIndex((o) => o.id === officeId && normName(o.name) === providerNorm && canPromote(o));
    if (ix >= 0) {
      action = 'promote_existing';
      promoted = fillVerificationFields({ ...working[ix], authority_roles: ['building'] }, fields);
      working[ix] = promoted;
    }
  }
  if (!promoted) {
    action = 'create';
    promoted = {
      id: officeId,
      name: resolution.provider_name,
      authority_roles: ['building'],
      office_type: 'Building',
      office_types: ['Building'],
      workflow_steps: workflowStepsFor(officeId),
      order: working.length,
      ...fields,
    };
    if (!promoted.contact_phone && !promoted.contact_email && !promoted.contact_website && !promoted.contact_address && !promoted.contact_person) promoted.completeness_flag = 'no_contact';
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: archivedExisting.map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified' || !hasRole(o, 'building')) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.99, roles_resolved: ['building'],
      reason: `Ohio BBS registry: building permits for ${loc.name} are issued by ${resolution.provider_name} (${resolution.basis}).`,
      evidence_quotes: [resolution.quote], covering_office_name: resolution.provider_name, covering_source_url: resolution.source_url,
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: REGISTRY_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (!check.ok) return skip('resolution_patch_invalid', { validation_errors: check.errors || [] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === officeKey(o));
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === officeKey(o)) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `oh-bbs-registry: building authority assigned to ${resolution.provider_name} (${resolution.basis})${tombstoned.length ? `; tombstoned building on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action, reason: action, data, promoted_office: promoted, tombstoned, resolution };
}


const normCountyKey = (county) => normEntity(county || '');

/**
 * Counties with evidence of private electrical-bureau involvement. The scan is
 * intentionally conservative: any matching office name/contact note or any
 * matching office_research JSON marks the whole county unsafe for the blanket
 * certified-department electrical extension. The empty key represents rows
 * whose county is null/blank.
 */
export function bureauCounties(localities, ohProfiles, { officeOnly = false } = {}) {
  const out = new Set();
  for (const loc of localities || []) {
    if (String(loc?.state || '').toUpperCase() !== 'OH') continue;
    const hit = [...(loc.offices || []), ...(loc.archived_offices || [])].some((o) =>
      ELECTRICAL_BUREAU_RE.test(String(o?.name || '')) || ELECTRICAL_BUREAU_RE.test(String(o?.contact_notes || '')));
    if (hit) out.add(normCountyKey(loc.county_name));
  }
  // Free-text research mentions prove only that SOME municipality in the county
  // may use a bureau — bureaus contract per-municipality, so they must not
  // exclude the county. The per-locality bureau_named check still protects the
  // specific locality. officeOnly narrows the county set to named offices.
  if (!officeOnly) {
    for (const profile of ohProfiles || []) {
      if (String(profile?.state || 'OH').toUpperCase() !== 'OH') continue;
      if (!ELECTRICAL_BUREAU_RE.test(JSON.stringify(profile?.office_research || {}))) continue;
      const county = profile.parent_county?.name || profile.county_name || (/county/i.test(String(profile.name || '')) ? profile.name : '');
      out.add(normCountyKey(county));
    }
  }
  return out;
}

export const AUTHORITY_ROLE_LABELS = {
  sign_permit: 'Sign permit', zoning: 'Zoning', building: 'Building', electrical: 'Electrical',
  electrical_permit: 'Electrical permit', electrical_inspection: 'Electrical inspection', right_of_way: 'Right of way',
  historic_review: 'Historic review', planning: 'Planning', transportation: 'Transportation', other: 'Permitting',
};


function canonicalAuthorityRoles(roles) {
  if (!Array.isArray(roles)) return roles;
  const valid = new Set(Object.keys(AUTHORITY_ROLE_LABELS));
  const out = [];
  for (const role of roles) {
    const base = valid.has(role) ? role : String(role || '').replace(/_\d+$/, '');
    if (valid.has(base) && !out.includes(base)) out.push(base);
  }
  return out;
}

function registryBasisFromNotes(office) {
  const m = String(office?.authority_verification_notes || '').match(/^(own_certified|contracted|county_unincorporated|state_no_certified_dept)\s*\(/);
  if (m) return m[1];
  return office?.name === DIC_NAME ? 'state_no_certified_dept' : null;
}

/**
 * Conservative electrical extension of a registry-verified building office.
 * Target roles must still exist on a non-verified office, must not already be
 * verified anywhere else, and must not already carry any NA tombstone.
 */
export function planElectricalPatch(loc, { bureauCounties: bureauSet = new Set(), now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], target_roles: [], basis: null, ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'OH') return skip('not_ohio');
  if (loc.duplicate_of) return skip('duplicate_locality');
  const countyKey = normCountyKey(loc.county_name);
  if (!countyKey || bureauSet.has(countyKey)) return skip('bureau_county');
  const allOffices = [...(loc.offices || []), ...(loc.archived_offices || [])];
  if (allOffices.some((o) => ELECTRICAL_BUREAU_RE.test(String(o?.name || '')) || ELECTRICAL_BUREAU_RE.test(String(o?.contact_notes || '')))) return skip('bureau_named');

  const offices = (loc.offices || []).map((o) => {
    const roles = canonicalAuthorityRoles(o.authority_roles);
    return Array.isArray(roles) && JSON.stringify(roles) !== JSON.stringify(o.authority_roles) ? { ...o, authority_roles: roles } : { ...o };
  });
  const registryOffices = offices.filter((o) => isRegistryVerified(o) && o.authority_verification_status === 'staff_verified' && hasRole(o, 'building'));
  if (!registryOffices.length) return skip('no_registry_building_office');
  if (registryOffices.length > 1) return skip('multiple_registry_building_offices');
  const registryOffice = registryOffices[0];

  const staffRoles = new Set(offices.filter((o) => o.authority_verification_status === 'staff_verified').flatMap((o) => o.authority_roles || []));
  const tombstonedRoles = new Set(allOffices.flatMap((o) => Object.keys(o?.not_applicable_roles || {})));
  const unverifiedPresent = new Set(offices.filter((o) => o.authority_verification_status !== 'staff_verified').flatMap((o) => o.authority_roles || []));
  const targetRoles = ELECTRICAL_ROLES.filter((role) => unverifiedPresent.has(role) && !staffRoles.has(role) && !tombstonedRoles.has(role));
  const basis = registryBasisFromNotes(registryOffice);
  if (!targetRoles.length) return skip('nothing_to_do', { basis });

  const provider = registryOffice.name;
  const stateProvider = basis === 'state_no_certified_dept' || provider === DIC_NAME;
  const evidenceQuote = stateProvider ? ORC_STATUTORY_SENTENCE : OAC_ELECTRICAL_QUOTE;
  const evidenceUrl = stateProvider ? ORC_URL : OAC_ELECTRICAL_URL;
  const rolesText = targetRoles.join(', ');
  const extensionNote = stateProvider
    ? ` Electrical (${rolesText}): same state office per ORC 3791.04 — "${ORC_STATUTORY_SENTENCE}" (${ORC_URL})`
    : ` Electrical (${rolesText}): same certified department per OAC 4101:7-2-01 — "${OAC_ELECTRICAL_QUOTE}" (${OAC_ELECTRICAL_URL})`;

  const registryKey = officeKey(registryOffice);
  let working = offices.map((o) => {
    if (officeKey(o) !== registryKey) return o;
    const roles = [...(o.authority_roles || [])];
    for (const role of targetRoles) if (!roles.includes(role)) roles.push(role);
    return {
      ...o,
      authority_roles: roles,
      office_type: AUTHORITY_ROLE_LABELS[roles[0]] || o.office_type,
      office_types: roles.map((role) => AUTHORITY_ROLE_LABELS[role] || role),
      authority_verification_notes: `${clean(o.authority_verification_notes)}${extensionNote}`,
      contact_notes: `${clean(o.contact_notes)} [oh-bbs-registry: ${rolesText} verified ${String(now).slice(0, 10)} from OAC/ORC electrical staffing rule]`.trim(),
    };
  });
  let extended = working.find((o) => officeKey(o) === registryKey);
  let providerOfficeKey = registryKey;

  // A same-name scan office is the same real-world department, not a separate
  // office "covering" the role. Once its remaining roles are exactly the roles
  // being verified here, consolidate the registry duplicate into that office
  // instead of archiving it. This also avoids an active-provider/archive-name
  // collision: archive filtering is deliberately name+role based and would
  // otherwise remove the verified provider from the write.
  const providerArchiveName = normalizeOfficeArchiveName(provider);
  const mergeCandidates = working.filter((o) =>
    officeKey(o) !== registryKey
    && o.authority_verification_status !== 'staff_verified'
    && normalizeOfficeArchiveName(o.name) === providerArchiveName
    && (o.authority_roles || []).some((role) => targetRoles.includes(role))
    && (o.authority_roles || []).every((role) => targetRoles.includes(role)));
  if (mergeCandidates.length > 1) return skip('provider_duplicate_conflict', { basis });
  let consolidated = null;
  if (mergeCandidates.length === 1) {
    const candidate = mergeCandidates[0];
    const candidateKey = officeKey(candidate);
    const notApplicable = { ...(candidate.not_applicable_roles || {}) };
    delete notApplicable.building;
    for (const role of targetRoles) delete notApplicable[role];
    const merged = {
      ...candidate,
      ...extended,
      id: candidate.id || extended.id,
      name: candidate.name || extended.name,
      authority_roles: [...(extended.authority_roles || [])],
      office_type: extended.office_type,
      office_types: [...(extended.office_types || [])],
      workflow_steps: (candidate.workflow_steps || []).length ? candidate.workflow_steps : extended.workflow_steps,
      order: candidate.order ?? extended.order,
      not_applicable_roles: notApplicable,
    };
    for (const f of ['contact_address', 'contact_phone', 'contact_email', 'contact_person', 'contact_website']) {
      if (clean(candidate[f])) merged[f] = candidate[f];
    }
    merged.contact_notes = `${clean(candidate.contact_notes)} ${clean(extended.contact_notes)}`.trim();
    if (!Object.keys(notApplicable).length) delete merged.not_applicable_roles;
    delete merged.recheck_reason;
    delete merged.recheck_at;
    delete merged.auto_verification_gaps;
    delete merged.unproven_roles;
    const rows = [];
    let inserted = false;
    for (const o of working) {
      if (officeKey(o) === candidateKey) {
        if (!inserted) { rows.push(merged); inserted = true; }
      } else if (officeKey(o) !== registryKey) rows.push(o);
    }
    working = rows;
    extended = merged;
    providerOfficeKey = candidateKey;
    consolidated = { office: candidate.name, office_id: candidate.id || null, roles: targetRoles };
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const original of working) {
    if (officeKey(original) === providerOfficeKey || original.authority_verification_status === 'staff_verified') continue;
    const roles = (original.authority_roles || []).filter((role) => targetRoles.includes(role));
    if (!roles.length) continue;
    const id = officeKey(original);
    if (!(workingLive.offices || []).some((o) => officeKey(o) === id)) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.97, roles_resolved: roles,
      reason: `Ohio BBS registry + OAC 4101:7-2-01: electrical for ${loc.name} is enforced by ${provider} (the certified building department / state DIC).`,
      evidence_quotes: [evidenceQuote], covering_office_name: provider, covering_source_url: evidenceUrl,
    };
    const patch = buildResolutionPatch(workingLive, id, verdict, { by: REGISTRY_VERIFIER });
    const check = validateResolutionPatch(workingLive, id, verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])], basis });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === id);
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === id) : null;
    tombstoned.push({ office: original.name, office_id: original.id || null, roles, archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `oh-bbs-registry: electrical authority extended on ${provider} (${targetRoles.join(', ')})${tombstoned.length ? `; tombstoned electrical on ${tombstoned.length} other office(s)` : ''}${consolidated ? '; consolidated duplicate provider office' : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action: 'extend', reason: 'extend', data, promoted_office: extended, tombstoned, target_roles: targetRoles, basis, evidence_quote: evidenceQuote, evidence_url: evidenceUrl, consolidated };
}
