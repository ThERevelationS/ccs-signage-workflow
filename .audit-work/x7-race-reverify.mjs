import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/inventoryPartRequestAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const rid = crypto.randomUUID();
const proposed = { name: 'ZZ X7 Race Reverify Widget', unit_type: 'each', cost_per_unit: 4.56, target_source_key: 'sign_hardware' };
const results = await Promise.all(Array.from({ length: 5 }, () => act({ action: 'submit', request_id: rid, proposed })));
const statuses = results.map(r => r.status);
const ids = results.map(r => r.body?.request?.id).filter(Boolean);
console.log('statuses:', JSON.stringify(statuses));
console.log('distinct ids returned:', new Set(ids).size);
const mine = await act({ action: 'list_mine' });
const rows = (mine.body?.requests || []).filter(r => (r.proposed?.name || '').includes('Race Reverify'));
const pending = rows.filter(r => r.status === 'pending');
console.log('rows total:', rows.length, '| pending:', pending.length, '| withdrawn(voided):', rows.filter(r => r.status === 'withdrawn').length);
const pass = pending.length === 1 && new Set(ids).size === 1 && ids[0] === pending[0]?.id;
console.log('RACE FIX VERDICT:', pass ? 'PASS — exactly one pending survivor, all callers converged on it' : 'NEEDS REVIEW');
// cleanup all probe rows
for (const r of rows) {
  if (r.status === 'pending') {
    const wd = await act({ action: 'withdraw', id: r.id, decision_note: 'ZZ X7 race reverify cleanup' });
    console.log('cleanup withdraw', r.id.slice(-8), wd.status);
  }
}
writeFileSync('.audit-work/x7-race-reverify.json', JSON.stringify({ at: new Date().toISOString(), statuses, ids, rowCount: rows.length, pendingCount: pending.length, pass }, null, 1));
