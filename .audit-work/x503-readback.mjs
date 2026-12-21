// direct read-back of the custom-items project state after the save attempt
import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PROJECT = '6b1ffe837116ecf5a1a13ca1';
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'CustomItemsProject', op: 'get', id: PROJECT, cursor: 'probe-' + Date.now() }) });
const data = await res.json().catch(() => null);
const row = data?.item || data?.record || data?.result || data;
const items = row?.items || [];
console.log('status', res.status, 'keys', Object.keys(data || {}).slice(0, 8).join(','), 'itemkeys', row ? Object.keys(row).slice(0,10).join(',') : 'NONE');
console.log('line1:', JSON.stringify({
  description: items[0]?.description, qty: items[0]?.quantity, cost: items[0]?.item_total_cost,
  evidenceRows: (items[0]?.price_evidence || []).length,
  evidence0: (items[0]?.price_evidence || [])[0] ? {
    type: items[0].price_evidence[0].source_type, status: items[0].price_evidence[0].verification_status,
    cents: items[0].price_evidence[0].unit_cost_cents, unit: items[0].price_evidence[0].unit_label,
  } : null,
  updated_date: row?.updated_date,
}).slice(0, 500));
