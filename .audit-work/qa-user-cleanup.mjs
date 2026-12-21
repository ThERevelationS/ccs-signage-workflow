import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const post = async (fn, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/' + fn, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const list = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
const qas = (list.data?.users || []).filter(r => /zzx7qa/.test(r.email || ''));
console.log('qa users found:', qas.map(r => r.email).join(', ') || 'none');
for (const qa of qas) {
  const del = await post('manageAuthorizedUsers', { session_token: token, action: 'delete', id: qa.id, email: qa.email, expected_updated_date: qa.updated_date });
  console.log('delete', qa.email, del.status, del.data?.deleted === true ? 'DELETED' : (del.data?.error || JSON.stringify(del.data)).slice(0, 100));
}
const after = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
console.log('remaining users:', (after.data?.users || []).map(r => r.email).join(', '));
