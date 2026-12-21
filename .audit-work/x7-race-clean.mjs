import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/inventoryPartRequestAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const stamp = Date.now().toString(36).toUpperCase();
const NAME = `ZZ X7 RaceClean ${stamp}`;
const rid = crypto.randomUUID();
const proposed = { name: NAME, unit_type: 'each', cost_per_unit: 4.56, target_source_key: 'sign_hardware' };
const results = await Promise.all(Array.from({ length: 5 }, () => act({ action: 'submit', request_id: rid, proposed })));
console.log('statuses:', JSON.stringify(results.map(r => r.status)));
console.log('errors:', JSON.stringify(results.map(r => r.body?.error || null)));
const ids = results.map(r => r.body?.request?.id).filter(Boolean);
console.log('distinct ids returned:', new Set(ids).size, ids.map(i => i?.slice(-6)));
await new Promise(r => setTimeout(r, 4000));
const mine = await act({ action: 'list_mine' });
const rows = (mine.body?.requests || []).filter(r => (r.proposed?.name || '') === NAME);
const pending = rows.filter(r => r.status === 'pending');
const voided = rows.filter(r => r.status === 'withdrawn');
console.log('this-run rows:', rows.length, '| pending:', pending.length, '| voided:', voided.length);
console.log('voided notes:', voided.map(r => (r.decision_note || '').slice(0, 45)));
const pass = pending.length === 1 && rows.length >= 1;
console.log('VERDICT:', pass ? 'PASS — exactly one pending survivor' : `NEEDS REVIEW — pending=${pending.length}`);
for (const r of pending) {
  const wd = await act({ action: 'withdraw', id: r.id, decision_note: 'ZZ X7 raceclean cleanup' });
  console.log('cleanup', r.id.slice(-8), wd.status);
}
writeFileSync(`.audit-work/x7-raceclean-${stamp}.json`, JSON.stringify({ at: new Date().toISOString(), statuses: results.map(r => r.status), ids, rowsCount: rows.length, pending: pending.length, voided: voided.length, pass }, null, 1));
