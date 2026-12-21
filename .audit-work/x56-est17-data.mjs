import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const read = async (entity, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return res.json().catch(() => null);
};
const d = await read('AllInOneEstimate', { op: 'get', id: '6b1915b53b1155b450cda9d0' });
const e = d?.item;
if (!e) { console.log('ESTIMATE NOT READABLE', JSON.stringify(d).slice(0, 200)); process.exit(0); }
console.log('estimate:', e.estimate_number, '| status', e.status, '| updated', e.updated_date);
console.log('line_items type:', Array.isArray(e.line_items) ? `array(${e.line_items.length})` : typeof e.line_items);
for (const l of (e.line_items || []).slice(0, 12)) {
  console.log(' line:', (l.id || '').slice(-6), '|', (l.module_key || '?').padEnd(16), '| name:', JSON.stringify((l.product_name || l.name || '')).slice(0, 40), '| qty:', l.quantity, '| total:', l.total_cost ?? l.line_total ?? '?');
}
// anomalies: non-finite numbers, weird types
const weird = [];
for (const l of e.line_items || []) {
  for (const k of ['quantity', 'total_cost', 'unit_price', 'line_total']) {
    if (l[k] != null && typeof l[k] !== 'number') weird.push(`${(l.id||'').slice(-6)}.${k}=${typeof l[k]}:${JSON.stringify(l[k]).slice(0,40)}`);
    if (typeof l[k] === 'number' && !Number.isFinite(l[k])) weird.push(`${(l.id||'').slice(-6)}.${k}=NONFINITE`);
  }
}
console.log('weird fields:', weird.length ? weird.slice(0, 8) : 'none');
