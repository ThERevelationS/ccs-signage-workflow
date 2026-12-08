// Kentucky electrical permit/inspection statutory state default.
// 815 KAR 35:020 Section 1(1)(b): an electrical inspector employed by the
// Department of Housing, Buildings and Construction shall inspect any
// electrical work subject to inspection within a local jurisdiction if a
// certified electrical inspector has not been made available by the local
// government. Section 2(1): prior to commencement of electrical work subject
// to state inspection, a permit shall be obtained from the department.
// Where a locality shows NO evidence of a local certified electrical
// inspector, both roles resolve to the state DHBC Division of Electrical —
// the regulation's own fallback, not an inference.
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';
import { normalizeOfficeArchiveName } from './office-archive.mjs';
import { scanSteps } from '../../src/components/permitting/jurisdictionPermitBridge.js';
import { AUTHORITY_ROLE_LABELS } from './oh-bbs-registry.mjs';

export const KY_ELECTRICAL_VERIFIER = 'ky-state-electrical-default';
export const KY_ELECTRICAL_URL = 'https://apps.legislature.ky.gov/law/kar/titles/815/035/020/';
export const KY_ELECTRICAL_QUOTE = '815 KAR 35:020 Section 1(1)(b): "An electrical inspector employed by the department shall inspect any electrical work subject to inspection within a local jurisdiction if a certified electrical inspector has not been made available by the local government." Section 2(1): "Prior to the commencement of electrical work subject to state inspection, the electrical contractor, property owner, or other person responsible for the electrical work to be performed shall request and obtain a permit from the department."';
export const KY_ROLES = ['electrical_permit', 'electrical_inspection'];
export const KY_PROVIDER_NAME = 'Kentucky Dept. of Housing, Buildings & Construction — Division of Electrical';

const clean = (s) => String(s || '').trim();
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const officeKey = (o) => o?.id || o?.name;
const hasRole = (o, role) => (o?.authority_roles || []).includes(role);
// Only a true not_applicable verdict blocks re-resolution — a covered_elsewhere
// tombstone is just role cleanup pointing at the covering office, and must not
// prevent re-verifying that office if it was later demoted.
const hasNA = (o, role) => o?.not_applicable_roles?.[role]?.verdict === 'not_applicable'
  || (Object.prototype.hasOwnProperty.call(o?.not_applicable_roles || {}, role) && !o.not_applicable_roles[role]?.covering_office && o.not_applicable_roles[role]?.verdict !== 'covered_elsewhere');
// A local certified electrical inspector/inspection office. State-level
// references (the fallback itself) are not local evidence.
const LOCAL_ELECTRICAL_RE = /electrical inspect/i;
// Generic placeholders are not evidence of a local inspector. "State
// Electrical Inspector (name)" entries are the state coverage itself — they
// confirm the fallback rather than refute it.
const GENERIC_ELECTRICAL_RE = /^[\w\s.,'-]*electrical\s+(inspection|inspector|permit)(\s+(office|authority|inspector))?$/i;
const isLocalElectricalEvidence = (o) => {
  const name = String(o?.name || '');
  if (/kentucky|state of kentucky|\bDHBC\b|housing, buildings|state electrical inspector/i.test(name)) return false;
  if (GENERIC_ELECTRICAL_RE.test(name.trim())) return false;
  if (LOCAL_ELECTRICAL_RE.test(name)) return true;
  const notes = String(o?.contact_notes || '');
  return LOCAL_ELECTRICAL_RE.test(notes) && !/state inspect|department shall inspect|division of electrical|state electrical inspector/i.test(notes);
};

export function planKyElectricalPatch(loc, { now = new Date().toISOString(), sheetLocalCounties = null } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, promoted_office: null, tombstoned: [], ...extra });
  if (!loc || String(loc.state || '').toUpperCase() !== 'KY') return skip('not_kentucky');
  if (loc.duplicate_of) return skip('duplicate_locality');
  if (/county/i.test(String(loc?.jurisdiction_type || '')) || /county/i.test(String(loc?.name || ''))) return skip('county_row');
  if (sheetLocalCounties) {
    const cn = String(loc.county_name || '').replace(/\s*\/.*$/, '').replace(/\s+County$/i, '').trim().toLowerCase();
    if (sheetLocalCounties.has(cn)) return skip('sheet_local_inspector');
  }
  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  const evidence = all.filter(isLocalElectricalEvidence);
  if (evidence.length) return skip('local_electrical_evidence', { evidence_offices: evidence.map((o) => o.name) });

  const targetRoles = KY_ROLES.filter((role) =>
    offices.some((o) => o.authority_verification_status !== 'staff_verified' && hasRole(o, role))
    && !offices.some((o) => o.authority_verification_status === 'staff_verified' && hasRole(o, role))
    && !all.some((o) => hasNA(o, role)));
  if (!targetRoles.length) {
    if (offices.some((o) => o.authority_verification_status === 'staff_verified' && KY_ROLES.some((r) => hasRole(o, r)))) return skip('already_verified');
    return skip('nothing_to_do');
  }

  const providerNorm = normName(KY_PROVIDER_NAME);
  if ((loc.archived_offices || []).some((o) => normalizeOfficeArchiveName(o.name) === normalizeOfficeArchiveName(KY_PROVIDER_NAME))) return skip('provider_archived');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified' && targetRoles.every((r) => hasRole(o, r)))) return skip('already_verified');
  if (offices.some((o) => normName(o.name) === providerNorm && o.authority_verification_status === 'staff_verified')) return skip('provider_name_conflict');

  const notes = `statutory_state_electrical_fallback (state provider): ${KY_ELECTRICAL_QUOTE} Source: ${KY_ELECTRICAL_URL}. No local certified electrical inspector appears in this locality's record, so the Kentucky DHBC Division of Electrical holds both roles by the regulation's own fallback.`;
  const date = String(now).slice(0, 10);
  const fields = {
    authority_verification_status: 'staff_verified',
    authority_verified_at: now, verified_at: now,
    authority_verified_by: KY_ELECTRICAL_VERIFIER, verified_by: KY_ELECTRICAL_VERIFIER,
    provider_type: 'government', service_area: loc.name, data_as_of: now,
    corroboration_tier: 'single_source',
    authority_verification_notes: notes,
    contact_phone: '502-573-2002',
    contact_website: 'https://dhbc.ky.gov',
    contact_notes: `[${KY_ELECTRICAL_VERIFIER}: ${targetRoles.join('+')} verified ${date} from 815 KAR 35:020 state fallback]`,
  };
  const working = offices.map((o) => ({ ...o }));
  const officeId = `statutory-${loc.id}-ky-elec`;
  const sameName = working.find((o) => normName(o.name) === providerNorm);
  let promoted = null;
  let action = 'create';
  const canPromote = (o) => o.authority_verification_status !== 'staff_verified'
    && (o.authority_roles || []).every((r) => KY_ROLES.includes(r));
  if (sameName && !canPromote(sameName)) return skip('provider_name_conflict');
  if (sameName) {
    action = 'promote_existing';
    promoted = { ...sameName, ...fields, authority_roles: [...new Set([...(sameName.authority_roles || []), ...targetRoles])] };
    delete promoted.not_applicable_roles;
    delete promoted.recheck_reason;
    delete promoted.recheck_at;
    delete promoted.completeness_flag;
    working[working.indexOf(sameName)] = promoted;
  }
  if (!promoted) {
    promoted = {
      id: officeId, name: KY_PROVIDER_NAME,
      authority_roles: [...targetRoles],
      office_type: 'Electrical inspection', office_types: targetRoles.map((r) => AUTHORITY_ROLE_LABELS[r] || r),
      workflow_steps: scanSteps(null, null, officeId),
      order: working.length,
      ...fields,
    };
    working.push(promoted);
  }

  const tombstoned = [];
  let workingLive = { ...loc, offices: working, archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  for (const o of working) {
    if (officeKey(o) === officeKey(promoted) || o.authority_verification_status === 'staff_verified') continue;
    const roles = (o.authority_roles || []).filter((r) => targetRoles.includes(r));
    if (!roles.length) continue;
    const verdict = {
      verdict: 'covered_elsewhere', confidence: 0.95, roles_resolved: roles,
      reason: `Kentucky regulation: no local certified electrical inspector is available in ${loc.name}, so electrical work is permitted and inspected by the state DHBC Division of Electrical.`,
      evidence_quotes: [KY_ELECTRICAL_QUOTE], covering_office_name: KY_PROVIDER_NAME, covering_source_url: KY_ELECTRICAL_URL,
      cascade_tier: 'ky_state_electrical_default',
    };
    const patch = buildResolutionPatch(workingLive, officeKey(o), verdict, { by: KY_ELECTRICAL_VERIFIER });
    const check = validateResolutionPatch(workingLive, officeKey(o), verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === officeKey(o));
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === officeKey(o)) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, roles, archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${KY_ELECTRICAL_VERIFIER}: ${targetRoles.join('+')} assigned to KY DHBC Division of Electrical (state fallback)${tombstoned.length ? `; tombstoned on ${tombstoned.length} other office(s)` : ''}`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action, reason: action, data, promoted_office: promoted, tombstoned, target_roles: targetRoles, evidence_url: KY_ELECTRICAL_URL, evidence_quote: KY_ELECTRICAL_QUOTE };
}
