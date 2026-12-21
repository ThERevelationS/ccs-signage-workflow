import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const list = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
const rows = list.data?.users || list.data?.records || [];
const qa = rows.find(r => (r.email || '').includes('zzx7qa'));
console.log('found', qa ? qa.id?.slice(-6) + ' updated ' + qa.updated_date : 'NOT FOUND', '| total users', rows.length);
if (!qa) throw new Error('qa user not found');
const impact = await post('manageAuthorizedUsers', { session_token: token, action: 'deletion_impact', user_email: qa.email, authorized_email_id: qa.id, user_name: qa.full_name });
console.log('impact', impact.status, JSON.stringify(impact.data?.impact || impact.data).slice(0, 320));
const del = await post('manageAuthorizedUsers', { session_token: token, action: 'delete', id: qa.id, email: qa.email, expected_updated_date: qa.updated_date });
console.log('delete', del.status, JSON.stringify(del.data).slice(0, 200));
