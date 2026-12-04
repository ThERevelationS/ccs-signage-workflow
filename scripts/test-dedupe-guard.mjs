#!/usr/bin/env node
// Unit test for the profile create guard — the anti-duplication fix for the
// 46×/42× mass-create clusters. Simulates mirror-lag scenarios with a fake
// call() and proves: exact/variant adoption, canonical resolution through
// tombstones, and correct non-matches (county/type mismatches must NOT adopt).
import { makeProfileCreateGuard } from './lib/profile-create-guard.mjs';

let failures = 0;
function check(label, cond, extra = '') {
  if (cond) console.log(`  ok — ${label}`);
  else { failures++; console.log(`  FAIL — ${label} ${extra}`); }
}

function fakeCall(rows) {
  return async (fn, body) => {
    if (fn !== 'staffDataRead') throw new Error(`unexpected fn ${fn}`);
    if (body.id) return { item: rows.find((r) => r.id === body.id) || null };
    const q = body.query || {};
    const items = rows.filter((r) =>
      (!q.name || r.name === q.name) && (!q.state || String(r.state).toUpperCase() === String(q.state).toUpperCase()));
    return { items };
  };
}
const P = (over) => ({ id: 'x'.repeat(24), state: 'OH', type: 'city', verification_status: 'needs_verification', created_date: '2026-01-01', ...over });

async function main() {
  // 1. exact-name live match → adopt
  {
    const rows = [P({ id: 'a'.repeat(24), name: 'Martinsville', parent_county: { name: 'Clinton County' } })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Martinsville', state: 'OH', type: 'city', county: 'Clinton County' });
    check('exact-name live match adopts', r?.profile?.id === 'a'.repeat(24) && r.via === 'live');
  }
  // 2. variant-name: query "Jackson" finds the "Jackson Township" row
  {
    const rows = [P({ id: 'b'.repeat(24), name: 'Jackson Township', type: 'township', parent_county: { name: 'Highland County' } })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Jackson', state: 'OH', type: 'township', county: 'Highland County' });
    check('variant-name match adopts (Jackson → Jackson Township)', r?.profile?.id === 'b'.repeat(24));
  }
  // 3. tombstoned match resolves canonical through notes marker
  {
    const canonId = 'c'.repeat(24);
    const rows = [
      P({ id: 'd'.repeat(24), name: 'Mason', type: 'township', verification_status: 'duplicate', notes: `[dedupe 2026-12-04] duplicate_of=${canonId} — merged` }),
      // canonical carries an abbreviation variant the name-variant list never generates,
      // so only the tombstone matches the query — forcing the resolution path
      P({ id: canonId, name: 'Mason Twp', type: 'township' }),
    ];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Mason', state: 'OH', type: 'township' });
    check('tombstone resolves to canonical', r?.profile?.id === canonId && r.via === 'canonical');
  }
  // 4. tombstoned with no canonical marker → null (create proceeds)
  {
    const rows = [P({ id: 'e'.repeat(24), name: 'Nowhere', verification_status: 'duplicate', notes: 'no marker here' })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Nowhere', state: 'OH', type: 'city' });
    check('tombstone without canonical → null', r === null);
  }
  // 5. county mismatch must NOT adopt
  {
    const rows = [P({ id: 'f'.repeat(24), name: 'Jackson Township', type: 'township', parent_county: { name: 'Preble County' } })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Jackson Township', state: 'OH', type: 'township', county: 'Highland County' });
    check('county mismatch does not adopt', r === null);
  }
  // 6. type incompatibility must NOT adopt
  {
    const rows = [P({ id: 'g'.repeat(24), name: 'Mason', type: 'township', parent_county: { name: 'Lawrence County' } })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Mason', state: 'OH', type: 'county' });
    check('type mismatch does not adopt', r === null);
  }
  // 7. state mismatch must NOT adopt
  {
    const rows = [P({ id: 'h'.repeat(24), name: 'Covington', state: 'KY' })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Covington', state: 'OH', type: 'city' });
    check('state mismatch does not adopt', r === null);
  }
  // 8. empty table → null
  {
    const g = makeProfileCreateGuard({ call: fakeCall([]), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Anything', state: 'OH', type: 'city' });
    check('no rows → null (create proceeds)', r === null);
  }
  // 9. "City of Mason" formatting variant matches plain "Mason"
  {
    const rows = [P({ id: 'i'.repeat(24), name: 'City of Mason', type: 'city', parent_county: { name: 'Warren County' } })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Mason', state: 'OH', type: 'city', county: 'Warren County' });
    check('"City of X" variant matches base name', r?.profile?.id === 'i'.repeat(24));
  }
  // 10. profile without county matches countyed target (the mass-dupe shape)
  {
    const rows = [P({ id: 'j'.repeat(24), name: 'Martinsville', parent_county: null })];
    const g = makeProfileCreateGuard({ call: fakeCall(rows), readDelayMs: 0 });
    const r = await g.findExistingLive({ name: 'Martinsville', state: 'OH', type: 'city', county: 'Clinton County' });
    check('county-less profile matches (mass-dupe shape)', r?.profile?.id === 'j'.repeat(24));
  }
  return failures;
}

const failuresCount = await main();
console.log(failuresCount ? `\n${failuresCount} FAILURES` : '\nall guard tests pass');
process.exit(failuresCount ? 1 : 0);
