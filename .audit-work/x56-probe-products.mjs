import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const read = async (entity, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return res.json().catch(() => null);
};
// all builder products on the QA estimates — module distribution
const QA_ESTIMATES = ['6b2957129e4ee9f82fbf773a'];
const d = await read('BuilderProduct', { op: 'filter', filter: {}, limit: 200 });
const rows = d?.items || [];
console.log('total BuilderProducts visible:', rows.length);
const byModule = {};
for (const r of rows) {
  const key = r.module_key || r.source_module_key || '?';
  byModule[key] = byModule[key] || [];
  if (byModule[key].length < 2) byModule[key].push({ id: r.id.slice(-6), name: (r.product_name || r.name || '').slice(0, 30), price_state: r.price_state, est: (r.estimate_id || '').slice(-6) });
}
for (const [k, v] of Object.entries(byModule)) console.log(k, v.length ? JSON.stringify(v[0]) : '');
