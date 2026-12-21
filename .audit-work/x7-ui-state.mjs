import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
async function act(payload) {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const pend = await act({ action: 'list_pending' });
const list = pend.body?.requests || pend.body?.items || [];
console.log('pending count:', list.length);
for (const r of list.slice(0, 5)) console.log(' -', r.id?.slice(-8), r.part_name || r.name, r.status, r.requester_email);
const mine = await act({ action: 'list_mine' });
console.log('mine count:', (mine.body?.requests || mine.body?.items || []).length);
