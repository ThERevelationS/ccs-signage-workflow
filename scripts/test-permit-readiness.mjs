import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeReadiness, classifyDocument, estimateFee, parseFee } from './lib/permit-readiness.mjs';
import { sourceCache } from './lib/permit-source-cache.mjs';
import { archiveExtraction, fingerprint } from './lib/permit-evidence-history.mjs';
import { replayBatch, trackWork } from './lib/permit-productivity.mjs';

const site = 'https://town.gov';
const temp = () => mkdtempSync(join(tmpdir(), 'ccs-ready-'));
const row = { role: 'sign_permit', jurisdiction: 'Town', state: 'OH' };
test('single rate estimates require sufficient inputs and respect bounds', () => {
  for (const [text, expected] of [
    ['Sign permit fee: $35.50', 35.5],
    ['Sign permit fee $1.50 per square foot, minimum $35', 35],
    ['Sign permit fee $20/sq ft maximum $175', 175],
    ['Sign permit fee $5 per sign', 15],
    ['Sign permit fee 0.25% of project value', 25],
    ['Sign permit fee $3 per $1,000 of valuation', 30],
  ]) assert.equal(estimateFee(parseFee(text), { area: 20, valuation: 10000, signs: 3 }), expected, text);
  assert.equal(estimateFee(parseFee('Sign permit fee $5 per sign')), null);
  for (const text of ['Sign permit $25 plus $1 per sq ft', 'Sign permit $5 to $10',
    'Sign permit minimum fee $25', 'Sign permit $3 per $1,000 or fraction', 'Sign permit fee $30 for first 20 sq ft']) {
    assert.equal(estimateFee(parseFee(text), { area: 20, valuation: 5000 }), null, text);
  }
  assert.equal(parseFee('Return sign permit application with fee'), null);
});

test('role separation, source excerpts and conditional requirements', () => {
  const result = analyzeReadiness(row, [{ title: 'Sign Permit Application', at: 1, url: site,
    text: 'Submit a site plan. If illuminated, include electrical specifications.\nOwner consent is not required.\nBuilding permit fee $500\nSign permit fee $10' }]);
  assert.deepEqual(result.checklist.map(c => c.status), ['Required by source','Conditional','Confirm']);
  assert.equal(result.checklist[0].quote, 'Submit a site plan.');
  assert.equal(result.fees.length, 1);
  assert.equal(result.fees[0].rate, 10);
  const old = analyzeReadiness(row, [{ title: 'Sign Permit Fees', kind: 'Fee schedule', pdf: true,
    revision: 'Effective 1/1/19', url: site, text: 'Sign permit fee $35\n0 - 500 square feet $250.00 $200.00' }]);
  assert.deepEqual(old.fees.map(f => f.unit), ['manual', 'manual']);
  assert.equal(classifyDocument({ text: 'Building permit application', url: site }, row.role), null);
  assert.equal(classifyDocument({ text: 'Sign permit application', url: 'file:///private' }, row.role), null);
  assert.equal(classifyDocument({ text: 'Variance application', url: site }, 'zoning').role, 'variance');
  assert.equal(classifyDocument({ text: 'Apply online', url: site }, 'sign_permit', 'Sign permits').kind, 'Portal');
  assert.equal(classifyDocument({ text: 'Apply online', url: site }, 'sign_permit', 'Building permits and sign permits'), null);
});

test('county cache shares requests, revalidates, archives forms and never fetches outside portals', async () => {
  const root = temp();
  let at = 1, calls = 0;
  const cache = () => sourceCache(site, { root, now: () => at, pace: async () => {}, request: async (url, opts) => {
    calls++;
    assert.equal(url, site + '/apply');
    if (opts.headers['If-None-Match'] === 'version1') return new Response(null, { status: 304 });
    return new Response('<p>Updated 01/2026</p><p>Submit site plan.</p>', { headers: { etag: 'version1', 'content-type': 'text/html' } });
  } });
  const pages = [{ url: site, at, links: [{ text: 'Sign permit application', url: site + '/apply' },
    { text: 'Sign permit portal', url: 'https://vendor.example/' }] }];
  const first = await cache().collect(row, pages);
  assert.equal(first.documents[0].status, 'Saved');
  assert.match(first.documents[0].revision, /2026/);
  assert.equal(first.documents[1].status, 'Link only');
  assert.equal(analyzeReadiness(row,first.extra).checklist.length, 1);
  const second = await cache().collect(row, pages);
  assert.equal(first.documents[0].hash, second.documents[0].hash);
  assert.equal(calls, 1);
  at += 86400001;
  const third = cache();
  await third.collect(row, pages);
  assert.equal(calls, 2);
  assert.equal(third.stats.reused, 1);
});

test('replay isolates exact office/role and repeated scans do not inflate productivity', () => {
  const root = temp(), state = {};
  archiveExtraction({ locality_id: 'l', offices: [{ office_id: 'o', name: 'Office', roles_missing: ['sign_permit'] }],
    pages: [{ url: site, full_text: 'Sign permit fee $20' }] }, [], { accepted: [], rejected: [] }, 'fixture', null, root);
  const rows = ['l','other'].map(id => ({ coverage_id: fingerprint([id, 'o', 'Office', 'sign_permit', false]) }));
  assert.equal(replayBatch(state, rows, root).processed, 1);
  assert.equal(rows[0].replayed.fees[0].rate, 20);
  assert(!rows[1].replayed);
  const sample = { leads: { phone: '555' }, readiness: rows[0].replayed };
  trackWork(state, sample, null, 200);
  trackWork(state, sample, sample, 100);
  assert.equal(state.productivity.fees, 1);
  assert.equal(state.productivity.leads, 1);
  assert.equal(state.productivity.ms, 300);
});
