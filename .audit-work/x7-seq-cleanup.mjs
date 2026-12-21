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
const seq = (mine.body?.requests || []).find(r => (r.proposed?.name || '').includes('Seq Probe') && r.status === 'pending');
if (seq) {
  const wd = await act({ action: 'withdraw', id: seq.id, decision_note: 'ZZ X7 probe cleanup' });
  console.log('seq withdrawn:', wd.status, wd.body?.request?.status);
} else console.log('no pending seq row');
const after = await act({ action: 'list_pending' });
console.log('admin pending queue final:', (after.body?.requests || []).length);
