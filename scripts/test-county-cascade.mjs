// County-provider cascade guard tests — positive proof plus the negative
// shapes that must never write covered_elsewhere.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  buildCountyOfficeIndex,
  countyProvidersFor,
  countyCoverageForOffice,
  coverageVerdicts,
  jurisdictionNamedVerbatim,
  explicitCoverageEvidence,
} from './lib/county-cascade.mjs';
import { buildResolutionPatch, validateResolutionPatch } from './lib/needs-review-adjudication.mjs';

const countyLoc = {
  id: 'county-loc', name: 'Example County', state: 'OH', jurisdiction_type: 'county',
  offices: [
    { id: 'county-building', name: 'Example County Building Department', authority_verification_status: 'staff_verified', authority_roles: ['building', 'electrical_inspection'] },
    { id: 'county-row', name: 'Example County Engineer', authority_verification_status: 'needs_verification', authority_roles: ['right_of_way'] },
  ],
};
const loc = {
  id: 'alpha', name: 'Alpha Township', state: 'OH', jurisdiction_type: 'township', county_name: 'Example County',
  offices: [{ id: 'target', name: 'Alpha Township permit office', authority_verification_status: 'needs_verification', authority_roles: ['building', 'electrical_inspection', 'right_of_way'] }],
};
const countyProfile = {
  name: 'Example County', state: 'OH', type: 'county',
  office_research: { roles: [
    { role: 'building', applicability: 'potentially_applicable', office_name: 'Example County Building Department', official_source_url: 'https://examplecountyoh.gov/building', responsibility_quote: 'The Example County Building Department issues building permits for Alpha Township under the county building program.' },
    // Correct role/provider, but jurisdiction is not named — county-wide scope is not enough.
    { role: 'electrical_inspection', applicability: 'potentially_applicable', office_name: 'Example County Building Department', official_source_url: 'https://examplecountyoh.gov/electrical', responsibility_quote: 'Electrical inspections are performed in the unincorporated areas of Example County.' },
    // The county engineer is not staff_verified, so even explicit proof may not cascade.
    { role: 'right_of_way', applicability: 'potentially_applicable', office_name: 'Example County Engineer', official_source_url: 'https://examplecountyoh.gov/roads', responsibility_quote: 'The Example County Engineer issues right-of-way permits for Alpha Township roads.' },
    // Names a different jurisdiction.
    { role: 'zoning', applicability: 'potentially_applicable', office_name: 'Example County Building Department', official_source_url: 'https://examplecountyoh.gov/zoning', responsibility_quote: 'The department reviews zoning permits for Beta Township.' },
  ] },
};

const index = buildCountyOfficeIndex([countyLoc]);
const providers = countyProvidersFor(loc, index);
assert.equal(providers.length, 1, 'county provider index admits only staff_verified county offices');
assert.equal(providers[0].name, 'Example County Building Department');

const coverage = countyCoverageForOffice({ loc, office: loc.offices[0], providers, countyProfile });
assert.deepEqual(coverage.map((c) => c.role), ['building'], 'only the verbatim named-jurisdiction role cascades');
assert.equal(coverage[0].provider_name, 'Example County Building Department');
assert.ok(!coverage.some((c) => c.role === 'right_of_way'), 'unverified county offices never cascade even with a matching role');

// No-cascade negatives.
assert.equal(explicitCoverageEvidence('Electrical inspections are performed in the unincorporated areas of Example County.', 'Alpha Township'), false, 'county-wide/unincorporated language alone is insufficient');
assert.equal(explicitCoverageEvidence('The county issues building permits for Beta Township.', 'Alpha Township'), false, 'evidence naming a different jurisdiction does not cascade');
assert.equal(jurisdictionNamedVerbatim('Permits for North Alpha Township are issued by the county.', 'Alpha Township'), false, 'prefixed similar jurisdiction names do not count as verbatim coverage');
assert.equal(jurisdictionNamedVerbatim('Carroll County issues the permit.', 'Carroll'), false, 'county references do not count as coverage of a same-named municipality');
assert.equal(jurisdictionNamedVerbatim('The county issues permits in Alpha Township.', 'Alpha Township'), true, 'exact bounded jurisdiction mention is accepted');
assert.equal(explicitCoverageEvidence('The county issues permits in Alpha Township.', 'Alpha Township'), true, 'jurisdiction named as the covered place is accepted');
assert.equal(explicitCoverageEvidence('The Lima/Allen County Building Department is responsible for enforcing the building code and issuing permits.', 'Lima'), false, 'a jurisdiction inside the provider name is not coverage evidence');
assert.equal(explicitCoverageEvidence('Contact the County Planning Commission, 12953 CO Road G, Bryan, to verify permit requirements.', 'Bryan'), false, 'a jurisdiction inside an address is not coverage evidence');
const unverifiedIndex = buildCountyOfficeIndex([{ ...countyLoc, offices: [{ ...countyLoc.offices[0], authority_verification_status: 'needs_verification' }] }]);
assert.equal(countyCoverageForOffice({ loc, office: loc.offices[0], providers: countyProvidersFor(loc, unverifiedIndex), countyProfile }).length, 0, 'unverified county provider blocks the cascade');
const noRoleOffice = { ...loc.offices[0], authority_roles: ['planning'] };
assert.equal(countyCoverageForOffice({ loc, office: noRoleOffice, providers, countyProfile }).length, 0, 'roles must match exactly');

// Ohio certified jurisdictions cannot push building/electrical to the county.
const cinci = { ...loc, name: 'Cincinnati', jurisdiction_type: 'city' };
const cinciProfile = { ...countyProfile, office_research: { roles: [{ ...countyProfile.office_research.roles[0], responsibility_quote: 'The county issues building permits for Cincinnati.' }] } };
assert.equal(countyCoverageForOffice({ loc: cinci, office: loc.offices[0], providers, countyProfile: cinciProfile }).length, 0, 'Ohio BBS-certified jurisdiction guard blocks building/electrical county cascade');

// Patch shape matches adjudication: roles move to not_applicable_roles, other
// offices are byte-identical, and a fully resolved office archives itself.
const verdict = coverageVerdicts(coverage)[0];
const live = { ...loc, offices: [...loc.offices, { id: 'sibling', name: 'Sibling', authority_roles: ['zoning'], authority_verification_status: 'staff_verified' }] };
const patch = buildResolutionPatch(live, 'target', verdict, { by: 'authority-verifier-county-cascade' });
assert.ifError(patch.error);
const valid = validateResolutionPatch(live, 'target', verdict, patch);
assert.deepEqual(valid.errors, [], 'cascade patch passes adjudication validation');
const targetAfter = patch.data.offices.find((o) => o.id === 'target');
assert.deepEqual(targetAfter.authority_roles, ['electrical_inspection', 'right_of_way'], 'only the proven role is removed');
assert.equal(targetAfter.not_applicable_roles.building.verdict, 'covered_elsewhere');
assert.equal(targetAfter.not_applicable_roles.building.covering_office, 'Example County Building Department');
const allRoles = { ...live, offices: [{ ...loc.offices[0], authority_roles: ['building'] }] };
const fullPatch = buildResolutionPatch(allRoles, 'target', verdict, { by: 'authority-verifier-county-cascade' });
assert.equal(fullPatch.archived, true, 'office with no remaining roles is archived rather than hard-deleted');
assert.equal(fullPatch.data.offices.some((o) => o.id === 'target'), false);

const verifierSrc = readFileSync('scripts/permitting-authority-verifier.mjs', 'utf8');
assert.ok(verifierSrc.includes('countyCoverageForOffice') && verifierSrc.includes('validateResolutionPatch') && verifierSrc.includes('CASCADE_LOG'), 'verifier wires the guarded cascade and writes a cascade audit log');

console.log('PASS county-cascade');
