import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const QA_EMAIL = 'zzx7qa2@cincisigns.com';
const QA_PASS = 'Zzqa!' + randomBytes(9).toString('hex');
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const out = [];
const step = (n, d) => { out.push({ name: n, ...d }); console.log('STEP', n, JSON.stringify(d).slice(0, 260)); };

// provision
await post('manageAuthorizedUsers', { session_token: token, action: 'create', data: { email: QA_EMAIL, full_name: 'ZZ X7 QA Notify', role: 'user' } });
await post('setPassword', { session_token: token, user_email: QA_EMAIL, new_password: QA_PASS });
const login = await post('verifyLogin', { username: QA_EMAIL, password: QA_PASS });
let qaToken = login.data?.token;
if (!qaToken) {
  // username may be required — set one then retry
  const list = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
  const qa = (list.data?.users || []).find(r => (r.email || '').includes('zzx7qa2'));
  await post('manageAuthorizedUsers', { session_token: token, action: 'update', id: qa?.id, email: QA_EMAIL, next_fields: { username: 'zzx7qa2' } });
  const login2 = await post('verifyLogin', { username: 'zzx7qa2', password: QA_PASS });
  qaToken = login2.data?.token;
  step('login-retry', { gotToken: !!qaToken });
} else step('login-direct', { gotToken: true });
if (!qaToken) throw new Error('no qa token');

// QA user submits a request
const sub = await post('inventoryPartRequestAction', { session_token: qaToken, action: 'submit', request_id: 'zz-x7-requester-notify-01', proposed: { name: 'ZZ X7 requester-notify QA item', target_source_key: 'sign_hardware', unit_type: 'each', cost_per_unit: 2.5, product_type: 'bracket' } });
step('qa-submit', { ok: sub.data?.ok, reqId: sub.data?.request?.id?.slice(-6) });
const rid = sub.data?.request?.id;
if (!rid) throw new Error('submit failed');

// admin rejects it with a reason
const rej = await post('inventoryPartRequestAction', { session_token: token, action: 'reject', id: rid, decision_note: 'ZZ cross-account requester-notification validation — not a real part' });
step('admin-reject', { status: rej.status, reqStatus: rej.data?.request?.status, reviewer: rej.data?.request?.reviewer_email });

// QA user reads their own inbox — the decision notice must be there
await new Promise(r => setTimeout(r, 1500));
const inbox = await post('notificationAction', { session_token: qaToken, action: 'list_mine', limit: 10 });
const rows = inbox.data?.notifications || [];
const decision = rows.filter(n => /reject|decision|inventory/i.test((n.title || '') + (n.body || '') + (n.message || '')));
step('requester-inbox', { count: rows.length, decisionNotices: decision.length, titles: rows.slice(0, 4).map(n => (n.title || '').slice(0, 50)) });
writeFileSync('.audit-work/x7-requester-notify.json', JSON.stringify({ steps: out, inboxSample: rows.slice(0, 4) }, null, 1));

// cleanup: delete QA user
const list2 = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
const qa2 = (list2.data?.users || []).find(r => (r.email || '').includes('zzx7qa2'));
if (qa2) {
  const del = await post('manageAuthorizedUsers', { session_token: token, action: 'delete', id: qa2.id, email: qa2.email, expected_updated_date: qa2.updated_date });
  step('cleanup-delete', { deleted: del.data?.deleted === true });
}
console.log('DONE');
