import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
// check deletion impact first (the designed flow)
const impact = await post('manageAuthorizedUsers', { session_token: token, action: 'deletion_impact', data: { email: 'zzx7qa@cincisigns.com' } });
console.log('impact', impact.status, JSON.stringify(impact.data).slice(0, 300));
