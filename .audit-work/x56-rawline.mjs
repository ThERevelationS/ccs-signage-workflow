import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'AllInOneEstimate', op: 'get', id: '6b1915b53b1155b450cda9d0' }) });
const d = await res.json();
const lines = d?.item?.line_items || [];
console.log('first line keys:', Object.keys(lines[0] || {}).join(','));
console.log('first line sample:', JSON.stringify(lines[0]).slice(0, 500));
// duplicate ids? missing ids?
const ids = lines.map(l => l.id);
console.log('lines:', lines.length, '| unique ids:', new Set(ids).size, '| missing ids:', ids.filter(x => !x).length);
const dupes = ids.filter((x, i) => x && ids.indexOf(x) !== i);
console.log('duplicate ids:', dupes.length ? dupes.slice(0, 4) : 'none');
