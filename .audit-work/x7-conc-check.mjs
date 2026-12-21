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
const seq = rows.filter(r => (r.proposed?.name || '').includes('Seq Probe'));
console.log('concurrency rows in list_mine:', conc.length, conc.map(r => [r.id?.slice(-8), r.status, r.request_id?.slice(0, 8)]));
console.log('seq rows:', seq.length, seq.map(r => [r.id?.slice(-8), r.status, r.request_id?.slice(0, 8)]));
console.log('sample row keys:', rows[0] ? Object.keys(rows[0]).join(',') : 'none');
// withdraw the seq probe artifact
if (seq[0]?.id) {
  const wd = await act({ action: 'withdraw', request_row_id: seq[0].id });
  console.log('seq cleanup withdraw:', wd.status);
}
