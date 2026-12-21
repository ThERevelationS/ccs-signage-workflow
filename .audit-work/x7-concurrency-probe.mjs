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
const proposed = { name: 'ZZ X7 Concurrency Probe Widget', unit_type: 'each', cost_per_unit: 3.21, target_source_key: 'sign_hardware' };
// fire 5 parallel submits with the SAME request_id — only one row may exist afterward
const results = await Promise.all(Array.from({ length: 5 }, () => act({ action: 'submit', request_id: rid, proposed })));
const statuses = results.map(r => r.status);
const ids = results.map(r => r.body?.request?.id).filter(Boolean);
const reused = results.map(r => r.body?.reused === true);
console.log('statuses:', JSON.stringify(statuses));
console.log('distinct ids returned:', new Set(ids).size, '| reused flags:', JSON.stringify(reused));
// authoritative check: query the entity directly for rows with this request_id
const scan = await fetch(`${BASE}/api/functions/staffDataRead`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'InventoryPartRequest', op: 'filter', query: { request_id: rid }, limit: 10 }) });
const sd = await scan.json();
const rows = sd?.items || [];
console.log('rows with this request_id:', rows.length, '| statuses:', rows.map(r => r.status));
const verdict = rows.length === 1 && new Set(ids).size === 1 && ids[0] === rows[0]?.id;
console.log('CONCURRENCY VERDICT:', verdict ? 'PASS — exactly one row, all callers converged' : 'FAIL/inconclusive');
// cleanup: withdraw the probe request
if (rows[0]?.id) {
  const wd = await act({ action: 'withdraw', request_row_id: rows[0].id });
  console.log('withdraw cleanup:', wd.status, wd.body?.request?.status || '');
}
writeFileSync('.audit-work/x7-concurrency.json', JSON.stringify({ at: new Date().toISOString(), statuses, ids, reused, rowCount: rows.length, verdict }, null, 1));
