import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'AllInOneEstimate', op: 'get', id: '6b1915b53b1155b450cda9d0' }) });
const d = await res.json();
const lines = d?.item?.line_items || [];
const ids = lines.map(l => l.line_id);
console.log('line_ids:', ids.length, '| unique:', new Set(ids).size, '| missing:', ids.filter(x => !x).length);
const counts = {};
ids.forEach(x => counts[x] = (counts[x] || 0) + 1);
const dupes = Object.entries(counts).filter(([k, v]) => v > 1);
console.log('duplicate line_ids:', dupes.length ? dupes.map(([k, v]) => `${k}x${v}`) : 'none');
// module histogram
const mods = {};
lines.forEach(l => mods[l.module_key] = (mods[l.module_key] || 0) + 1);
console.log('modules:', JSON.stringify(mods));
// linked builder products — how many lines lack builder_product_id
console.log('no builder_product_id:', lines.filter(l => !l.builder_product_id).length);
