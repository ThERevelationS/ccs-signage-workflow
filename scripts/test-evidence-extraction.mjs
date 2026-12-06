// test-evidence-extraction — the extraction-side half of the evidence-shape
// contract: quotes must be responsibility sentences (never nav/title glue),
// provider antecedents survive, and county scope language is captured into
// service_area. Pure functions, no network.
import assert from 'node:assert';
import { extract, scopeSentence } from './lib/office-research.mjs';
import { quoteEvidences } from './lib/evidence-shape.mjs';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.error('FAIL:', label); } };

// ── responsibility sentences outrank nav glue for the same role ──────────
{
  const pages = [{ url: 'https://countyexampleoh.gov/', text: [
    'Allen County Veterans Service Commission Building Department Child Support Enforcement Agency',
    'Home',
    'The Building Department issues building permits for all new construction in the county and reviews applications weekly.',
    'Contact the office with questions.',
  ].join('\n') }];
  const roles = extract(pages, new Set(['building']));
  const b = roles.find((r) => r.role === 'building');
  ok(b, 'building role extracted');
  ok(/issues building permits/i.test(b?.responsibility_quote || ''), `responsibility sentence wins over nav glue (got: ${(b?.responsibility_quote || '').slice(0, 80)})`);
  ok(quoteEvidences(b?.responsibility_quote || ''), 'winning quote passes the verifier quote shape');
}

// ── heading antecedent prepend: the provider line above the prose survives ─
{
  const pages = [{ url: 'https://countyexampleoh.gov/zoning', text: [
    'Zoning Inspector',
    'They are responsible for all planning and zoning permits within the county townships.',
  ].join('\n') }];
  const roles = extract(pages, new Set(['zoning']));
  const z = roles.find((r) => r.role === 'zoning');
  ok(/zoning inspector/i.test(z?.responsibility_quote || ''), `heading antecedent prepended (got: ${(z?.responsibility_quote || '').slice(0, 90)})`);
}

// ── county scope capture: verbatim coverage sentences land in service_area ─
{
  const pages = [
    { url: 'https://countyexampleoh.gov/building', text: [
      'The Building Department issues building permits for new construction and additions.',
    ].join('\n') },
    { url: 'https://countyexampleoh.gov/about', text: [
      'Building permits are required in all unincorporated areas of the county outside municipal corporations.',
    ].join('\n') },
  ];
  const noScope = extract(pages, new Set(['building']));
  ok(!(noScope.find((r) => r.role === 'building')?.service_area), 'no service_area without countyScope opt-in');
  const scoped = extract(pages, new Set(['building']), { countyScope: true });
  const b = scoped.find((r) => r.role === 'building');
  ok(/unincorporated/i.test(b?.service_area || ''), `scope sentence captured cross-page (got: ${b?.service_area})`);
  // a coverage sentence with NO role vocabulary does NOT attach cross-page —
  // a sewer district's township service area must not become building evidence
  const offTopic = extract([
    { url: 'https://countyexampleoh.gov/building', text: 'The Building Department issues building permits for new construction and additions.' },
    { url: 'https://countyexampleoh.gov/sewer', text: 'The sanitary district operates treatment plants in Bath, Shawnee and American Townships.' },
  ], new Set(['building']), { countyScope: true });
  ok(!(offTopic.find((r) => r.role === 'building')?.service_area), 'off-topic coverage sentence stays unattached');
  // same-page scope is preferred over cross-page
  const samePage = extract([{ url: 'https://x.gov/b', text: 'The Building Department issues building permits for new construction. Permits are required in unincorporated areas of the county before work begins.' }], new Set(['building']), { countyScope: true });
  ok(/unincorporated/i.test(samePage.find((r) => r.role === 'building')?.service_area || ''), 'same-page scope captured');
}

// ── scopeSentence itself ─────────────────────────────────────────────────
{
  ok(/unincorporated/i.test(scopeSentence('Welcome. Zoning permits are required in unincorporated areas of the county. Contact us.') || ''), 'scopeSentence finds coverage');
  assert.equal(scopeSentence('Welcome to the county website. Nothing about coverage here.'), null, 'no scope sentence → null');
}

// ── extraction-time name hygiene: doubled words collapse ─────────────────
{
  const pages = [{ url: 'https://x.gov/eng', text: [
    'Engineer Engineer',
    'The County Engineer issues right of way permits for work in the county road right of way.',
  ].join('\n') }];
  const roles = extract(pages, new Set(['right_of_way']));
  const r = roles.find((x) => x.role === 'right_of_way');
  ok(!/Engineer Engineer/.test(r?.office_name || ''), `doubled office name cleaned (got: ${r?.office_name})`);
}

{
  const roles = extract([
    { url: 'https://x.gov/calendar', text: 'The Building Department meeting about building permit fees is held every Monday.' },
    { url: 'https://x.gov/fees', text: 'Sign permits require a $50 fee.\nBuilding Department' },
    { url: 'https://x.gov/development', text: 'The Development Services Division issues building permits for all new commercial construction.' },
  ], new Set(['building', 'sign_permit']));
  ok(roles.length === 1 && roles[0].office_name === 'Development Services Division', 'duty prose beats a named meeting and an unnamed fee does not borrow the next heading');
}
{
  const referral = { url: 'https://x.gov/contact', text: 'Contact the Building Department for building permits.' };
  const duty = { url: 'https://x.gov/development', text: 'The Development Services Division is responsible for issuing building permits for all new commercial and residential construction.' };
  const pick = (pages) => extract(pages, new Set(['building']))[0]?.official_source_url;
  ok(pick([referral, duty]) === duty.url && pick([duty, referral]) === duty.url, 'shape outranks a better provider keyword match regardless of page order');
}

console.log(`\n${fail ? 'FAIL' : 'PASS'} evidence-extraction — ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
