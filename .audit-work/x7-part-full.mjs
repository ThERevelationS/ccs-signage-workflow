import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const GW = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const res = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, entity: 'BuilderPart', op: 'get', id: '6b2957a36f8b6daf1922b1a7' }) });
const data = await res.json();
const p = data.item;
writeFileSync('.audit-work/x7-part-after-approve.json', JSON.stringify(p, null, 1));
console.log(JSON.stringify({
  part_name: p.part_name, unit: p.unit, frozen_unit_cost: p.frozen_unit_cost, quantity: p.quantity,
  frozen_extended: p.frozen_extended_cost ?? p.extended_cost,
  evidence_rows: (p.price_evidence || []).length,
  evidence_amounts: (p.price_evidence || []).map(e => e.unit_cost_cents),
  inventory_entity: p.inventory_entity, inventory_item_id: (p.inventory_item_id || '').slice(-6),
  inventory_item_name: p.inventory_item_name,
  sync_state: p.builder_sync_state,
}, null, 1));
