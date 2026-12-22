#!/usr/bin/env node
// Tombstone-aware dedupe merge regression tests. The pre-tombstone merge
// unioned authority_roles blindly — a role adjudicated away on one copy
// resurrected through the other, and loser archives were dropped wholesale.
import assert from 'node:assert';
import { localityMergeBlockers, mergeLocality, mergeOfficesUnion } from './lib/dedupe-merge.mjs';
import { mergeArchivedOfficeLists } from './lib/office-archive.mjs';

let failures = 0;
function check(label, fn) {
  try { fn(); console.log(`  ok — ${label}`); }
  catch (e) { failures++; console.log(`  FAIL — ${label}: ${e.message}`); }
}

const tomb = (verdict = 'not_applicable') => ({ na_reason: 'no local enforcement by law', na_at: '2026-12-08T00:00:00Z', verdict, confidence: 0.9 });

// 1. a role tombstoned on the loser copy must NOT resurrect through the union
check('tombstoned role stays resolved when other copy still carries it', () => {
  const canonical = { id: 'c', offices: [{ id: 'o1', name: 'Zoning office', authority_roles: ['zoning'], not_applicable_roles: { zoning: tomb() } }] };
  const loser = { id: 'l', offices: [{ id: 'o2', name: 'Zoning office', authority_roles: ['zoning'] }] };
  const merged = mergeOfficesUnion([canonical, loser]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].authority_roles, [], 'role must not union back in');
  assert.ok(merged[0].not_applicable_roles?.zoning, 'tombstone map must survive');
});

// 2. untombstoned roles still union normally
check('clean roles union across copies', () => {
  const canonical = { id: 'c', offices: [{ id: 'o1', name: 'Building Dept', authority_roles: ['building'] }] };
  const loser = { id: 'l', offices: [{ id: 'o2', name: 'Building Dept', authority_roles: ['electrical_permit'] }] };
  const merged = mergeOfficesUnion([canonical, loser]);
  assert.deepEqual(new Set(merged[0].authority_roles), new Set(['building', 'electrical_permit']));
});

// 3. partially-tombstoned merge keeps only the clean roles
check('partial tombstone filters only the resolved role', () => {
  const canonical = { id: 'c', offices: [{ id: 'o1', name: 'Combined office', authority_roles: ['zoning', 'building'], not_applicable_roles: { building: tomb('covered_elsewhere') } }] };
  const loser = { id: 'l', offices: [{ id: 'o2', name: 'Combined office', authority_roles: ['zoning', 'building'] }] };
  const merged = mergeOfficesUnion([canonical, loser]);
  assert.deepEqual(merged[0].authority_roles, ['zoning']);
});

// 4. archive union keeps loser tombstones (resolution memory survives the merge)
check('loser archives union into the canonical archive list', () => {
  const a = [{ id: 'x1', name: 'Old office', authority_roles: [], not_applicable_roles: { zoning: tomb() } }];
  const b = [{ id: 'x2', name: 'Other retired', authority_roles: [] }];
  const merged = mergeArchivedOfficeLists(a, b);
  assert.equal(merged.length, 2);
  assert.ok(merged.some((o) => o.id === 'x2'), 'loser archive must not be dropped');
});

// 5. newer tombstone entry wins per-role when copies disagree on timing
check('later na_at wins in the union tombstone map', () => {
  const older = { ...tomb(), na_at: '2026-12-01T00:00:00Z', na_reason: 'older' };
  const newer = { ...tomb(), na_at: '2026-12-09T00:00:00Z', na_reason: 'newer' };
  const canonical = { id: 'c', offices: [{ id: 'o1', name: 'Office', authority_roles: [], not_applicable_roles: { zoning: older } }] };
  const loser = { id: 'l', offices: [{ id: 'o2', name: 'Office', authority_roles: ['zoning'], not_applicable_roles: { zoning: newer } }] };
  const merged = mergeOfficesUnion([canonical, loser]);
  assert.equal(merged[0].not_applicable_roles.zoning.na_reason, 'newer');
});

check('an archived role stays resolved after reindexing without losing live roles', () => {
  const archived = { name: 'Dept', id: 'scan-1', authority_roles: ['zoning'] };
  const active = { ...archived, id: 'scan-2', authority_roles: ['zoning', 'building'], unproven_roles: ['zoning'], auto_verification_gaps: ['zoning:no_quote'] };
  const patch = mergeLocality({ archived_offices: [archived] }, [{ offices: [active] }]);
  assert.deepEqual(patch.offices, [{ name: 'Dept', id: 'scan-2', authority_roles: ['building'] }]);
  assert.deepEqual(patch.archived_offices, [archived]);
});

check('a loser-only tombstone retires a fully resolved office into the archive', () => {
  const active = { name: 'Zoning office', id: 'scan-1', authority_roles: ['zoning'], unproven_roles: ['zoning'], auto_verification_gaps: ['zoning:no_quote'] };
  const archived = { name: active.name, id: 'scan-2', authority_roles: [], not_applicable_roles: { zoning: tomb() } };
  const now = '2026-12-10T00:00:00Z';
  const patch = mergeLocality({ offices: [active] }, [{ archived_offices: [archived] }], now);
  assert.deepEqual(patch.offices, []);
  assert.deepEqual(patch.archived_offices, [
    archived,
    { ...archived, id: active.id, retired_reason: 'dedupe merge - all roles resolved', retired_at: now, retired_by: 'dedupe-run' },
  ]);
});

check('an archive does not resolve an unrelated office with the same scan id', () => {
  const archived = { name: 'Planning office', id: 'scan-1', authority_roles: ['zoning'] };
  const unrelated = { ...archived, name: 'County zoning office' };
  const active = { ...archived, id: 'scan-2' };
  const patch = mergeLocality({ offices: [unrelated, active] }, [{ archived_offices: [archived] }]);
  assert.deepEqual(patch.offices, [unrelated]);
  assert.deepEqual(patch.archived_offices.map((o) => o.id), ['scan-1', 'scan-2']);
  assert.deepEqual(patch.archived_offices[1].authority_roles, []);
});

check('a same-name archive with no active role overlap does not retire an empty office', () => {
  const active = { name: 'Planning office', id: 'scan-2', authority_roles: [] };
  const archived = { ...active, id: 'scan-1', authority_roles: ['zoning'] };
  const patch = mergeLocality({ offices: [active] }, [{ archived_offices: [archived] }]);
  assert.deepEqual(patch.offices, [active]);
  assert.deepEqual(patch.archived_offices, [archived]);
});

check('colliding archives keep both role lists and the newer loser tombstone', () => {
  const older = { ...tomb(), na_at: '2026-12-01T00:00:00Z' };
  const newer = { ...tomb(), na_at: '2026-12-09T00:00:00Z' };
  const a = { id: 'scan-1', name: 'Dept', authority_roles: ['building'], unproven_roles: ['sign_permit'], not_applicable_roles: { zoning: older, electrical_permit: older } };
  const b = { ...a, authority_roles: ['fire'], unproven_roles: ['fire'], not_applicable_roles: { zoning: newer } };
  const patch = mergeLocality({ archived_offices: [a] }, [{ archived_offices: [b] }]);
  assert.deepEqual(patch.archived_offices, [{
    ...a,
    authority_roles: ['building', 'fire'],
    unproven_roles: ['sign_permit', 'fire'],
    not_applicable_roles: { zoning: newer, electrical_permit: older },
  }]);
});

const verified = { id: 'a', name: 'Dept', authority_verification_status: 'staff_verified', authority_roles: ['building'] };
const checkRows = (a, b) => localityMergeBlockers([a, b], mergeLocality(a, [b]));

check('a merged office cannot inherit staff verification for an unverified role', () => {
  const unverified = { id: 'b', name: verified.name, authority_roles: ['zoning'] };
  assert.deepEqual(checkRows({ offices: [verified] }, { offices: [unverified] }), ['verified_role_inherited']);
});

check('an archive cannot remove a staff-verified role from the merge', () => {
  const archived = { id: 'b', name: verified.name, authority_roles: ['building'] };
  assert.deepEqual(checkRows({ offices: [verified] }, { archived_offices: [archived] }), ['verified_role_lost']);
});

check('different active offices cannot share a scan id', () => {
  const unrelated = { id: verified.id, name: 'Other dept', authority_roles: ['zoning'] };
  assert.deepEqual(checkRows({ offices: [verified] }, { offices: [unrelated] }), ['duplicate_office_id']);
});

check('an active office cannot share a scan id with an unrelated archive', () => {
  const archived = { id: verified.id, name: 'Other dept', authority_roles: ['zoning'] };
  assert.deepEqual(checkRows({ offices: [verified] }, { archived_offices: [archived] }), ['archive_conflict']);
});

check('active offices must have an id and a normalized name', () => {
  assert.deepEqual(checkRows({ offices: [{ name: 'Dept' }, { id: 'b' }] }, {}), ['missing_identity']);
});

check('different nonempty profile links block the merge', () => {
  assert.deepEqual(checkRows({ jurisdiction_profile_id: 'profile-a' }, { jurisdiction_profile_id: 'profile-b' }), ['profile_conflict']);
});

check('a clean same-role merge is not blocked', () => {
  const unverified = { id: 'b', name: verified.name, authority_roles: ['building'] };
  assert.deepEqual(checkRows({ offices: [verified] }, { offices: [unverified] }), []);
});

if (failures) { console.error(`${failures} FAIL`); process.exit(1); }
console.log('dedupe-merge tombstone tests all pass');
