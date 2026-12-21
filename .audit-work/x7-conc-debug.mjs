import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/inventoryPartRequestAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
// single sequential submit — same payload shape as the parallel probe
const rid = crypto.randomUUID();
const one = await act({ action: 'submit', request_id: rid, proposed: { name: 'ZZ X7 Seq Probe', unit_type: 'each', cost_per_unit: 3.21, target_source_key: 'sign_hardware' } });
console.log('sequential submit:', one.status, JSON.stringify(one.body).slice(0, 260));
