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
const rows = (mine.body?.requests || []).filter(r => (r.proposed?.name || '').includes('Concurrency Probe') && r.status === 'pending');
console.log('pending concurrency rows to withdraw:', rows.length);
for (const r of rows) {
  const wd = await act({ action: 'withdraw', id: r.id, decision_note: 'ZZ X7 concurrency probe — duplicate cleanup' });
  console.log('withdraw', r.id.slice(-8), '→', wd.status, wd.body?.request?.status || JSON.stringify(wd.body).slice(0, 80));
}
const after = await act({ action: 'list_pending' });
console.log('admin pending queue now:', (after.body?.requests || []).length);
