import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'AllInOneEstimate', op: 'get', id: '6b1915b53b1155b450cda9d0' }) });
const d = await res.json();
const lines = d?.item?.line_items || [];
const byModule = {};
for (const l of lines) {
  if (!byModule[l.module_key] && l.project_id) byModule[l.module_key] = { project_id: l.project_id, price_state: l.price_state, name: (l.project_name || '').slice(0, 40) };
}
writeFileSync('.audit-work/x56-project-map.json', JSON.stringify(byModule, null, 1));
for (const [k, v] of Object.entries(byModule)) console.log(k, v.project_id.slice(-8), v.price_state, v.name);
