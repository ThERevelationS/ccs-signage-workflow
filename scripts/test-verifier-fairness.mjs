import assert from 'node:assert/strict';
import { oldestPendingFirst, prioritizeVerifyFirstLocalities } from './permitting-authority-verifier.mjs';

const office = (name, status = 'needs_verification') => ({
  id: 'o',
  name,
  authority_verification_status: status,
  authority_roles: ['zoning'],
});
const locality = (id, ...offices) => ({ id, name: id, state: 'OH', offices });
const ids = (rows) => rows.map((l) => l.id);
const recent = '2026-12-20T12:00:00Z';
const older = '2026-12-19T12:00:00Z';
const afterRestart = '2026-12-21T12:00:00Z';
const a = locality('A', office('Desk A'));
const b = locality('B', office('Desk B', 'needs_recheck'));
const c = locality('C', office('Desk C'));
const d = locality('D', office('Desk D', 'staff_verified'), { ...office('Empty'), id: 'empty', authority_roles: [] });
const e = locality('E', office('Moved Desk E'));
const original = Object.freeze([a, b, c, d, e]);
const state = {
  'A:o': { office_name: 'Desk A', last_at: recent },
  'B:o': { office_name: 'Desk B', last_at: older },
  'D:o': { office_name: 'Desk D', last_at: older },
  'E:o': { office_name: 'Former Desk E', last_at: recent },
};

const sorted = oldestPendingFirst(original, state);
assert.deepEqual(ids(sorted), ['C', 'E', 'B', 'A', 'D']);
assert.deepEqual(ids(prioritizeVerifyFirstLocalities(sorted, new Set(['a|OH']))), ['A', 'C', 'E', 'B', 'D']);
assert.deepEqual(ids(original), ['A', 'B', 'C', 'D', 'E']);

const resumed = oldestPendingFirst(original, {
  ...state,
  'C:o': { office_name: 'Desk C', last_at: afterRestart },
  'E:o': { office_name: 'Moved Desk E', last_at: afterRestart },
});
assert.deepEqual(ids(resumed), ['B', 'A', 'C', 'E', 'D']);

const multi = locality('M', office('Recently Scanned'), { ...office('Old Recheck', 'needs_recheck'), id: 'old' });
const multiState = {
  ...state,
  'M:o': { office_name: 'Recently Scanned', last_at: afterRestart },
  'M:old': { office_name: 'Old Recheck', last_at: '2026-12-18T12:00:00Z' },
};
assert.deepEqual(ids(oldestPendingFirst([a, b, multi], multiState)), ['M', 'B', 'A']);
const unnamed = locality('N', null, office(undefined));
assert.deepEqual(ids(oldestPendingFirst([a, unnamed], state)), ['N', 'A']);

console.log('PASS verifier-fairness');
