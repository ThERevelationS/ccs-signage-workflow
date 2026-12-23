import assert from 'node:assert/strict';
import { needsRoleCall, researchDirectory } from './lib/permit-research-layers.mjs';

const localities = [
  { id: 'a', name: 'Alpha', jurisdiction_profile_id: 'p', offices: [
    { id: 'o', name: 'Development', authority_verification_status: 'staff_verified',
      authority_roles: ['building', 'zoning'], enforcement_only_roles: ['zoning'],
      unproven_roles: ['sign_permit', 'historic_review'], contact_phone: '555-0100' },
    { id: 'b', name: 'Inspector', authority_roles: ['building'] },
    { id: 'c', name: 'Clerk', contact_email: 'clerk@example.org' },
  ], archived_offices: [{ name: 'Old office', retired_reason: 'phantom: no listing' },
    { name: 'Bad scrape', retired_reason: 'phantom: garbled concatenation, no listing' }] },
  { id: 'b', name: 'Beta', contact_phone: '555-0199' },
  { id: 'c', name: 'Gamma' },
  { id: 'd', duplicate_of: 'a' },
];
const profiles = new Map([['p', { office_research: { roles: [
  { role: 'sign_permit', office_name: 'Development', applicability: 'potentially_applicable',
    official_source_url: 'https://alpha.gov/signs', contact_info: { email: 'signs@example.org' } },
  { role: 'building', office_id: 'another', office_name: 'Inspector', applicability: 'potentially_applicable',
    official_source_url: 'https://alpha.gov/building' },
] } }]]);
const before = structuredClone(localities);
const { rows, counts } = researchDirectory(localities, profiles);
assert.deepEqual(localities, before);
assert.deepEqual(counts, { verified: 1, enforcement: 1, role_lead: 1, office_contact: 2,
  office_name: 1, jurisdiction_contact: 1, jurisdiction_only: 1, recovered_lead: 1, archived_review: 1 });
const sign = rows.find((r) => r.role === 'sign_permit');
assert.equal(sign.layer, 'role_lead');
assert.equal(sign.phone, '555-0100');
assert.equal(sign.email, 'signs@example.org');
const inspector = rows.find((r) => r.office === 'Inspector');
assert.equal(inspector.layer, 'office_name');
assert.equal(inspector.email, '');
assert.equal(inspector.referral_email, 'clerk@example.org');
assert.equal(rows.find((r) => r.locality_id === 'c').layer, 'jurisdiction_only');
const websiteOnly = researchDirectory([{ id: 'a', contact_website: 'https://alpha.gov' }], new Map()).rows[0];
assert.equal(websiteOnly.layer, 'jurisdiction_contact');
assert.equal(websiteOnly.referral_website, 'https://alpha.gov');
assert.equal(needsRoleCall(localities[0], 'building'), false);
assert.equal(needsRoleCall(localities[0], 'zoning'), true);
const retired = { not_applicable_roles: { sign_permit: true } };
assert.equal(needsRoleCall({ ...localities[0], archived_offices: [retired] }, 'sign_permit'), true);
assert.equal(needsRoleCall({ archived_offices: [retired] }, 'sign_permit'), false);
assert.equal(needsRoleCall({ archived_offices: [{ ...retired, retired_reason: 'phantom: no listing' }] }, 'sign_permit'), true);
console.log('PASS permit research layers');
