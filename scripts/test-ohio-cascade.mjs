// Regression tests for the Ohio legal cascade seeding guard. The bug class
// this pins down: the seeder materialized template offices for building and
// electrical roles in jurisdictions where those offices cannot exist by law
// (ORC 3781 — non-certified Ohio jurisdictions fall to county/state
// enforcement), manufacturing phantom rows the whole pipeline then spent
// research, verification and adjudication budget disproving. No network.
import assert from 'node:assert/strict';
import {
  CASCADE_BLOCKED_ROLES,
  structurallyBlockedRoles,
  stripStructuralOffices,
  uncoveredResearchRoles,
} from './lib/ohio-cascade.mjs';
import { ohioCertifiedDept } from './lib/rosters/certified-depts.mjs';

// Roster sanity — the entire guard hinges on these classifications. Columbus
// is the flagship certified jurisdiction; Bratton Township (Adams County) is
// a rural township that cannot plausibly run a certified building department.
assert.equal(ohioCertifiedDept('Columbus'), true, 'Columbus must be certified');
assert.equal(ohioCertifiedDept('Bratton Township'), false, 'Bratton Township must be non-certified');

// ── structurallyBlockedRoles ─────────────────────────────────────────────
{
  assert.deepEqual(structurallyBlockedRoles({ state: 'OH', name: 'Bratton Township' }), CASCADE_BLOCKED_ROLES);
  assert.equal(structurallyBlockedRoles({ state: 'OH', name: 'Columbus' }), null, 'certified OH cities keep local enforcement');
  assert.equal(structurallyBlockedRoles({ state: 'KY', name: 'Bratton Township' }), null, 'cascade is Ohio-only');
  assert.equal(structurallyBlockedRoles({ state: 'OH' }), null, 'missing name cannot conclude non-certification');
}

// ── stripStructuralOffices ───────────────────────────────────────────────
{
  const phantomTownship = { state: 'OH', name: 'Bratton Township' };
  const offices = [
    { name: 'Bratton Township Electrical permit office', authority_roles: ['electrical_permit'] },
    { name: 'Bratton Township Building office', authority_roles: ['building', 'sign_permit'] },
    { name: 'Bratton Township Zoning Commission', authority_roles: ['zoning'] },
  ];
  const { offices: kept, stripped } = stripStructuralOffices(phantomTownship, offices);
  // The pure electrical template dies entirely; the mixed office survives
  // minus its impossible role; zoning is untouched.
  assert.equal(stripped, 1, 'single-role phantom dropped entirely');
  assert.equal(kept.length, 2);
  const building = kept.find((o) => o.name.includes('Building'));
  assert.deepEqual(building.authority_roles, ['sign_permit'], 'impossible role stripped, possible role survives');
  const zoning = kept.find((o) => o.name.includes('Zoning'));
  assert.deepEqual(zoning.authority_roles, ['zoning'], 'non-cascade roles never touched');
  assert.equal(kept.some((o) => o.name.includes('Electrical')), false, 'electrical phantom gone');
  // Input not mutated.
  assert.equal(offices[0].authority_roles.length, 1, 'no input mutation');
}

{
  // Certified jurisdictions and non-Ohio localities pass through unchanged.
  const columbus = { state: 'OH', name: 'Columbus' };
  const offices = [{ name: 'Columbus Building office', authority_roles: ['building'] }];
  assert.equal(stripStructuralOffices(columbus, offices).offices.length, 1, 'certified city keeps building office');
  assert.equal(stripStructuralOffices({ state: 'KY', name: 'X' }, offices).stripped, 0, 'Kentucky untouched');
  assert.deepEqual(stripStructuralOffices({ state: 'OH', name: 'Bratton Township' }, undefined).offices, [], 'undefined input safe');
}

// ── uncoveredResearchRoles — the completeness trap ───────────────────────
{
  // A non-certified township whose only genuinely-coverable research roles
  // are already carried must read as COMPLETE — before the fix, the
  // impossible building/electrical roles counted as uncovered forever and
  // the scanner re-scanned the locality every pass.
  const loc = { state: 'OH', name: 'Bratton Township' };
  const researchRoles = new Set(['building', 'electrical_permit', 'zoning', 'sign_permit']);
  const officeRoles = new Set(['zoning', 'sign_permit']);
  assert.deepEqual(uncoveredResearchRoles(loc, researchRoles, officeRoles), [], 'impossible roles are not missing work');

  // But a genuinely uncovered coverable role still counts.
  const researchRoles2 = new Set(['building', 'zoning', 'right_of_way']);
  const officeRoles2 = new Set(['zoning']);
  assert.deepEqual(uncoveredResearchRoles(loc, researchRoles2, officeRoles2), ['right_of_way'], 'real gaps still surface');

  // Certified jurisdictions: building IS coverable, so it must count.
  const columbus = { state: 'OH', name: 'Columbus' };
  assert.deepEqual(uncoveredResearchRoles(columbus, new Set(['building']), new Set()), ['building'], 'certified city missing building is real work');
}

console.log('PASS ohio-cascade');
