import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const QA_EMAIL = 'zzx7qa@cincisigns.com';
const QA_USER = 'zzx7qa';
const QA_PASS = 'Zzqa!' + randomBytes(9).toString('hex');
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const out = { steps: [] };
const step = (n, d) => { out.steps.push({ name: n, ...d }); console.log('STEP', n, JSON.stringify(d).slice(0, 280)); };

// 1. create QA non-admin user (idempotent — 'existing' is fine)
const create = await post('manageAuthorizedUsers', { session_token: token, action: 'create', data: { email: QA_EMAIL, full_name: 'ZZ X7 QA CrossAccount', role: 'user' } });
step('create-user', { status: create.status, result: create.data?.status, role: create.data?.record?.role, error: create.data?.error?.slice?.(0, 100) });

// 2. assign username
const upd = await post('manageAuthorizedUsers', { session_token: token, action: 'update', data: { email: QA_EMAIL, username: QA_USER } });
step('set-username', { status: upd.status, ok: upd.data?.success !== false, error: upd.data?.error?.slice?.(0, 100), resp: JSON.stringify(upd.data).slice(0, 140) });

// 3. admin sets password
const pw = await post('setPassword', { session_token: token, user_email: QA_EMAIL, new_password: QA_PASS });
step('set-password', { status: pw.status, success: pw.data?.success, error: pw.data?.error?.slice?.(0, 100) });

// 4. real login as the QA user
const login = await post('verifyLogin', { username: QA_USER, password: QA_PASS });
const qaToken = login.data?.token || login.data?.session_token;
step('login', { status: login.status, success: login.data?.success, gotToken: !!qaToken, role: login.data?.user?.role, keys: Object.keys(login.data || {}).slice(0, 8) });
if (!qaToken) { writeFileSync('.audit-work/x7-cross-account.json', JSON.stringify(out, null, 1)); throw new Error('login failed — stopping'); }

// 5. cross-account negative matrix against permitbot-owned request (approved one: 6b295b0bbedb3908fe5230fd; use withdrawn one too)
const OWNER_REQ = '6b295b0bbedb3908fe5230fd';
const xcall = (body) => post('inventoryPartRequestAction', { session_token: qaToken, ...body });
const nonOwnerWithdraw = await xcall({ action: 'withdraw', id: OWNER_REQ });
step('neg-nonowner-withdraw', { status: nonOwnerWithdraw.status, error: nonOwnerWithdraw.data?.error?.slice(0, 70) });
const listPending = await xcall({ action: 'list_pending' });
step('neg-nonadmin-listpending', { status: listPending.status, error: listPending.data?.error?.slice(0, 70) });
const reject = await xcall({ action: 'reject', id: OWNER_REQ, decision_note: 'x' });
step('neg-nonadmin-reject', { status: reject.status, error: reject.data?.error?.slice(0, 70) });
const approve = await xcall({ action: 'approve', id: OWNER_REQ });
step('neg-nonadmin-approve', { status: approve.status, error: approve.data?.error?.slice(0, 70) });
const review = await xcall({ action: 'review', id: OWNER_REQ });
step('neg-nonadmin-review', { status: review.status, error: review.data?.error?.slice(0, 70) });

// 6. list_mine — must NOT leak permitbot's requests
const mine = await xcall({ action: 'list_mine' });
step('requester-scope', { count: mine.data?.requests?.length, leaks: (mine.data?.requests || []).filter(r => r.requested_by_email !== QA_EMAIL).length });

// 7. positive control: QA user submits own standalone request then withdraws it
const sub = await xcall({ action: 'submit', request_id: 'zz-x7-crossaccount-qa-01', proposed: { name: 'ZZ X7 crossaccount QA item', target_source_key: 'sign_hardware', unit_type: 'each', cost_per_unit: 1.5, product_type: 'bracket' } });
step('own-submit', { status: sub.status, ok: sub.data?.ok, reqId: sub.data?.request?.id?.slice(-6), error: sub.data?.error?.slice?.(0, 90) });
if (sub.data?.request?.id) {
  const wd = await xcall({ action: 'withdraw', id: sub.data.request.id, decision_note: 'ZZ cross-account positive control complete' });
  step('own-withdraw', { status: wd.status, reqStatus: wd.data?.request?.status, error: wd.data?.error?.slice?.(0, 70) });
}

writeFileSync('.audit-work/x7-cross-account.json', JSON.stringify(out, null, 1));
console.log('DONE — cleanup still needed');
