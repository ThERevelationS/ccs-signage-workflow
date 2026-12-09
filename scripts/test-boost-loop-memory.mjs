// test-boost-loop-memory — the loop cap: verification-class boosts get a few
// rounds per research generation, hygiene classes one; a generation bump
// reopens capped loops. Runs in a scratch cwd because boost paths are
// cwd-relative — no fleet state touched.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.error('FAIL:', label); } };

const scratch = mkdtempSync(join(tmpdir(), 'boostloop-'));
mkdirSync(join(scratch, '.audit-work'), { recursive: true });
const boostUrl = pathToFileURL(resolve('scripts/lib/research-boost.mjs')).href;
const claimsUrl = pathToFileURL(resolve('scripts/lib/research-claims.mjs')).href;
const harness = `
const { addBoostOnce, addBoostsOnce, boostRepetitionCount, markBoostDone, BOOST_LOOP_CAP } = await import(${JSON.stringify(boostUrl)});
const { RESEARCH_GEN } = await import(${JSON.stringify(claimsUrl)});
const out = {};
const mk = (type) => ({ locality_id: 'L1', type, finding: { type, roles: ['zoning'], offices: ['A'] } });
// verification class: first three boosts land, the fourth is capped
const r = [];
for (let i = 0; i < 4; i++) {
  const res = addBoostOnce(mk('needs_recheck'));
  r.push({ bid: res.bid, capped: !!res.loop_capped });
  // simulate the boost being worked so the next one is not a duplicate-pending
  if (res.bid) {
    const fs = await import('node:fs');
    fs.writeFileSync('.audit-work/research-boost-done.jsonl', JSON.stringify({ bid: res.bid, at: new Date().toISOString() }) + '\\n', { flag: 'a' });
  }
}
out.verificationRounds = r.filter((x) => x.bid).length;
out.verificationCapped = r.filter((x) => x.capped).length;
out.repCount = boostRepetitionCount('L1', 'needs_recheck');
out.cap = BOOST_LOOP_CAP.verification;
// hygiene class: one round only
const h1 = addBoostOnce(mk('duplicate_office'));
if (h1.bid) { const fs = await import('node:fs'); fs.writeFileSync('.audit-work/research-boost-done.jsonl', JSON.stringify({ bid: h1.bid, at: new Date().toISOString() }) + '\\n', { flag: 'a' }); }
const h2 = addBoostOnce(mk('duplicate_office'));
out.hygieneFirstLanded = !!h1.bid;
out.hygieneSecondCapped = !!h2.loop_capped;
// a different locality is unaffected
const other = addBoostOnce({ locality_id: 'L2', type: 'duplicate_office', finding: { type: 'duplicate_office', roles: [], offices: [] } });
out.otherLocalityLanded = !!other.bid;
// generation awareness: rows stamped with an older gen do not count toward the cap
out.genStamp = RESEARCH_GEN >= 2;
const batchRow = (name) => ({ locality_id: 'batch', finding: { type: 'needs_recheck', offices: [name] } });
const older = addBoostOnce({ ...batchRow('Older completed generation'), gen: RESEARCH_GEN - 1 });
markBoostDone(older.bid);
const batch = addBoostsOnce(['A', 'A', 'B', 'C', 'D', 'C'].map(batchRow));
out.batchChecks = {
  distinct: new Set(batch.slice(0, 4).map(r => r.bid)).size,
  deduped: batch[1].already && batch[1].bid === batch[0].bid,
  capped: batch[4].loop_capped && batch[4].repetitions === 3,
  existingWins: batch[5].already && batch[5].bid === batch[3].bid,
  durableCount: boostRepetitionCount('batch', 'needs_recheck'),
};
console.log(JSON.stringify(out));
`;
writeFileSync(join(scratch, 'harness.mjs'), harness);
const res = JSON.parse(execFileSync(process.execPath, ['harness.mjs'], { cwd: scratch, encoding: 'utf8' }).trim().split('\n').pop());

ok(res.verificationRounds === 3, `verification class lands exactly 3 rounds (got ${res.verificationRounds})`);
ok(res.verificationCapped === 1, 'fourth verification boost is loop-capped');
ok(res.repCount === 3, `repetition count tracks landed boosts (got ${res.repCount})`);
ok(res.hygieneFirstLanded, 'hygiene class first boost lands');
ok(res.hygieneSecondCapped, 'hygiene class second boost is capped (1 per generation)');
ok(res.otherLocalityLanded, 'cap is per-locality — other localities unaffected');
assert.deepStrictEqual(res.batchChecks, { distinct: 3, deduped: true, capped: true, existingWins: true, durableCount: 3 });

console.log(`\n${fail ? 'FAIL' : 'PASS'} boost-loop-memory — ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
