import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction';
const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, action: 'list_mine', source_builder_part_id: '6b2957a36f8b6daf1922b1a7' }) });
const data = await res.json();
const req = data.requests?.[0];
console.log('request status', req?.status, '| proposed:', JSON.stringify(req?.proposed).slice(0, 300));
for (const e of req?.price_evidence || []) {
  console.log('evidence:', e.unit_cost_cents, 'cents |', e.currency, '|', e.unit_label, '|', e.verification_status, '|', e.inventory_entity, '| quote:', (e.quoted_text || '').slice(0, 60), '| url:', (e.url || '').slice(0, 60));
}
