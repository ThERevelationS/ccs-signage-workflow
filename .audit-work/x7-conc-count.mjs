import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/inventoryPartRequestAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const mine = await act({ action: 'list_mine' });
const rows = mine.body?.requests || [];
const conc = rows.filter(r => (r.proposed?.name || '').includes('Concurrency Probe'));
console.log('CONCURRENCY ROW COUNT:', conc.length);
for (const r of conc) console.log(' -', r.id, r.status, 'key:', (r.creation_request_key || '').slice(-46), r.created_date);
