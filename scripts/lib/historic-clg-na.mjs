// Historic-review not-applicable resolution from the National Park Service
// Certified Local Government (CLG) lists.
//
// Local historic/design review exists only where the community has adopted a
// preservation ordinance with a review board/commission. The NPS CLG program
// (36 CFR 61) certifies exactly the communities that maintain such a program;
// CLG certification is the standard path for any community operating a local
// preservation review program because it carries federal grant eligibility.
// Localities absent from the CLG list AND showing no evidence of a
// preservation/review board in their existing office data are resolved
// historic_review = not_applicable. Guards:
//   - counties are never resolved here (county authority over unincorporated
//     areas differs by state and needs its own evidence)
//   - CLG-listed communities skip (they definitely have a review commission)
//   - any office/archived office name or notes matching preservation keywords
//     skips the locality (evidence beats inference)
//   - already staff_verified or already not_applicable roles are untouched
import { buildResolutionPatch, validateResolutionPatch } from './needs-review-adjudication.mjs';

export const CLG_NA_VERIFIER = 'nps-clg-historic-na';
export const NPS_CLG_URL = 'https://www.nps.gov/subjects/clg/index.htm';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clean = (s) => String(s || '').trim();
const officeKey = (o) => o?.id || o?.name;
const hasNA = (o, role) => Object.prototype.hasOwnProperty.call(o?.not_applicable_roles || {}, role);
// Strong evidence of an actual regulatory review body. Generic placeholders
// the seed scan creates for the missing role ("Historic/design review
// authority", "X Historic review office") are NOT evidence; neither are
// nonprofit historical societies or map collections.
const STRONG_PRESERVATION_RE = /preservation commission|landmarks? commission|architectural (board of )?review|board of architectural review|design review board|historic( review| preservation)? board|historic(al)?( district| preservation)? commission|heritage commission/i;
const GENERIC_PLACEHOLDER_RE = /^[\w\s.,'-]*historic\/?(\s*design)?\s*(review)?\s*(office|authority)?$/i;
const NON_REGULATORY_RE = /historical society|historic maps|map library|museum/i;
const isPreservationEvidence = (office) => {
  const name = String(office?.name || '');
  // Auto-built placeholders for the missing role are never evidence — their
  // notes often say "No historic review board identified", which is negative
  // evidence that must not count as a positive signal.
  if (GENERIC_PLACEHOLDER_RE.test(name.trim())) return false;
  if (NON_REGULATORY_RE.test(name)) return false;
  const fields = [name, String(office?.contact_notes || '')];
  return fields.some((text) => {
    if (!STRONG_PRESERVATION_RE.test(text)) return false;
    if (NON_REGULATORY_RE.test(text)) return false;
    if (/no\s+(local\s+)?historic(\s+review|\s+preservation)?\s+(review\s+)?board|no\s+preservation\s+(commission|ordinance)/i.test(text)) return false;
    return true;
  });
};

// Normalize a CLG list entry or locality name to a comparable key, keeping
// the township/county suffix so "Brookfield Township" and "Brookfield" don't
// collide, then also storing a bare key for municipality matches.
export function clgKeys(list) {
  const exact = new Set();
  const bare = new Set();
  for (const entry of list || []) {
    const e = clean(entry);
    if (/battlefield|grant|project|documentation|plan$/i.test(e) && !/county|township|city|village/i.test(e)) continue;
    exact.add(norm(e));
    bare.add(norm(e.replace(/\s+(township|county|city|village)$/i, '')));
  }
  return { exact, bare };
}

export function localityClgMatch(loc, keys) {
  const name = clean(loc?.name);
  const base = name.replace(/^(village|city) of\s+/i, '').replace(/\s+(city|village|township)$/i, '');
  const variants = [norm(name), norm(base), norm(`${base} Township`), norm(`${base} County`)];
  if (variants.some((v) => keys.exact.has(v))) return true;
  return keys.bare.has(norm(base));
}

const typeOf = (loc) => (/county/i.test(loc?.jurisdiction_type || '') || /county/i.test(loc?.name || '') ? 'county' : 'municipal');

export function planHistoricNaPatch(loc, keys, { now = new Date().toISOString() } = {}) {
  const skip = (reason, extra = {}) => ({ action: 'skip', reason, data: null, tombstoned: [], ...extra });
  const st = String(loc?.state || '').toUpperCase();
  if (!loc || (st !== 'OH' && st !== 'KY')) return skip('unsupported_state');
  if (loc.duplicate_of) return skip('duplicate_locality');
  if (typeOf(loc) === 'county') return skip('county_row');
  // Louisville Metro's landmarks ordinance can reach small home-rule cities
  // inside Jefferson County whether or not our records show it — ambiguous,
  // so the whole county is left to evidence-based resolution.
  if (st === 'KY' && /jefferson/i.test(String(loc.county_name || ''))) return skip('louisville_metro_ambiguous');
  if (localityClgMatch(loc, keys)) return skip('certified_local_government');
  const offices = [...(loc.offices || [])];
  const all = [...offices, ...(loc.archived_offices || [])];
  const evidence = all.filter((o) => isPreservationEvidence(o));
  if (evidence.length) return skip('preservation_evidence', { evidence_offices: evidence.map((o) => o.name) });

  const role = 'historic_review';
  const verified = offices.some((o) => o.authority_verification_status === 'staff_verified' && (o.authority_roles || []).includes(role));
  if (verified) return skip('already_verified');
  if (all.some((o) => hasNA(o, role))) return skip('already_resolved');
  const targets = offices.filter((o) => o.authority_verification_status !== 'staff_verified' && (o.authority_roles || []).includes(role));
  if (!targets.length) return skip('nothing_to_do');

  const listUrl = `https://www.nps.gov/state/${st.toLowerCase()}/list.htm?program=all`;
  const quote = `National Park Service Certified Local Government list for ${st}: ${clean(loc.name)} is not a Certified Local Government, and no preservation/review-board office appears in its record. Under 36 CFR 61, communities operating a local historic preservation review program seek CLG certification (federal grant eligibility); absent certification and absent any evidence of a local preservation ordinance, no historic-review authority is exercised here.`;
  let workingLive = { ...loc, offices: offices.map((o) => ({ ...o })), archived_offices: (loc.archived_offices || []).map((o) => ({ ...o })), office_change_log: [...(loc.office_change_log || [])] };
  const tombstoned = [];
  for (const o of targets) {
    const id = officeKey(o);
    if (!(workingLive.offices || []).some((x) => officeKey(x) === id)) continue;
    const verdict = {
      verdict: 'not_applicable', confidence: 0.9, roles_resolved: [role],
      reason: `${loc.name} is not on the NPS Certified Local Government list and shows no preservation-board evidence; no local historic review is exercised.`,
      evidence_quotes: [quote], covering_source_url: listUrl, cascade_tier: 'nps_clg_historic_na',
    };
    const patch = buildResolutionPatch(workingLive, id, verdict, { by: CLG_NA_VERIFIER });
    const check = validateResolutionPatch(workingLive, id, verdict, patch);
    if (patch.error || !check.ok) return skip('resolution_patch_invalid', { validation_errors: [...(patch.error ? [patch.error] : []), ...(check.errors || [])] });
    workingLive = { ...workingLive, ...patch.data };
    const after = (patch.data.offices || []).find((x) => officeKey(x) === id);
    const arch = !after ? (patch.data.archived_offices || []).find((x) => officeKey(x) === id) : null;
    tombstoned.push({ office: o.name, office_id: o.id || null, roles: [role], archived: !!arch });
  }

  const verifiedCount = (workingLive.offices || []).filter((o) => o.authority_verification_status === 'staff_verified').length;
  const summary = `${CLG_NA_VERIFIER}: historic_review not_applicable (not a Certified Local Government; no preservation-board evidence) on ${tombstoned.length} office(s)`;
  const office_change_log = [...(workingLive.office_change_log || []), { at: now, summary, office_count: (workingLive.offices || []).length, verified_count: verifiedCount }].slice(-20);
  const data = { offices: workingLive.offices || [], archived_offices: workingLive.archived_offices || [], office_change_log };
  return { action: 'resolve', reason: 'resolve', data, tombstoned, evidence_url: listUrl, evidence_quote: quote };
}
