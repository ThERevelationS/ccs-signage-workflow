#!/usr/bin/env node
// Regression checks for the KY planning-unit zoning planner.
import { planKyZoningPatch } from './lib/ky-zoning-units.mjs';

const unit = (over) => ({ county: 'Carter', cities: [], unit: 'Olive Hill Planning Commission', unit_type: 'City Independent', zoning: 'Yes', zoning_coverage: 'Citywide', phone: '606-555-0100', email: '', zoned: true, countyKey: 'carter', ...over });
const model = {
  cityMap: {
    'olive hill': unit({}),
    'danville': unit({ county: 'Boyle', countyKey: 'boyle', unit: 'Danville-Boyle County Planning Commission', unit_type: 'Joint' }),
  },
  countyWide: {
    hancock: unit({ county: 'Hancock', countyKey: 'hancock', unit: 'Hancock County Urban Planning Commission', zoning_coverage: 'Countywide' }),
  },
  noneCounties: new Set(['owsley']),
  kadis: new Set(['hancock', 'carter']),
};

const office = (name, roles, status = null) => ({ id: `o-${name}`, name, authority_roles: roles, ...(status ? { authority_verification_status: status } : {}) });
const loc = (over) => ({ id: 'l1', name: 'Olive Hill', state: 'KY', county_name: 'Carter County', jurisdiction_type: 'city', offices: [office('Zoning office', ['zoning', 'sign_permit'])], ...over });

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } };

// 1. city-independent unit verifies zoning+sign to the commission
const p1 = planKyZoningPatch(loc({}), model);
check('city verify action', p1.action === 'create');
check('city provider', p1.provider_name === 'Olive Hill Planning Commission');
check('city roles', (p1.target_roles || []).join('+') === 'zoning+sign_permit');
check('city phone carried', p1.promoted_office?.contact_phone === '606-555-0100');

// 2. joint-unit member city resolves to the joint commission
const p2 = planKyZoningPatch(loc({ name: 'Danville', county_name: 'Boyle County' }), model);
check('joint member provider', p2.provider_name === 'Danville-Boyle County Planning Commission');

// 3. county row with countywide unit + kadis confirmation verifies
const p3 = planKyZoningPatch(loc({ name: 'Hancock County', county_name: 'Hancock County', jurisdiction_type: 'county' }), model);
check('county verify', p3.action === 'create' && p3.provider_name === 'Hancock County Urban Planning Commission');

// 4. county row in NONE county, kadis-absent: zoning N/A, sign NOT touched
const p4 = planKyZoningPatch(loc({ name: 'Owsley County', county_name: 'Owsley County', jurisdiction_type: 'county', offices: [office('Zoning office', ['zoning'])] }), model);
check('na tombstone', p4.action === 'tombstone_na');
check('na roles zoning-only', (p4.target_roles || []).join('') === 'zoning');

// 5. city in NONE county but with own unit still verifies (mixed county correctness)
const p5 = planKyZoningPatch(loc({ name: 'Olive Hill', county_name: 'Owsley County' }), { ...model, noneCounties: new Set(['owsley']) });
check('own-unit beats NONE county', p5.action === 'create');

// 6. Jefferson County resolves per the Louisville Metro LDC: small cities fall to
//    Louisville Metro zoning authority; the twelve self-zoning cities verify locally
const p6 = planKyZoningPatch(loc({ name: 'Woodlawn Park', county_name: 'Jefferson County', offices: [office('City hall', ['zoning', 'sign_permit'])] }), model);
check('jefferson small city -> metro', p6.action === 'create' && /Louisville Metro/.test(p6.provider_name || ''));
check('jefferson metro roles include signs', (p6.target_roles || []).includes('sign_permit'));
const p6b = planKyZoningPatch(loc({ name: 'Shively', county_name: 'Jefferson County', offices: [office('City hall', ['zoning'])] }), model);
check('self-zoning city -> own authority', p6b.action === 'create' && /Shively/.test(p6b.provider_name || ''));
check('self-zoning roles zoning-only', (p6b.target_roles || []).join(',') === 'zoning');

// 7. never touches an already-verified office
const p7 = planKyZoningPatch(loc({ offices: [office('Olive Hill Planning Commission', ['zoning', 'sign_permit'], 'staff_verified')] }), model);
check('verified untouched', p7.action === 'skip');

// 8. multi-role offices are never stripped
const p8 = planKyZoningPatch(loc({ offices: [office('Olive Hill Planning Commission', ['zoning', 'sign_permit']), office('City hall', ['zoning', 'building'])] }), model);
const t8 = (p8.tombstoned || []).map((t) => t.office);
check('multi-role protected', !t8.includes('City hall'));

// 9. NONE county sign permits survive (police-power distinction)
const p9 = planKyZoningPatch(loc({ name: 'Booneville', county_name: 'Owsley County', offices: [office('Zoning office', ['zoning', 'sign_permit'])] }), model);
check('multi-role sign office survives NA', p9.action === 'skip' || !(p9.tombstoned || []).length);

// 10. county unit without kadis confirmation skips county rows
const p10 = planKyZoningPatch(loc({ name: 'Nofirm County', county_name: 'Nofirm County', jurisdiction_type: 'county' }), { ...model, countyWide: { nofirm: unit({ unit: 'Nofirm County Planning Commission' }) }, kadis: new Set(['carter']) });
check('unconfirmed county skip', p10.reason === 'county_unit_not_confirmed_current');

console.log(`${fail ? 'FAIL' : 'PASS'} ky-zoning — ${pass} checks${fail ? `, ${fail} failed` : ''}`);
process.exit(fail ? 1 : 0);
