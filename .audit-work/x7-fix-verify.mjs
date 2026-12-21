import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const QA_EMAIL = 'zzx7qa4@cincisigns.com';
const QA_PASS = 'Zzqa!' + randomBytes(9).toString('hex');
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const step = (n, d) => console.log("STEP", n, JSON.stringify(d).slice(0, 240));

// provision fresh user — the reject must happen within minutes of creation (the original failure window)
await post('manageAuthorizedUsers', { session_token: token, action: 'create', data: { email: QA_EMAIL, full_name: 'ZZ Fix Verify', role: 'user' } });
await post('setPassword', { session_token: token, user_email: QA_EMAIL, new_password: QA_PASS });
const list0 = await post('manageAuthorizedUsers', { session_token: token, action: 'list' });
const qa0 = (list0.data?.users || []).find(r => (r.email || '').includes('zzx7qa4'));
await post('manageAuthorizedUsers', { session_token: token, action: 'update', id: qa0?.id, email: QA_EMAIL, next_fields: { username: 'zzx7qa4' } });
const login = await post('verifyLogin', { username: 'zzx7qa4', password: QA_PASS });
const qaToken = login.data?.token;
step('provision-fresh-user', { gotToken: !!qaToken });

// warm the notification directory cache NOW (before the user could possibly be in it is impossible —
// user already exists — but production isolates have long-warm caches from fleet activity, which is the real-world condition)
// QA submits immediately
const sub = await post('inventoryPartRequestAction', { session_token: qaToken, action: 'submit', request_id: 'zz-x7-fixverify-01', proposed: { name: 'ZZ fixverify item', target_source_key: 'sign_hardware', unit_type: 'each', cost_per_unit: 4.5, product_type: 'bracket' } });
step('submit', { ok: sub.data?.ok, reqId: sub.data?.request?.id?.slice(-6) });
const rid = sub.data?.request?.id;

// admin rejects — inside the original failure window (~1 min after user creation)
const rej = await post('inventoryPartRequestAction', { session_token: token, action: 'reject', id: rid, decision_note: 'ZZ fix verification reject' });
step('reject', { status: rej.status, reqStatus: rej.data?.request?.status });

// QA inbox must contain the rejection notice — the exact thing that was missing pre-fix
const inbox = await post('notificationAction', { session_token: qaToken, action: 'list_mine', limit: 10, bypass: true });
const titles = (inbox.data?.notifications || []).map(n => n.title);
step('FIX-VERIFICATION', { inboxCount: titles.length, hasRejectionNotice: titles.includes('Inventory request rejected'), titles: titles.slice(0, 4) });

// cleanup: delete the QA user
const del = await post('manageAuthorizedUsers', { session_token: token, action: 'delete', id: qa0?.id, email: qa0?.email, expected_updated_date: qa0?.updated_date });
step('cleanup', { deleted: del.data?.deleted === true });
