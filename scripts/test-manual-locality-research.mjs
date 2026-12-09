import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { censusIdentityProof, isPendingManualLocality, processManualRequest } from './permitting-manual-locality-research.mjs';

const catalog = JSON.parse(readFileSync(new URL('../src/components/permitting/officialGeographicInventory.json', import.meta.url)));
const row = {
  id: 'bratton-test', name: 'Bratton Township', state: 'OH', county_name: 'Adams County',
  jurisdiction_type: 'township', research_request_reason: 'manual_search',
  research_requested_at: '2026-12-09T10:00:00.000Z',
};

test('the official inventory must confirm county and type, not just the name', () => {
  const proof = censusIdentityProof(row, catalog);
  assert.equal(proof.geoid, '3900108350');
  assert.match(proof.url, /^https:\/\/tigerweb\.geo\.census\.gov\//);
  assert.equal(censusIdentityProof({ ...row, county_name: 'Brown County' }, catalog), null);
  assert.equal(censusIdentityProof({ ...row, jurisdiction_type: 'city' }, catalog), null);
  assert.ok(isPendingManualLocality(row));
  assert.ok(!isPendingManualLocality({ ...row, duplicate_of: 'another-id' }));
  assert.ok(!isPendingManualLocality({ ...row, research_requested_at: '' }));
});

test('a failed completion uses the durable outcome instead of rerunning the crawl', async () => {
  const actions = [];
  let saved;
  let crawls = 0;
  const deps = {
    proof: censusIdentityProof(row, catalog),
    call: async (action, req) => {
      assert.equal(req.requested_at, row.research_requested_at);
      actions.push(action);
      if (action === 'prepare') return { status: 'ready', locality: row, profile: { id: 'profile-test' } };
      assert.equal(req.outcome, 'handed_to_verifier');
      return { status: actions.length === 2 ? 'retry' : 'completed' };
    },
    crawl: async () => { crawls++; return 'handed_to_verifier'; },
    remember: receipt => { saved = receipt; },
  };
  await assert.rejects(processManualRequest(row, null, deps), /Complete returned retry/);
  assert.deepEqual(await processManualRequest(row, saved, deps), { status: 'completed' });
  assert.deepEqual(actions, ['prepare', 'complete', 'complete']);
  assert.equal(crawls, 1);
});

test('identity review and pause never run or acknowledge unrelated work', async () => {
  for (const status of ['identity_review', 'stale', 'ready']) {
    const calls = [];
    await processManualRequest(row, null, {
      call: async (action, req) => {
        calls.push(action);
        if (action === 'prepare') return { status };
        assert.equal(req.outcome, 'identity_review');
        return { status: 'completed' };
      },
      crawl: async () => { assert.equal(status, 'ready'); return null; },
      remember: () => assert.equal(status, 'identity_review'),
    });
    assert.deepEqual(calls, status === 'identity_review' ? ['prepare', 'complete'] : ['prepare']);
  }
});
