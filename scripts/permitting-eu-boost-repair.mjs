// One-shot repair: re-emit exists_unproven research boosts that were suppressed
// by the locality loop cap before the exemption. Only v5-era verdicts qualify —
// pre-v5 verdicts reopen for re-adjudication automatically and get fresh boosts.
// Offices already resolved (verified, tombstoned, archived) are skipped.
import { readFileSync, writeFileSync } from 'node:fs';
import { getMirror } from './lib/entity-mirror.mjs';
import { addBoostsOnce } from './lib/research-boost.mjs';

const APPLY = process.argv.includes('--apply');
const STATE = '.audit-work/adjudication-state.json';
const state = JSON.parse(readFileSync(STATE, 'utf8'));
const rows = getMirror('localities').rows;
const locById = new Map(rows.map((l) => [l.id, l]));

const candidates = Object.entries(state.offices || {}).filter(([, o]) =>
  o.verdict === 'exists_unproven' && o.confirmed && !o.boost_id && o.pv === 'needs-review-adjudication-v5'
  && (o.action === 'boosted' || o.action === 'boost_already_pending' || !o.action));

const plan = [];
let skipResolved = 0, skipNoLoc = 0;
for (const [key, o] of candidates) {
  const [localityId, officeId] = key.split(':');
  const loc = locById.get(localityId);
  if (!loc || loc.duplicate_of) { skipNoLoc++; continue; }
  const office = (loc.offices || []).find((x) => (x.id || x.name) === officeId);
  if (!office) { skipResolved++; continue; } // archived/removed — already resolved
  const roles = (o.roles_resolved || []).filter((r) => (office.authority_roles || []).includes(r) && !office.not_applicable_roles?.[r]);
  if (!roles.length) { skipResolved++; continue; } // roles already tombstoned away
  if (office.authority_verification_status === 'staff_verified') { skipResolved++; continue; }
  plan.push({
    key, stateRec: o,
    boost: {
      type: 'exists_unproven', locality_id: localityId, jurisdiction: loc.name, state: loc.state,
      finding: { type: 'exists_unproven', offices: [officeId], roles, missing_proof: o.proof_expectation, reason: `Find exactly: ${o.proof_expectation}` },
    },
  });
}
console.log(`candidates ${candidates.length} · to-boost ${plan.length} · skip resolved ${skipResolved} · skip no-loc ${skipNoLoc}`);
if (!APPLY) { console.log('DRY RUN — pass --apply'); process.exit(0); }

const results = addBoostsOnce(plan.map((p) => p.boost));
let emitted = 0, already = 0, failed = 0;
// Re-read the state fresh to minimize the clobber window against the auditor's own writes.
const fresh = JSON.parse(readFileSync(STATE, 'utf8'));
for (let i = 0; i < plan.length; i++) {
  const r = results[i];
  const bid = r?.bid || null;
  if (!bid) { failed++; continue; }
  if (r.already) already++; else emitted++;
  if (fresh.offices?.[plan[i].key]) {
    fresh.offices[plan[i].key].boost_id = bid;
    if (fresh.offices[plan[i].key].action === 'boosted' || !fresh.offices[plan[i].key].action) {
      fresh.offices[plan[i].key].action = r.already ? 'boost_already_pending' : 'boosted';
    }
  }
}
writeFileSync(STATE, JSON.stringify(fresh, null, 1));
console.log(`emitted ${emitted} · already-pending ${already} · failed ${failed}`);
