// Ohio legal cascade — structural facts about building/electrical enforcement.
//
// ORC 3781: a jurisdiction absent from the Ohio BBS certified roster has no
// local building or electrical enforcement — those duties fall to the county
// or the state by law. Any local office row carrying those roles in such a
// jurisdiction is a phantom by construction: no amount of research can ever
// find it, because it cannot exist. These helpers are the single source of
// truth both for the seeder (never materialize the phantom) and for the
// completeness check (never count the impossible role as missing).

import { ohioCertifiedDept } from './rosters/certified-depts.mjs';

export const CASCADE_BLOCKED_ROLES = new Set(['building', 'electrical_permit', 'electrical_inspection']);

// The set of roles a locality structurally cannot carry, or null when the
// cascade does not apply (certified Ohio jurisdiction, or outside Ohio).
export function structurallyBlockedRoles(loc) {
  if (String(loc?.state || '').toUpperCase() !== 'OH') return null;
  // Fail open when the name is missing: absence-of-roster is only meaningful
  // evidence against a name that was actually looked up.
  if (!String(loc?.name || '').trim()) return null;
  if (ohioCertifiedDept(loc.name)) return null;
  return CASCADE_BLOCKED_ROLES;
}

// Strip structurally impossible roles from a rebuilt office list, dropping
// offices left with no roles at all. Returns { offices, stripped } where
// stripped counts offices removed entirely. Input is not mutated.
export function stripStructuralOffices(loc, offices) {
  const blocked = structurallyBlockedRoles(loc);
  if (!blocked) return { offices: offices || [], stripped: 0 };
  const before = (offices || []).length;
  const kept = (offices || [])
    .map((o) => ({ ...o, authority_roles: (o.authority_roles || []).filter((r) => !blocked.has(r)) }))
    .filter((o) => (o.authority_roles || []).length);
  return { offices: kept, stripped: before - kept.length };
}

// Research roles minus the ones already covered (carried or tombstoned) and
// minus the structurally impossible — what the completeness check should
// count as genuinely missing.
export function uncoveredResearchRoles(loc, researchRoles, officeRoles) {
  const blocked = structurallyBlockedRoles(loc);
  return [...researchRoles].filter((r) => !officeRoles.has(r) && !blocked?.has(r));
}
