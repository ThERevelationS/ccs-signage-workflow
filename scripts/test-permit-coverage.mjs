import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { researchDirectory } from './lib/permit-research-layers.mjs';
import { buildCoverage } from './lib/permit-coverage.mjs';
import { researchFields } from './lib/permit-field-research.mjs';
import { archiveExtraction, replayExtraction } from './lib/permit-evidence-history.mjs';
import { scoreAnswers } from './lib/ai-extract-guard.mjs';
import { attachLegacy } from './lib/permit-legacy-leads.mjs';

const now = Date.parse('2026-01-10');
const day = 86400000;
const office = { id: 'o', name: 'Building Department', authority_roles: ['building','zoning'], contact_phone: '555-0123' };
const loc = { id: 'a', name: 'Town', offices: [office], contact_website: 'https://town.gov' };
const rows = () => researchDirectory([loc], new Map()).rows;
const fresh = () => ({ history: {}, checks: {} });
const completed = { id: 'l', locality_id: 'a', locality_office_id: 'o', office_type: 'Building', office_types: ['building', 'zoning'], approval_date: '2026-01-07',
  submitted_date: '2026-01-02', jurisdiction_fee_amount: 35, jurisdiction_fee_status: 'paid', submission_method: 'portal' };

test('only successful, correctly linked permit lines influence a role; history survives mirror rollover', () => {
  const state = fresh(), data = rows();
  const result = buildCoverage(data, [completed, completed, { ...completed, id: 'test', is_sample: true },
    { ...completed, id: 'denied', denial_date: '2026-01-09' }, { ...completed, id: 'open', approval_date: null },
    { ...completed, id: 'other', locality_id: 'b' }], state, now);
  assert.equal(result.successes, 2);
  assert.equal(data[0].ccs_days, 5);
  assert.equal(data[0].ccs_paid, 35);
  assert.equal(data[0].ccs_method, 'portal');
  assert.equal(data[0].revisit_days, 365);
  assert.equal(data[0].layer, 'office_contact');
  assert.equal(data[1].ccs_successes, 0);
  buildCoverage(data, [], state, now);
  assert.equal(data[0].ccs_successes, 1);
  buildCoverage(data, [{ ...completed, approval_date: null }], state, now);
  assert.equal(data[0].ccs_successes, 0);
});

test('missing fields and authority are independent; projects, broken contacts and new proof override cooldowns', () => {
  const state = fresh(), data = rows();
  const first = buildCoverage(data, [], state, now);
  assert.equal(first.jurisdictions, 1);
  assert.equal(first.totals.direct, 1);
  for (const job of first.due) {
    assert(!job.missing.includes('phone'));
    state.checks[job.row.coverage_id] = { at: now, signal: job.signal, readiness_version: 2 };
  }
  assert.equal(buildCoverage(data, [], state, now + day).due.length, 0);
  assert.equal(buildCoverage(data, [], state, now + 60 * day).due.length, 2);
  assert.equal(buildCoverage(data, [{ ...completed, approval_date: '', created_date: '2026-01-11' }], state, now + day).due.length, 2);
  data[0].broken_contact = true;
  assert.equal(buildCoverage(data, [], state, now + 1).due.length, 1);
  const confidence = data[1].authority_confidence, completeness = data[1].completeness;
  data[1].email = 'town@example.org';
  data[1].research_quote = 'New information';
  assert.equal(buildCoverage(data, [], state, now + 1).due.length, 2);
  assert.equal(data[1].authority_confidence, confidence);
  assert(data[1].completeness > completeness);
});

test('field queries keep same-site suggestions separate from existing data', async () => {
  const job = buildCoverage(rows(), [], fresh(), now).due[0];
  job.row.permit_site = 'https://town.gov/broken';
  const visited = [];
  const result = await researchFields(job, async (site, opts) => {
    visited.push(site);
    if (site === job.row.permit_site) return null;
    assert(opts.roleKey.test('/fees'));
    return { site, pages: [{ url: site, text: 'Building Department 555-111-1111 hello@town.gov' },
      { url: 'https://wrong.gov', text: 'Building Department fee schedule' }] };
  });
  assert.equal(result.leads.email.value, 'hello@town.gov');
  assert.deepEqual(visited, [job.row.permit_site, job.row.jurisdiction_site]);
  assert.equal(result.leads.phone, undefined);
  assert.equal(result.leads.fees, undefined);
  assert.equal(job.row.phone, '555-0123');
  assert(!job.row.email);
});

test('legacy suggestions never transfer across localities, overwrite contacts or promote archived offices', () => {
  const data = rows();
  const a = { locality_id: 'a', office_name: office.name, role: 'building', source_url: 'https://town.gov/permits', phone: '555-0899', at: now };
  attachLegacy(data, [{ ...a, locality_id: 'b' }]);
  assert(!data[0].historical_url);
  attachLegacy(data, [a]);
  assert.equal(data[0].historical_contact, a.phone);
  assert.equal(data[0].phone, '555-0123');
  assert.equal(data[0].layer, 'office_contact');
  assert(!data[1].historical_contact);
  const ambiguous = rows();
  attachLegacy([...ambiguous, { ...ambiguous[0] }], [a]);
  assert(!ambiguous[0].historical_url);
});

test('archived output retains a rejected answer and exact source for offline re-scoring', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coverage-'));
  const quote = 'The Building Department issues building permits for this city.';
  const meta = { locality_id: 'a', pages: [{ url: 'https://town.gov', full_text: quote }] };
  const answer = { role: 'building', office_name: 'Building Department', source_url: 'https://town.gov', quote };
  const answers = [answer, { ...answer, quote: `${quote} Extra text.` }];
  const save = () => archiveExtraction(meta, answers, scoreAnswers(meta, answers), 'fixture', null, dir);
  const file = save();
  assert.equal(file, save());
  const { record, rescored } = replayExtraction(file);
  assert.deepEqual(record.answers, answers);
  assert.equal(rescored.accepted.length, 1);
  assert.equal(rescored.rejected[0].reason, 'quote_not_verbatim');
});
