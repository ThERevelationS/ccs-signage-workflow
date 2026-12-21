import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const GW = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const read = async (entity, body) => {
  const res = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return res.json().catch(() => null);
};
for (const entity of ['Notification', 'NotificationDelivery', 'InAppNotification']) {
  const d = await read(entity, { op: 'filter', filter: {}, limit: 3, sort: '-created_date' });
  const items = d?.items || d?.rows || [];
  if (items.length) {
    console.log(entity, 'count-sample', items.length);
    for (const n of items.slice(0, 3)) console.log(' ', JSON.stringify(n).slice(0, 220));
    break;
  } else console.log(entity, 'empty-or-err', JSON.stringify(d)?.slice(0, 120));
}
