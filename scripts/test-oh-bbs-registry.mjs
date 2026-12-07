#!/usr/bin/env node
import assert from 'node:assert/strict';
import { buildRegistryIndex, resolveBuildingProvider, planRegistryPatch, REGISTRY_VERIFIER } from './lib/oh-bbs-registry.mjs';
import { decideAction } from './permitting-ai-auditor.mjs';

const NOW = '2026-12-07T12:00:00.000Z';
let passed = 0;
function ok(name, fn) { fn(); passed++; console.log(`  ok  ${name}`); }
const row = (type, entity, county, certified, address = null, extra = {}) => ({
  politicaldescription: type, entity, countyname: county, commercial_certified: certified,
  commercial_buildingaddress: address, commercial_buildingphone1: extra.phone || null, commercial_email: extra.email || null,
  commercial_buildingofficer: extra.officer || null, exceptions: extra.exceptions || null,
  jurisdictionid: type === 'Municipal' ? null : `${type.toLowerCase()}|${entity.toLowerCase().replace(/\s+/g, '')}|${county.toLowerCase().split('||')[0].replace(/\s+/g, '')}`,
  objectid: extra.objectid || 1, last_edited_date: extra.edited || 1757442912013,
});
const loc = (name, type, county, offices = [], extra = {}) => ({ id: `loc-${name}`, name, state: 'OH', jurisdiction_type: type, county_name: county, offices, archived_offices: [], office_change_log: [], ...extra });

ok('township without certification resolves to certified county provider', () => {
  const rows = [
    row('Township', 'Plain', 'Stark', 'No'),
    row('County', 'Stark', 'Stark', 'Yes', '7235 Whipple Ave  N. Canton OH 44720', { phone: '330-451-1770', email: 'ajcavanaugh@starkcountyohio.gov' }),
  ];
  const r = resolveBuildingProvider(loc('Plain', 'township', 'Stark County'), buildRegistryIndex(rows));
  assert.equal(r.status, 'resolved'); assert.equal(r.basis, 'county_unincorporated'); assert.equal(r.provider_type, 'county'); assert.equal(r.provider_kind, 'county');
  assert.equal(r.provider_name, 'Stark County Building Department'); assert.equal(r.phone, '330-451-1770');
  assert.match(r.quote, /Township "Plain" \(Stark County\) commercial_certified=No/);
  assert.match(r.quote, /commercial_buildingaddress="7235 Whipple Ave  N\. Canton OH 44720"/);
});

ok('contracted municipal resolves through the county address', () => {
  const rows = [
    row('Municipal', 'Fayetteville', 'Brown', 'Yes', '2275 Bauer Rd Batavia OH 45103', { email: 'hwilson@clermontcountyohio.gov', objectid: 77 }),
    row('County', 'Clermont', 'Clermont', 'Yes', '2275 Bauer Rd Batavia OH 45103', { phone: '513-732-7213' }),
  ];
  const r = resolveBuildingProvider(loc('Fayetteville', 'village', 'Brown County'), buildRegistryIndex(rows));
  assert.equal(r.basis, 'contracted'); assert.equal(r.provider_name, 'Clermont County Building Department');
  assert.equal(r.provider_type, 'regional'); assert.equal(r.provider_kind, 'county');
  assert.match(decodeURIComponent(r.source_url), /objectid=77/);
});

ok('own certified city is its own municipal provider', () => {
  const rows = [row('Municipal', 'Centerville', 'Montgomery', 'Yes', '100 W Spring Valley Rd Centerville OH 45458', { email: 'building@centervilleohio.gov' })];
  const r = resolveBuildingProvider(loc('Centerville', 'city', 'Montgomery County'), buildRegistryIndex(rows));
  assert.equal(r.basis, 'own_certified'); assert.equal(r.provider_type, 'government'); assert.equal(r.provider_kind, 'municipal'); assert.equal(r.provider_name, 'Centerville Building Department');
});

ok('regional shared county address resolves by county e-mail domain', () => {
  const address = '510 W Water St Ste 120 Troy OH 45373';
  const rows = [
    row('County', 'Darke', 'Darke', 'Yes', address, { email: 'rengland@miamicountyohio.gov' }),
    row('County', 'Mercer', 'Mercer', 'Yes', address, { email: 'rengland@miamicountyohio.gov' }),
    row('County', 'Miami', 'Miami', 'Yes', address, { email: 'rengland@miamicountyohio.gov' }),
    row('Township', 'Union', 'Darke', 'No'),
    row('Township', 'Union', 'Miami', 'No'),
  ];
  const ix = buildRegistryIndex(rows);
  const darke = resolveBuildingProvider(loc('Union', 'township', 'Darke County'), ix);
  assert.equal(darke.provider_name, 'Miami County Building Department');
  assert.equal(darke.provider_type, 'regional'); assert.equal(darke.provider_kind, 'county'); assert.equal(darke.basis, 'county_unincorporated');
  const miami = resolveBuildingProvider(loc('Union', 'township', 'Miami County'), ix);
  assert.equal(miami.provider_name, 'Miami County Building Department');
  assert.equal(miami.provider_type, 'county'); assert.equal(miami.provider_kind, 'county');
});

ok('opaque shared regional e-mail domains stay unresolved', () => {
  const address = '205 Putnam St  Marietta OH 45750';
  const rows = [
    row('County', 'Washington', 'Washington', 'Yes', address, { email: 'seobd@wcgov.org' }),
    row('County', 'Monroe', 'Monroe', 'Yes', address, { email: 'seobd@wcgov.org' }),
    row('Township', 'Independence', 'Washington', 'No'),
  ];
  const r = resolveBuildingProvider(loc('Independence', 'township', 'Washington County'), buildRegistryIndex(rows));
  assert.equal(r.status, 'skip'); assert.equal(r.reason, 'provider_unresolved');
});

ok('ambiguous same-key registry rows are skipped', () => {
  const rows = [
    row('Municipal', 'Union', 'Montgomery', 'Yes', '1 Main St', { objectid: 1 }),
    row('Municipal', 'Union', 'Montgomery', 'No', null, { objectid: 2 }),
  ];
  const ix = buildRegistryIndex(rows);
  assert.equal(ix.ambiguous.size, 1);
  assert.equal(resolveBuildingProvider(loc('Union', 'city', 'Montgomery County'), ix).reason, 'ambiguous_registry');
});

ok('multi-county rows index under every ||-separated county', () => {
  const rows = [row('Municipal', 'Minster', 'Auglaize||Shelby', 'No')];
  const ix = buildRegistryIndex(rows);
  assert.equal(resolveBuildingProvider(loc('Minster', 'village', 'Auglaize County'), ix).status, 'resolved');
  assert.equal(resolveBuildingProvider(loc('Minster', 'village', 'Shelby County'), ix).status, 'resolved');
});

ok('shared municipal address resolves by email when exactly one entity matches', () => {
  const rows = [
    row('Municipal', 'Alpha', 'Test', 'Yes', '10 Shared Rd', { email: 'alpha@jointbuilding.gov', objectid: 10 }),
    row('Municipal', 'Beta', 'Test', 'Yes', '10 Shared Rd', { email: 'permits@jointbuilding.gov', objectid: 11 }),
  ];
  const r = resolveBuildingProvider(loc('Alpha', 'city', 'Test County'), buildRegistryIndex(rows));
  assert.equal(r.provider_name, 'Alpha Building Department');
});

ok('shared municipal address without an email discriminator is unresolved', () => {
  const rows = [
    row('Municipal', 'Alpha', 'Test', 'Yes', '10 Shared Rd', { email: 'permits@jointbuilding.gov', objectid: 10 }),
    row('Municipal', 'Beta', 'Test', 'Yes', '10 Shared Rd', { email: 'permits@jointbuilding.gov', objectid: 11 }),
  ];
  assert.equal(resolveBuildingProvider(loc('Alpha', 'city', 'Test County'), buildRegistryIndex(rows)).reason, 'provider_unresolved');
});

ok('township with uncertified county resolves to DIC with ORC quote', () => {
  const rows = [row('Township', 'NoCert', 'Adams', 'No'), row('County', 'Adams', 'Adams', 'No')];
  const r = resolveBuildingProvider(loc('NoCert', 'township', 'Adams County'), buildRegistryIndex(rows));
  assert.equal(r.provider_type, 'government'); assert.equal(r.provider_kind, 'state'); assert.equal(r.basis, 'state_no_certified_dept');
  assert.equal(r.provider_name, 'Ohio Division of Industrial Compliance — Bureau of Building Code Compliance');
  assert.match(r.quote, /ORC 3791\.04\(A\)\(1\)\(a\)/); assert.equal(r.address, ''); assert.equal(r.contact_website.includes('com.ohio.gov'), true);
});

ok('municipal source URL falls back to entity identity when the extract omits objectid', () => {
  const rows = [row('Municipal', 'NoObject', 'Test', 'No')];
  rows[0].objectid = null;
  const r = resolveBuildingProvider(loc('NoObject', 'city', 'Test County'), buildRegistryIndex(rows));
  assert.match(decodeURIComponent(r.source_url), /politicaldescription='Municipal' AND entity='NoObject' AND countyname='Test'/);
});

ok('uncertified municipal resolves to DIC even when its county is certified', () => {
  const rows = [row('Municipal', 'NoCert', 'Stark', 'No'), row('County', 'Stark', 'Stark', 'Yes', '1 County Ave')];
  const r = resolveBuildingProvider(loc('NoCert', 'city', 'Stark County'), buildRegistryIndex(rows));
  assert.equal(r.provider_type, 'government'); assert.equal(r.provider_kind, 'state'); assert.equal(r.basis, 'state_no_certified_dept');
});

function resolutionFixture() {
  const rows = [row('Municipal', 'Testville', 'Test', 'Yes', '1 Municipal Way', { email: 'testville@example.gov', officer: 'Pat Inspector', exceptions: 'I3\r\nH2' })];
  const ix = buildRegistryIndex(rows);
  const l = loc('Testville', 'city', 'Test County');
  return { l, r: resolveBuildingProvider(l, ix) };
}

ok('existing matching building-only office is promoted in place', () => {
  const { l, r } = resolutionFixture();
  l.offices = [{ id: 'existing', name: 'Testville Building Department', authority_roles: ['building'], authority_verification_status: 'needs_verification', contact_phone: '555-0100' }];
  const p = planRegistryPatch(l, r, { now: NOW });
  assert.equal(p.action, 'promote_existing'); assert.equal(p.data.offices.length, 1);
  const o = p.data.offices[0]; assert.equal(o.id, 'existing'); assert.equal(o.authority_verification_status, 'staff_verified');
  assert.equal(o.authority_verified_by, REGISTRY_VERIFIER); assert.equal(o.contact_phone, '555-0100');
  assert.equal(o.contact_address, '1 Municipal Way'); assert.equal(o.contact_person, 'Pat Inspector');
  assert.deepEqual(o.authority_roles, ['building']); assert.match(o.contact_notes, /oh-bbs-registry/);
  assert.deepEqual(r.exceptions, ['I3', 'H2']); assert.match(o.authority_verification_notes, /excludes occupancy groups I3, H2/i);
  assert.match(o.authority_verification_notes, /municipal provider/);
});

ok('matching office with extra roles is not promoted; new office is created and old building role tombstoned', () => {
  const { l, r } = resolutionFixture();
  l.offices = [{ id: 'mixed', name: 'Testville Building Department', authority_roles: ['building', 'zoning'], authority_verification_status: 'needs_verification' }];
  const p = planRegistryPatch(l, r, { now: NOW });
  assert.equal(p.action, 'create'); assert.equal(p.data.offices.length, 2);
  const mixed = p.data.offices.find((o) => o.id === 'mixed');
  assert.deepEqual(mixed.authority_roles, ['zoning']); assert.ok(mixed.not_applicable_roles.building);
  assert.equal(mixed.not_applicable_roles.building.covering_office, 'Testville Building Department');
  assert.equal(p.tombstoned.length, 1); assert.equal(p.tombstoned[0].archived, false);
});

ok('bogus building-only office is archived by the resolution helper', () => {
  const { l, r } = resolutionFixture();
  l.offices = [{ id: 'bogus', name: 'Testville Permits', authority_roles: ['building'], authority_verification_status: 'needs_verification' }];
  const p = planRegistryPatch(l, r, { now: NOW });
  assert.equal(p.action, 'create'); assert.equal(p.data.offices.length, 1); assert.equal(p.data.archived_offices.length, 1);
  assert.equal(p.tombstoned[0].archived, true); assert.equal(p.data.archived_offices[0].retired_by, REGISTRY_VERIFIER);
});

ok('already verified, already tombstoned, duplicate, and archived-provider localities skip', () => {
  const { l, r } = resolutionFixture();
  assert.equal(planRegistryPatch({ ...l, offices: [{ name: 'X', authority_roles: ['building'], authority_verification_status: 'staff_verified' }] }, r, { now: NOW }).reason, 'already_verified');
  assert.equal(planRegistryPatch({ ...l, offices: [{ name: 'X', authority_roles: [], not_applicable_roles: { building: {} } }] }, r, { now: NOW }).reason, 'already_resolved');
  assert.equal(planRegistryPatch({ ...l, duplicate_of: 'other' }, r, { now: NOW }).reason, 'duplicate_locality');
  assert.equal(planRegistryPatch({ ...l, archived_offices: [{ name: 'Testville Building Department' }] }, r, { now: NOW }).reason, 'provider_archived');
});

ok('plan is idempotent on its own output and quote uses registry values', () => {
  const { l, r } = resolutionFixture();
  const p = planRegistryPatch(l, r, { now: NOW });
  const after = { ...l, ...p.data };
  assert.equal(planRegistryPatch(after, r, { now: NOW }).reason, 'already_verified');
  assert.match(r.quote, /Testville/); assert.match(r.quote, /1 Municipal Way/); assert.doesNotMatch(r.quote, /invented provider/i);
  const created = p.data.offices.find((o) => o.id === `bbs-${l.id}-building`);
  assert.equal(created.workflow_steps.length, 4); assert.equal(created.workflow_steps[0].id.startsWith(created.id), true);
});

ok('auditor discards demotion findings against registry-verified offices', () => {
  const meta = { offices: [{ office_id: 'o1', name: 'Testville Building Department', roles: ['building'], status: 'staff_verified', verified_by: REGISTRY_VERIFIER, evidence: [] }] };
  const ctx = { demoteAgreed: true, breakerTripped: false, verifiedAudited: 0, verifiedFlagged: 0, demoteTokens: 0, set: { breaker_pct: 5, demote_cap_hr: 50 } };
  assert.equal(decideAction(meta, { office_id: 'o1', type: 'role_not_supported_by_quote', field: 'building' }, ctx), 'discarded_registry_verified');
  assert.equal(decideAction(meta, { office_id: 'o1', type: 'wrong_jurisdiction' }, ctx), 'discarded_registry_verified');
});

console.log(`PASS oh-bbs-registry — ${passed} passed, 0 failed`);
