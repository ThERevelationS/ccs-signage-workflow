import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const post = async (fn, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/' + fn, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
// direct record to the retained QA user (exists since before publish — not a cache test, just a function-health check)
const rec = await post('notificationAction', { action: 'record', recipient_email: 'zzx7qa3@cincisigns.com', category: 'system', severity: 'info', title: 'ZZ post-publish health probe', body: 'x', dedupe_key: 'zz-postpublish-01' });
console.log('record', rec.status, rec.data?.success, rec.data?.error?.slice?.(0, 80) || 'ok');
const mine = await post('notificationAction', { action: 'unread_count' });
console.log('unread_count', mine.status, JSON.stringify(mine.data).slice(0, 80));
