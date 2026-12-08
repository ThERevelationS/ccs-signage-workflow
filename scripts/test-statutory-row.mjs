#!/usr/bin/env node
import assert from 'node:assert/strict';
import { planRowPatch, resolveRowProvider, STATUTORY_ROW_VERIFIER, ORC_ROW_TOWNSHIP_URL, ORC_ROW_MUNICIPAL_URL } from './lib/oh-statutory-authority.mjs';
import { isRegistryVerified } from './lib/oh-bbs-registry.mjs';
import { decideAction } from './permitting-ai-auditor.mjs';

const NOW = '2026-12-08T12:00:00.000Z';
let passed = 0;
function ok(name, fn) { fn(); passed++; console.log(`  ok  ${name}`); }
const loc = (name, type, county, offices = [], extra = {}) => ({ id: `loc-${name}`, name, state: 'OH', jurisdiction_type: type, county_name: county, offices, archived_offices: [], office_change_log: [], ...extra });
const rowOffice = (name, roles = ['right_of_way'], extra = {}) => ({ id: `o-${name}`, name, authority_roles: roles, authority_verification_status: 'needs_verification', ...extra });

ok('township resolves to its board of trustees with the ORC 5535.01 quote', () => {
  const r = resolveRowProvider(loc('Independence Township', 'township', 'Washington County'));
  assert.equal(r.status, 'resolved'); assert.equal(r.basis, 'statutory_township_roads');
  assert.equal(r.provider_name, 'Independence Township Board of Trustees');
  assert.equal(r.provider_type, 'government'); assert.equal(r.source_url, ORC_ROW_TOWNSHIP_URL);
  assert.match(r.quote, /board of township trustees shall maintain all such roads/i);
});

ok('villages and cities resolve to the municipal street authority with ORC 723.01', () => {
  const v = resolveRowProvider(loc('Ashville', 'village', 'Pickaway County'));
  assert.equal(v.provider_name, 'Village of Ashville — Streets & Right-of-Way');
  const c = resolveRowProvider(loc('Beachwood city', 'city', 'Cuyahoga County'));
  assert.equal(c.provider_name, 'City of Beachwood — Streets & Right-of-Way');
  assert.match(c.quote, /legislative authority of a municipal corporation/);
  assert.equal(c.source_url, ORC_ROW_MUNICIPAL_URL);
});

ok('counties resolve to county road authority; non-OH/KY and unknown types skip', () => {
  const oh = resolveRowProvider(loc('Stark County', 'county', 'Stark County'));
  assert.equal(oh.provider_name, 'Stark County Engineer');
  assert.match(oh.quote, /5543\.01/);
  const ky = resolveRowProvider({ ...loc('Boone County', 'county', 'Boone County'), state: 'KY' });
  assert.equal(ky.provider_name, 'Boone County Fiscal Court — Road Department');
  assert.equal(resolveRowProvider(loc('Mystery', null, 'Test County')).reason, 'unknown_jurisdiction_type');
  assert.equal(resolveRowProvider({ ...loc('X', 'city', 'Test'), state: 'IN' }).reason, 'unsupported_state');
});

ok('Kentucky cities resolve to municipal street authority under KRS 178.010(2)', () => {
  const c = resolveRowProvider({ ...loc('River Bluff', 'city', 'Jefferson County'), state: 'KY' });
  assert.equal(c.status, 'resolved');
  assert.equal(c.provider_name, 'City of River Bluff — Streets & Right-of-Way');
  assert.match(c.quote, /KRS 178\.010\(2\)/);
  assert.equal(c.verifier, 'ky-statutory-row');
  const plan = planRowPatch({ ...loc('River Bluff', 'city', 'Jefferson County', [rowOffice('River Bluff ROW office')]), state: 'KY' }, { now: NOW });
  assert.equal(plan.action, 'create');
  assert.equal(plan.promoted_office.authority_verified_by, 'ky-statutory-row');
});

ok('paper townships have no trustees and are skipped', () => {
  const l = loc('Euclid Village Township (paper — no permitting authority)', 'township', 'Cuyahoga County', [rowOffice('Some ROW office')]);
  assert.equal(resolveRowProvider(l).reason, 'paper_township');
  assert.equal(planRowPatch(l, { now: NOW }).reason, 'paper_township');
});

ok('create patch verifies the statutory office and archives a junk ROW office', () => {
  const l = loc('Ross Township', 'township', 'Butler County', [
    rowOffice('Theft Prevention Tips Road Department'),
    rowOffice('Ross Township Zoning', ['zoning']),
  ]);
  const p = planRowPatch(l, { now: NOW });
  assert.equal(p.action, 'create');
  const created = p.data.offices.find((o) => o.id === `statutory-${l.id}-row`);
  assert.equal(created.name, 'Ross Township Board of Trustees');
  assert.equal(created.authority_verification_status, 'staff_verified');
  assert.equal(created.authority_verified_by, STATUTORY_ROW_VERIFIER);
  assert.equal(created.completeness_flag, 'no_contact');
  assert.equal(created.workflow_steps.length > 0, true);
  assert.match(created.authority_verification_notes, /ORC 5535\.01/);
  assert.equal(p.data.archived_offices.length, 1);
  assert.equal(p.data.archived_offices[0].name, 'Theft Prevention Tips Road Department');
  assert.equal(p.data.archived_offices[0].retired_by, STATUTORY_ROW_VERIFIER);
  assert.equal(p.tombstoned[0].archived, true);
  assert.equal(p.data.offices.find((o) => o.name === 'Ross Township Zoning').authority_verification_status, 'needs_verification');
});

ok('partially emptied offices keep non-ROW roles with an NA tombstone', () => {
  const l = loc('Mixed Township', 'township', 'Test County', [rowOffice('Mixed Township Permits', ['right_of_way', 'zoning'])]);
  const p = planRowPatch(l, { now: NOW });
  const kept = p.data.offices.find((o) => o.name === 'Mixed Township Permits');
  assert.deepEqual(kept.authority_roles, ['zoning']);
  assert.equal(kept.not_applicable_roles.right_of_way.covering_office, 'Mixed Township Board of Trustees');
  assert.equal(kept.not_applicable_roles.right_of_way.cascade_tier, 'oh_statutory_row');
  assert.equal(p.data.archived_offices.length, 0);
});

ok('a matching trustee office with only the ROW role is promoted in place', () => {
  const l = loc('Plain Township', 'township', 'Stark County', [
    { id: 'trustees', name: 'Plain Township Board of Trustees', authority_roles: ['right_of_way'], authority_verification_status: 'needs_verification', contact_phone: '330-555-0100' },
  ]);
  const p = planRowPatch(l, { now: NOW });
  assert.equal(p.action, 'promote_existing');
  const o = p.data.offices[0];
  assert.equal(o.id, 'trustees'); assert.equal(o.authority_verification_status, 'staff_verified');
  assert.equal(o.contact_phone, '330-555-0100');
});

ok('verified ROW, tombstones, name conflicts, duplicates, and archived providers skip', () => {
  const l = loc('X Township', 'township', 'Test County', [rowOffice('ROW office')]);
  assert.equal(planRowPatch({ ...l, offices: [rowOffice('Verified', ['right_of_way'], { authority_verification_status: 'staff_verified' })] }, { now: NOW }).reason, 'already_verified');
  assert.equal(planRowPatch({ ...l, offices: [rowOffice('Old', [], { not_applicable_roles: { right_of_way: {} } })] }, { now: NOW }).reason, 'already_resolved');
  assert.equal(planRowPatch({ ...l, offices: [] }, { now: NOW }).reason, 'nothing_to_do');
  assert.equal(planRowPatch({ ...l, duplicate_of: 'other' }, { now: NOW }).reason, 'duplicate_locality');
  const archived = { ...l, archived_offices: [{ name: 'X Township Board of Trustees' }] };
  assert.equal(planRowPatch(archived, { now: NOW }).reason, 'provider_archived');
  const conflict = { ...l, offices: [rowOffice('X Township Board of Trustees', ['right_of_way', 'zoning'])] };
  assert.equal(planRowPatch(conflict, { now: NOW }).reason, 'provider_name_conflict');
});

ok('the plan is idempotent on its own output', () => {
  const l = loc('Ross Township', 'township', 'Butler County', [rowOffice('Road Department')]);
  const p = planRowPatch(l, { now: NOW });
  assert.equal(planRowPatch({ ...l, ...p.data }, { now: NOW }).reason, 'already_verified');
});

ok('guards treat statutory-verified offices like registry-verified offices', () => {
  const o = { verified_by: STATUTORY_ROW_VERIFIER };
  assert.equal(isRegistryVerified(o), true);
  const meta = { offices: [{ office_id: 'o1', name: 'X Township Board of Trustees', roles: ['right_of_way'], status: 'staff_verified', verified_by: STATUTORY_ROW_VERIFIER, evidence: [] }] };
  const ctx = { demoteAgreed: true, breakerTripped: false, verifiedAudited: 0, verifiedFlagged: 0, demoteTokens: 0, set: { breaker_pct: 5, demote_cap_hr: 50 } };
  assert.equal(decideAction(meta, { office_id: 'o1', type: 'role_not_supported_by_quote', field: 'right_of_way' }, ctx), 'discarded_registry_verified');
});

console.log(`\nPASS statutory-row — ${passed} checks`);
