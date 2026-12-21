import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const post = async (fn, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/' + fn, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const list = await post('notificationAction', { action: 'list_mine', limit: 30 });
const rows = list.data?.notifications || list.data?.items || list.data?.rows || [];
writeFileSync('.audit-work/x7-notif-list.json', JSON.stringify(list.data, null, 1));
console.log('status', list.status, 'count', rows.length, 'keys', Object.keys(list.data || {}).slice(0, 6).join(','));
const inventory = rows.filter(n => /inventory|part request/i.test((n.title || '') + (n.body || '') + (n.message || '') + (n.event_key || '') + (n.type || '')));
console.log('inventory-related:', inventory.length);
for (const n of inventory.slice(0, 8)) {
  console.log('-', (n.created_at || n.created_date || '').slice(0, 19), '|', (n.event_key || n.type || '').slice(0, 44), '|', (n.title || n.message || '').slice(0, 90));
}
