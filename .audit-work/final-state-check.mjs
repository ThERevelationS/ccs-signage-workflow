import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'User', op: 'filter', query: { email: 'zzx7qa@cincisigns.com' }, limit: 5 }) });
const d = await res.json();
const rows = d?.items || d?.rows || [];
console.log('zzx7qa users remaining:', rows.length, rows.map(r => r.id?.slice(-8)));
