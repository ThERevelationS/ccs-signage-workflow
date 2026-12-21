import { normalizeAddressState } from './permittingAddressState.js';

function cleanPlace(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function placeIdentity(value) {
  const text = cleanPlace(value);
  const township = /\btownship\b/.test(text);
  const kind = township ? 'township' : 'municipality';
  const name = text
    .replace(/^(city|village|town|borough|municipality) of\s+/, '')
    .replace(/\s+township$/, '')
    .trim();
  return { name, kind };
}

// Mirrors the explicit locality-office authority roles, never descriptive office types.
const AUTHORITY_ROLES = new Set([
  'sign_permit', 'zoning', 'building', 'electrical', 'electrical_permit', 'electrical_inspection', 'right_of_way',
  'historic_review', 'planning', 'transportation', 'other',
]);

/** Separate configured-role checks, never a claim of legal applicability or statewide completeness. */
export function summarizeElectricalRoleCoverage(verifiedRoles = [], reviewRoles = []) {
  const verified = new Set(verifiedRoles), pending = new Set(reviewRoles);
  const roles = ['electrical_permit', 'electrical_inspection'];
  const missing = roles.filter(role => !verified.has(role));
  return {
    status: missing.length === 0 ? 'specific_roles_reviewed' : 'specific_role_gaps',
    roles: Object.fromEntries(roles.map(role => [role,
      verified.has(role) ? 'staff_verified' : pending.has(role) ? 'needs_review' : 'missing'])),
    missing_roles: missing,
    legacy_broad_role_present: verified.has('electrical') || pending.has('electrical'),
    applicability_verified: false,
    complete_legal_coverage: false,
  };
}

/** Geography and staff-reviewed permitting authority are independent facts.
 * Only complete, recognized, staff-verified role relationships are reported.
 */
export function summarizeMatchedLocalityAuthority(locality) {
  if (!locality?.id) return {
    status: 'unresolved', verified_roles: [], verified_office_count: 0, other_office_count: 0,
    coverage_status: 'unresolved', roles_needing_review: [],
    electrical_coverage: summarizeElectricalRoleCoverage(),
  };
  const offices = Array.isArray(locality.offices) ? locality.offices : [];
  const verified = offices.filter(office =>
    office?.authority_verification_status === 'staff_verified' &&
    Array.isArray(office.authority_roles) && office.authority_roles.length > 0 &&
    office.authority_roles.every(role => AUTHORITY_ROLES.has(role))
  );
  const needsReview = offices.filter(office => !verified.includes(office));
  const rolesNeedingReview = needsReview.flatMap(office =>
    Array.isArray(office?.authority_roles)
      ? office.authority_roles.filter(role => AUTHORITY_ROLES.has(role))
      : []
  );
  return {
    status: verified.length > 0 ? 'staff_verified_roles' : 'no_staff_verified_roles',
    verified_roles: [...new Set(verified.flatMap(office => office.authority_roles))],
    verified_office_count: verified.length,
    other_office_count: needsReview.length,
    // This describes only configured office review, never complete legal coverage.
    coverage_status: offices.length === 0 ? 'not_configured'
      : verified.length === 0 ? 'not_verified'
        : needsReview.length > 0 ? 'partial' : 'configured_offices_reviewed',
    roles_needing_review: [...new Set(rolesNeedingReview)],
    electrical_coverage: summarizeElectricalRoleCoverage(verified.flatMap(office => office.authority_roles), rolesNeedingReview),
  };
}

/** Recompute configured-office authority directly from the locality links already saved
 * on permit lines. Missing or duplicate references fail closed; no stale review
 * snapshot is written to Work Orders or permit line notes.
 */
export function summarizePermitGroupAuthorityCoverage(lines, localities) {
  const byLocality = new Map();
  const configured = Array.isArray(localities) ? localities : [];
  for (const line of Array.isArray(lines) ? lines : []) {
    const id = String(line?.locality_id || '').trim();
    if (byLocality.has(id)) continue;
    const matches = id ? configured.filter(row => String(row?.id || '').trim() === id) : [];
    const locality = matches.length === 1 ? matches[0] : null;
    byLocality.set(id, {
      locality_id: id,
      locality_name: locality?.name || line?.locality_name || (id ? 'Unknown locality' : 'Unlinked permit line'),
      authority: summarizeMatchedLocalityAuthority(locality),
    });
  }
  return [...byLocality.values()];
}

// Stable comparison detects selected office edits while a repair dialog is open.
// Sorting nested object keys avoids false conflicts from API property ordering.
function canonicalOffice(value) {
  if (Array.isArray(value)) return value.map(canonicalOffice);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, field]) => [key, canonicalOffice(field)])
  );
  return value;
}

export function assessOfficeRepairFreshness(line, locality, officeId, snapshot) {
  if (!snapshot || !locality?.id) return false;
  const matches = legacyOfficeLinkOptions(line, [locality]).filter(
    option => option.id === String(officeId || '').trim()
  );
  return matches.length === 1 && matches[0].snapshot === snapshot;
}

/** Offer unique locality-scoped office IDs for explicit legacy linking or repair.
 * A saved ID that still exists, even duplicated, cannot be silently replaced.
 * Only a missing saved ID permits a staff-confirmed repair, never name fallback.
 */
export function legacyOfficeLinkOptions(line, localities) {
  if (!line?.id) return [];
  const id = String(line.locality_id || '').trim();
  const matches = id && Array.isArray(localities)
    ? localities.filter(locality => String(locality?.id || '').trim() === id) : [];
  if (matches.length !== 1 || !Array.isArray(matches[0].offices)) return [];
  const offices = matches[0].offices;
  const savedOfficeId = String(line.locality_office_id || '').trim();
  // Existing IDs are authoritative even if the office was renamed or the ID
  // is duplicated; duplicates must first be fixed in locality settings.
  if (savedOfficeId && offices.some(office => String(office?.id || '').trim() === savedOfficeId)) return [];
  const seen = new Set();
  const choices = [];
  for (const office of offices) {
    const officeId = String(office?.id || '').trim();
    if (!officeId || seen.has(officeId)) return [];
    seen.add(officeId);
    const types = Array.isArray(office?.office_types) && office.office_types.length
      ? office.office_types : office?.office_type ? [office.office_type] : [];
    const name = String(office?.name || types[0] || 'Office').trim();
    choices.push({ id: officeId, label: name + ' — ID: ' + officeId, name,
      snapshot: JSON.stringify(canonicalOffice(office)) });
  }
  return choices;
}

/** Resolve an office by its locality-scoped stable ID when present. Legacy
 * lines without that ID retain strict name/type matching. Missing or duplicate
 * explicit IDs fail closed instead of inheriting authority from a namesake.
 */
export function summarizePermitLineOfficeAuthority(line, localities) {
  const rowName = String(line?.row_name || '').trim();
  const fallbackName = rowName || String(line?.office_type || 'Unidentified office').trim();
  const unresolved = (reason) => ({
    status: 'unresolved', office_name: fallbackName, verified_roles: [],
    roles_needing_review: [], reason,
  });
  const localityId = String(line?.locality_id || '').trim();
  const matches = localityId && Array.isArray(localities)
    ? localities.filter(row => String(row?.id || '').trim() === localityId)
    : [];
  if (matches.length !== 1) return unresolved('Locality link is missing or ambiguous.');
  const offices = Array.isArray(matches[0].offices) ? matches[0].offices : [];
  if (!offices.length) return unresolved('No configured offices exist for this locality.');
  const stableId = String(line?.locality_office_id || '').trim();
  if (stableId) {
    const linked = offices.filter(office => String(office?.id || '').trim() === stableId);
    if (linked.length !== 1) return unresolved(linked.length > 1
      ? 'Multiple configured offices share this saved office ID. Review the duplicate mapping.'
      : 'The saved office ID is missing from this locality. Review the office mapping.');
    return summarizeResolvedOfficeAuthority(linked[0], matches[0], fallbackName);
  }
  if (!rowName) return unresolved('This legacy permit line has no recorded office name.');
  const lineType = String(line?.office_type || '').trim().toLowerCase();
  const officeMatches = offices.filter(office => {
    const types = Array.isArray(office?.office_types) && office.office_types.length
      ? office.office_types : office?.office_type ? [office.office_type] : [];
    const expectedName = String(office?.name || types[0] || 'Office').trim();
    if (expectedName.toLowerCase() !== rowName.toLowerCase()) return false;
    return !lineType || types.some(type => String(type).trim().toLowerCase() === lineType);
  });
  if (officeMatches.length !== 1) return unresolved(officeMatches.length > 1
    ? 'Multiple configured offices match this line. Review the office mapping.'
    : 'The recorded office name or type no longer matches a configured office.');
  return summarizeResolvedOfficeAuthority(officeMatches[0], matches[0], fallbackName);
}

function summarizeResolvedOfficeAuthority(office, locality, fallbackName) {
  const authority = summarizeMatchedLocalityAuthority({ id: locality.id, offices: [office] });
  return {
    status: authority.verified_office_count === 1 ? 'staff_verified' : 'needs_verification',
    office_name: String(office?.name || fallbackName).trim(),
    verified_roles: authority.verified_roles,
    roles_needing_review: authority.roles_needing_review,
    reason: authority.verified_office_count === 1 ? '' : "This office's locality authority needs staff review.",
  };
}

/** Match a configured locality only when name, state and government-place kind agree.
 * This allows "Deerfield Township" -> "Deerfield" while preventing a city/postal
 * locality named Deerfield from being treated as the township's permitting authority.
 */
export function addressLocalityIdentityMatches(locality, candidate) {
  if (!locality?.id || locality.research_identity_pending || !candidate?.name) return false;
  const stored = placeIdentity(locality.name);
  const incoming = placeIdentity(candidate.name);
  if (!stored.name || stored.name !== incoming.name) return false;

  const targetState = normalizeAddressState(candidate.state);
  if (targetState && locality.state && normalizeAddressState(locality.state) !== targetState) return false;

  const sourceKind = cleanPlace(candidate.source_kind);
  if (sourceKind === 'township') return incoming.kind === 'township' && stored.kind === 'township';
  if (sourceKind === 'municipality') return stored.kind !== 'township' && incoming.kind !== 'township';
  return stored.kind === incoming.kind;
}

const RESEARCH_ROLE_LABELS = {
  sign_permit: 'sign',
  zoning: 'zoning',
  building: 'building',
  electrical: 'electrical',
  electrical_permit: 'electrical issuer',
  electrical_inspection: 'electrical inspection',
  right_of_way: 'right-of-way',
  historic_review: 'historic review',
  planning: 'planning',
  transportation: 'transportation',
  other: 'other',
};

function officeHasRole(office, role) {
  return (office?.authority_roles || []).includes(role);
}

/**
 * One-line, live description of where an office research/verify pass stands
 * for a locality — what has landed so far and what is still being looked for.
 * Recomputed on every poll; this is a current-state line, not a log.
 */
export function officeResearchStatusLine(locality, profile) {
  const name = String(locality?.name || 'This office').trim();
  if (locality?.research_request_reason === 'manual_search' && locality.research_requested_at) {
    return `${name}: deep verification queued.`;
  }
  if (locality?.research_request_outcome === 'identity_review') {
    return `${name}: the fleet could not confirm the locality identity. Staff review is needed.`;
  }
  const offices = Array.isArray(locality?.offices) ? locality.offices : [];
  const roles = Array.isArray(profile?.office_research?.roles) ? profile.office_research.roles : [];
  const researchedRoles = new Set(
    roles.map((r) => String(r?.role || r?.name || r || '').trim()).filter(Boolean)
  );
  const verified = (role) => offices.some((o) => o?.authority_verification_status === 'staff_verified' && officeHasRole(o, role));
  const onFile = (role) => offices.some((o) => officeHasRole(o, role)) || researchedRoles.has(role);
  const sign = verified('sign_permit');
  const zoning = verified('zoning');
  if (locality?.research_request_outcome === 'no_evidence' && !sign && !zoning) {
    return `${name}: the fleet found no new office evidence. Confirm with the local authority.`;
  }

  const parts = [];
  if (!roles.length && !offices.length) {
    parts.push('scanning official sources for permit offices');
  } else {
    if (roles.length) parts.push(`${roles.length} office role${roles.length === 1 ? '' : 's'} found`);
    if (offices.length) parts.push(`${offices.length} office${offices.length === 1 ? '' : 's'} saved`);
    const verifiedCount = offices.filter((o) => o?.authority_verification_status === 'staff_verified').length;
    if (verifiedCount) parts.push(`${verifiedCount} verified`);
  }

  const missingGate = [!sign ? 'sign office' : '', !zoning ? 'zoning office' : ''].filter(Boolean).join(' + ');
  if (missingGate) parts.push(`verifying ${missingGate}…`);
  else parts.unshift('sign + zoning verified');

  const ep = onFile('electrical_permit') || onFile('electrical');
  const ei = onFile('electrical_inspection') || onFile('electrical');
  if (ep && ei) parts.push('electrical issuer + inspection provider on file');
  else if (ep) parts.push('electrical issuer on file · still checking inspection provider');
  else if (ei) parts.push('electrical inspection provider on file · still checking issuer');
  else if (roles.length) parts.push('checking who issues electrical permits + who inspects');

  return `${name}: ${parts.join(' · ')}`;
}