import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'InventoryPriceEvidence', op: 'list', limit: 100 }) });
const d = await res.json();
const rows = d?.items || [];
console.log('evidence rows:', rows.length);
const hosts = {};
for (const r of rows) {
  const url = r.source_url || r.vendor_url || r.url || '';
  try { const h = new URL(url).hostname; hosts[h] = (hosts[h] || 0) + 1; } catch {}
}
console.log('vendor hosts:', JSON.stringify(hosts, null, 1));
// sample rows for the field shape
if (rows[0]) console.log('sample fields:', Object.keys(rows[0]).slice(0, 18).join(','));
