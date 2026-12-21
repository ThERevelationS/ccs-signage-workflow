import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/';
const QA_EMAIL = 'zzx7qa3@cincisigns.com';
const post = async (fn, body) => {
  const res = await fetch(BASE + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const step = (n, d) => console.log('STEP', n, JSON.stringify(d).slice(0, 260));
// login as qa3 — password unknown (random) — reset it first
import { randomBytes } from 'node:crypto';
const QA_PASS = 'Zzqa!' + randomBytes(9).toString('hex');
await post('setPassword', { session_token: token, user_email: QA_EMAIL, new_password: QA_PASS });
const login = await post('verifyLogin', { username: 'zzx7qa3', password: QA_PASS });
const qaToken = login.data?.token;
step('login', { gotToken: !!qaToken });

// QA submits
const sub = await post('inventoryPartRequestAction', { session_token: qaToken, action: 'submit', request_id: 'zz-x7-reject-retest-01', proposed: { name: 'ZZ reject retest item', target_source_key: 'sign_hardware', unit_type: 'each', cost_per_unit: 3.5, product_type: 'bracket' } });
step('submit', { ok: sub.data?.ok, reqId: sub.data?.request?.id?.slice(-6), error: sub.data?.error?.slice?.(0, 90) });
const rid = sub.data?.request?.id;

// admin rejects
const rej = await post('inventoryPartRequestAction', { session_token: token, action: 'reject', id: rid, decision_note: 'ZZ reject-notification retest' });
step('reject', { status: rej.status, reqStatus: rej.data?.request?.status });

// immediate + delayed inbox checks
for (const wait of [0, 4000, 8000]) {
  if (wait) await new Promise(r => setTimeout(r, wait));
  const inbox = await post('notificationAction', { session_token: qaToken, action: 'list_mine', limit: 10, bypass: true });
  const mine = (inbox.data?.notifications || []);
  step('inbox-after-' + wait, { count: mine.length, titles: mine.slice(0, 4).map(n => (n.title || '').slice(0, 44)) });
}
