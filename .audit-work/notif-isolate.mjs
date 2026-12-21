import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const QA_EMAIL = 'zzx7qa3@cincisigns.com';
const QA_PASS = 'Zzqa!' + randomBytes(9).toString('hex');
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const step = (n, d) => console.log('STEP', n, JSON.stringify(d).slice(0, 260));

// provision
await post('manageAuthorizedUsers', { session_token: token, action: 'create', data: { email: QA_EMAIL, full_name: 'ZZ Notif Isolate', role: 'user' } });
await post('setPassword', { session_token: token, user_email: QA_EMAIL, new_password: QA_PASS });
const list0 = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
const qa0 = (list0.data?.users || []).find(r => (r.email || '').includes('zzx7qa3'));
await post('manageAuthorizedUsers', { session_token: token, action: 'update', id: qa0?.id, email: QA_EMAIL, next_fields: { username: 'zzx7qa3' } });
const login = await post('verifyLogin', { username: 'zzx7qa3', password: QA_PASS });
const qaToken = login.data?.token;
step('provision', { gotToken: !!qaToken });

// 1. direct record as permitbot → QA recipient
const rec = await post('notificationAction', { session_token: token, action: 'record', recipient_email: QA_EMAIL, category: 'system', severity: 'info', title: 'ZZ isolation probe', body: 'direct record test', dedupe_key: 'zz-isolate-01', source_event: 'zz_probe' });
step('direct-record', { status: rec.status, success: rec.data?.success, notifId: rec.data?.notification?.id?.slice(-6), error: rec.data?.error?.slice?.(0, 120) });

// 2. QA reads inbox immediately
const inbox1 = await post('notificationAction', { session_token: qaToken, action: 'list_mine', limit: 10 });
step('qa-inbox-immediate', { count: inbox1.data?.notifications?.length, total: inbox1.data?.total, titles: (inbox1.data?.notifications || []).slice(0, 3).map(n => (n.title || '').slice(0, 40)) });

// 3. QA reads with bypass (defeats the memo cache if any)
const inbox2 = await post('notificationAction', { session_token: qaToken, action: 'list_mine', limit: 10, bypass: true });
step('qa-inbox-bypass', { count: inbox2.data?.notifications?.length, total: inbox2.data?.total });

// 4. unread_count
const uc = await post('notificationAction', { session_token: qaToken, action: 'unread_count' });
step('qa-unread', { count: uc.data?.unread_count, error: uc.data?.error?.slice?.(0, 80) });

writeFileSync('.audit-work/notif-isolate.json', JSON.stringify({ rec: rec.data, inbox1: inbox1.data, inbox2: inbox2.data }, null, 1));
console.log('QAUSER-RETAINED-FOR-NOW', qa0?.id);
