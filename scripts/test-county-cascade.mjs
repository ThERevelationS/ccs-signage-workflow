// Focused regression test for county-provider cascade evidence rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCountyOfficeIndex,
  countyProvidersFor,
  countyCoverageForOffice,
  coverageVerdicts,
  jurisdictionNamedVerbatim,
  explicitCoverageEvidence,
  unincorporatedCoverageEvidence,
  townshipCascadeLocality,
  countyEngineerProvider,
  cascadeAlreadyResolved,
  officialCountySource,
  CASCADE_TIER_VERBATIM,
  CASCADE_TIER_UNINCORPORATED,
} from './lib/county-cascade.mjs';
import { buildResolutionPatch, validateResolutionPatch } from './lib/needs-review-adjudication.mjs';

const countyLoc = {
  id: 'county-alpha', state: 'OH', name: 'Alpha County', jurisdiction_type: 'county',
  offices: [
    { id: 'co-building', name: 'Alpha County Building Department', authority_verification_status: 'staff_verified', authority_roles: ['building', 'electrical_inspection'] },
    { id: 'co-engineer', name: 'Alpha County Engineer', authority_verification_status: 'needs_verification', authority_roles: ['right_of_way'] },
  ],
};
const loc = {
  id: 'loc-alpha-twp', state: 'OH', name: 'Alpha Township', jurisdiction_type: 'township', county_name: 'Alpha County',
  offices: [{ id: 'twp-office', name: 'Alpha Township Zoning Office', authority_verification_status: 'needs_verification', authority_roles: ['building', 'electrical_inspection', 'right_of_way'] }],
};
const countyProfile = {
  state: 'OH', name: 'Alpha County', website_url: 'https://alphacountyoh.gov/',
  office_research: {
    roles: [
      {
        role: 'building', applicability: 'potentially_applicable', office_name: 'Alpha County Building Department',
        official_source_url: 'https://alphacountyoh.gov/building/permitting',
        responsibility_quote: 'The county building department issues building permits in Alpha Township and inspects construction there.',
      },
      {
        role: 'electrical_inspection', applicability: 'potentially_applicable', office_name: 'Alpha County Building Department',
        official_source_url: 'https://alphacountyoh.gov/building/electrical',
        responsibility_quote: 'Electrical inspections are performed in the unincorporated areas of Alpha County.',
      },
      {
        role: 'right_of_way', applicability: 'potentially_applicable', office_name: 'Alpha County Engineer',
        official_source_url: 'https://alphacountyoh.gov/engineer',
        responsibility_quote: 'The Alpha County Engineer issues right-of-way permits for county roads throughout the county.',
      },
    ],
  },
};

// Verbatim matching must reject stems/substrings and nearby different places.
assert.equal(jurisdictionNamedVerbatim('Lisbon Village permits are issued here', 'Lisbon'), false);
assert.equal(jurisdictionNamedVerbatim('East Liverpool permits are issued here', 'Liverpool'), false);
assert.equal(jurisdictionNamedVerbatim('Alpha Township building permits are issued by the county', 'Alpha Township'), true);

// Coverage position: a verbatim mention alone is not enough; it must attach to
// the permitting/inspection action rather than sitting in a name or address.
assert.equal(explicitCoverageEvidence('The county issues building permits in Alpha Township.', 'Alpha Township'), true);
assert.equal(explicitCoverageEvidence('Alpha Township building permits are issued by the county.', 'Alpha Township'), true);
assert.equal(explicitCoverageEvidence('Electrical inspections are performed in unincorporated areas of the county', 'Alpha Township'), false);
assert.equal(explicitCoverageEvidence('The Lima/Allen County Building Department is responsible for enforcing the building code and issuing permits.', 'Lima'), false);
assert.equal(explicitCoverageEvidence('Contact the County Planning Commission, 12953 CO Road G, Bryan, to verify permit requirements.', 'Bryan'), false);

// Tier-B primitive: coverage scope, action, and role topic must be in one
// sentence. Negative/subset/off-topic statements are rejected.
assert.equal(unincorporatedCoverageEvidence('Electrical inspections are performed in the unincorporated areas of Alpha County.', 'electrical_inspection'), true);
assert.equal(unincorporatedCoverageEvidence('All permits required in unincorporated areas are issued by the Alpha County Building Department.', 'building', { providerName: 'Alpha County Building Department' }), true);
assert.equal(unincorporatedCoverageEvidence('The county does not perform electrical inspections in unincorporated areas.', 'electrical_inspection'), false);
assert.equal(unincorporatedCoverageEvidence('Electrical inspections are performed in the unincorporated areas of Alpha, Beta, and Gamma Townships.', 'electrical_inspection'), false);
assert.equal(unincorporatedCoverageEvidence('Zoning applies in unincorporated areas. The electrical office is open weekdays.', 'electrical_inspection'), false);
assert.equal(unincorporatedCoverageEvidence('County-wide building code applies to construction in unincorporated areas... permits are issued by this department.', 'building'), true);

// Place/provider/source guards.
assert.equal(townshipCascadeLocality({ state: 'OH', jurisdiction_type: 'township', name: 'Alpha Township' }), true);
assert.equal(townshipCascadeLocality({ state: 'OH', jurisdiction_type: 'city', name: 'Alpha' }), false);
assert.equal(townshipCascadeLocality({ state: 'OH', jurisdiction_type: 'village', name: 'Alpha' }), false);
assert.equal(townshipCascadeLocality({ state: 'KY', jurisdiction_type: 'community', name: 'Alpha' }), false);
assert.equal(townshipCascadeLocality({ state: 'KY', jurisdiction_type: 'unincorporated community', name: 'Alpha' }), true);
assert.equal(countyEngineerProvider('Alpha County Engineer', 'Alpha County'), true);
assert.equal(countyEngineerProvider('Alpha County Building Department', 'Alpha County'), false);
assert.equal(officialCountySource('https://alphacountyoh.gov/engineer', countyProfile), true);
assert.equal(officialCountySource('https://content-farm.example/alpha-county-permits', countyProfile), false);

const index = buildCountyOfficeIndex([countyLoc]);
const providers = countyProvidersFor(loc, index);
assert.equal(providers.length, 1);
assert.equal(providers[0].name, 'Alpha County Building Department');

const coverage = countyCoverageForOffice({ loc, office: loc.offices[0], providers, countyProfile });
assert.deepEqual(coverage.map((x) => x.role).sort(), ['building', 'electrical_inspection']);
const tierByRole = Object.fromEntries(coverage.map((x) => [x.role, x.cascade_tier]));
assert.equal(tierByRole.building, CASCADE_TIER_VERBATIM);
assert.equal(tierByRole.electrical_inspection, CASCADE_TIER_UNINCORPORATED);
assert.equal(coverage.some((x) => x.role === 'right_of_way'), false); // engineer is not staff_verified

const verdicts = coverageVerdicts(coverage);
assert.equal(verdicts.length, 2); // tiers are never blended into one evidence group
for (const v of verdicts) assert.ok(v.cascade_tier);
const live = { ...loc, offices: [...loc.offices, { id: 'sibling', name: 'Sibling', authority_roles: ['zoning'], authority_verification_status: 'staff_verified' }] };
const verdict = verdicts.find((v) => v.cascade_tier === CASCADE_TIER_VERBATIM);
const patch = buildResolutionPatch(live, 'twp-office', verdict, { by: 'test' });
assert.ifError(patch.error);
const targetAfter = patch.data.offices.find((o) => o.id === 'twp-office');
assert.equal(targetAfter.not_applicable_roles.building.cascade_tier, CASCADE_TIER_VERBATIM);
assert.equal(targetAfter.not_applicable_roles.building.evidence[0].cascade_tier, CASCADE_TIER_VERBATIM);
assert.deepEqual(targetAfter.authority_roles.sort(), ['electrical_inspection', 'right_of_way'].sort());
const valid = validateResolutionPatch(live, 'twp-office', verdict, patch);
assert.deepEqual(valid.errors, []);

// Tier B must never generalize into incorporated or ambiguous localities, even
// with exactly the same county-scope quote.
for (const type of ['city', 'village', 'municipality']) {
  const place = { ...loc, jurisdiction_type: type, offices: [{ ...loc.offices[0], authority_roles: ['electrical_inspection'] }] };
  const cov = countyCoverageForOffice({ loc: place, office: place.offices[0], providers, countyProfile });
  assert.equal(cov.length, 0, type);
}
const ambiguousKy = { ...loc, state: 'KY', jurisdiction_type: 'community', offices: [{ ...loc.offices[0], authority_roles: ['electrical_inspection'] }] };
assert.equal(countyCoverageForOffice({ loc: ambiguousKy, office: ambiguousKy.offices[0], providers, countyProfile }).length, 0);

// ROW Tier B is reserved for the county engineer. A verified engineer with a
// county-scope road quote cascades to a township; a non-engineer provider does
// not, even if it repeats the same sentence.
const engineerCounty = {
  ...countyLoc,
  offices: [{ id: 'eng', name: 'Alpha County Engineer', authority_verification_status: 'staff_verified', authority_roles: ['right_of_way'] }],
};
const engineerProviders = countyProvidersFor(loc, buildCountyOfficeIndex([engineerCounty]));
const rowOffice = { ...loc.offices[0], authority_roles: ['right_of_way'] };
const rowCoverage = countyCoverageForOffice({ loc, office: rowOffice, providers: engineerProviders, countyProfile });
assert.equal(rowCoverage.length, 1);
assert.equal(rowCoverage[0].cascade_tier, CASCADE_TIER_UNINCORPORATED);
const nonEngineerCounty = {
  ...countyLoc,
  offices: [{ id: 'plan', name: 'Alpha County Planning Commission', authority_verification_status: 'staff_verified', authority_roles: ['right_of_way'] }],
};
const nonEngineerProviders = countyProvidersFor(loc, buildCountyOfficeIndex([nonEngineerCounty]));
assert.equal(countyCoverageForOffice({ loc, office: rowOffice, providers: nonEngineerProviders, countyProfile }).length, 0);

// Unofficial sources never carry Tier B, even with perfect text.
const unofficialProfile = JSON.parse(JSON.stringify(countyProfile));
unofficialProfile.office_research.roles[1].official_source_url = 'https://permit-blog.example/alpha-county-electrical';
const electricOnly = { ...loc.offices[0], authority_roles: ['electrical_inspection'] };
assert.equal(countyCoverageForOffice({ loc, office: electricOnly, providers, countyProfile: unofficialProfile }).length, 0);

// Township zoning/sign roles never cascade on generic unincorporated-area
// language. Lorain-style planning/zoning phrasing proves at most a lead; the
// township's own zoning body remains open unless it is named verbatim.
const betaCountyLoc = {
  id: 'county-beta', state: 'OH', name: 'Beta County', jurisdiction_type: 'county',
  offices: [{ id: 'beta-dev', name: 'Beta County Community Development Department', authority_verification_status: 'staff_verified', authority_roles: ['building', 'electrical_permit', 'electrical_inspection', 'zoning', 'sign_permit'] }],
};
const betaTwp = {
  id: 'loc-beta-twp', state: 'OH', name: 'Beta Township', jurisdiction_type: 'township', county_name: 'Beta County',
  offices: [{ id: 'beta-zoning', name: 'Beta Township Zoning Office', authority_verification_status: 'needs_verification', authority_roles: ['building', 'electrical_permit', 'electrical_inspection', 'zoning', 'sign_permit'] }],
};
const betaProviders = countyProvidersFor(betaTwp, buildCountyOfficeIndex([betaCountyLoc]));
const betaProfile = {
  state: 'OH', name: 'Beta County', website_url: 'https://betacountyoh.gov/',
  office_research: { roles: [] },
};
const addBetaEvidence = (role, quote) => betaProfile.office_research.roles.push({
  role, applicability: 'potentially_applicable', office_name: 'Beta County Community Development Department',
  official_source_url: 'https://betacountyoh.gov/development',
  responsibility_quote: quote,
});
const lorainStyle = 'The main area of service and responsibility for the County are the unincorporated townships which rely on the Planning and Zoning staff at Community Development.';
for (const role of ['zoning', 'sign_permit']) addBetaEvidence(role, lorainStyle);
let betaCoverage = countyCoverageForOffice({ loc: betaTwp, office: { ...betaTwp.offices[0], authority_roles: ['zoning', 'sign_permit'] }, providers: betaProviders, countyProfile: betaProfile });
assert.deepEqual(betaCoverage, []);

// Butler-style language still covers building/electrical structurally, but the
// zoning clause in the same sentence is not enough to displace township zoning.
betaProfile.office_research.roles = [];
const butlerStyle = 'The department is responsible for enforcing the building code, electrical code and zoning regulations for the unincorporated areas of Butler County.';
for (const role of ['building', 'electrical_permit', 'electrical_inspection', 'zoning']) addBetaEvidence(role, butlerStyle);
betaCoverage = countyCoverageForOffice({ loc: betaTwp, office: { ...betaTwp.offices[0], authority_roles: ['building', 'electrical_permit', 'electrical_inspection', 'zoning'] }, providers: betaProviders, countyProfile: betaProfile });
assert.deepEqual(betaCoverage.map((x) => x.role).sort(), ['building', 'electrical_inspection', 'electrical_permit'].sort());
assert.ok(betaCoverage.every((x) => x.cascade_tier === CASCADE_TIER_UNINCORPORATED));

// Tier A is unchanged: zoning may cascade when the township is named verbatim
// in coverage position on the county provider's evidence.
betaProfile.office_research.roles = [];
addBetaEvidence('zoning', 'The county administers zoning in Beta Township under the township coverage agreement.');
betaCoverage = countyCoverageForOffice({ loc: betaTwp, office: { ...betaTwp.offices[0], authority_roles: ['zoning'] }, providers: betaProviders, countyProfile: betaProfile });
assert.equal(betaCoverage.length, 1);
assert.equal(betaCoverage[0].role, 'zoning');
assert.equal(betaCoverage[0].cascade_tier, CASCADE_TIER_VERBATIM);

// A second pass over the same office+role+provider cascade is a no-op even if
// a stale backfill transiently resurrected the role in authority_roles. With
// no coverage rows there is no resolution patch and therefore nothing to write.
const cascadedOffice = {
  ...betaTwp.offices[0],
  authority_roles: ['zoning'],
  not_applicable_roles: {
    zoning: {
      verdict: 'covered_elsewhere',
      covering_office: 'Beta County Community Development Department',
      evidence: [],
    },
  },
};
assert.equal(cascadeAlreadyResolved(cascadedOffice, 'zoning', 'Beta County Community Development Department'), true);
assert.equal(countyCoverageForOffice({ loc: betaTwp, office: cascadedOffice, providers: betaProviders, countyProfile: betaProfile }).length, 0);

// Verifier must actually use the cascade helpers and carry tier metadata.
const verifierSrc = fs.readFileSync(new URL('./permitting-authority-verifier.mjs', import.meta.url), 'utf8');
assert.match(verifierSrc, /countyCoverageForOffice/);
assert.match(verifierSrc, /coverageVerdicts/);
assert.match(verifierSrc, /cascade_tier/);
assert.match(verifierSrc, /prioritizeVerifyFirstLocalities/);
assert.match(verifierSrc, /matchingArchiveFor\(cand, workingLive\.archived_offices\)/);

console.log('PASS county-cascade');
