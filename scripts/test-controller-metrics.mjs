import assert from 'node:assert/strict';
import { computeLocalityMetrics } from './lib/controller-metrics-worker.mjs';
import { DEFAULT_CONTROL } from './lib/server-control.mjs';

const result = computeLocalityMetrics([
  { state: 'OH', name: 'Cincinnati', offices: [{ authority_verification_status: 'staff_verified' }, {}] },
  { state: 'KY', name: 'Covington', offices: [{ authority_verification_status: 'unverified' }] },
  { state: 'OH', name: 'Duplicate', duplicate_of: 'loc-1', offices: [{}] },
  { state: 'OH', name: 'paper — no permitting authority', offices: [] },
]);
assert.deepEqual(result, {
  counts: {
    'US-OH': { jurisdictions: 1, offices: 2, verified: 1 },
    'US-KY': { jurisdictions: 1, offices: 1, verified: 0 },
  },
  auditTotal: 2,
});
assert.equal(DEFAULT_CONTROL.limits.reserve_gb, 5);
assert.equal(DEFAULT_CONTROL.limits.fleet_budget_gb, 12);
console.log('PASS controller-metrics');
