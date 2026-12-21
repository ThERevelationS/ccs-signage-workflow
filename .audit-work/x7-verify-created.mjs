import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const GW = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const read = async (entity, body) => {
  const res = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
// find the created inventory row by correlation key
const inv = await read('FoundationInventory', { op: 'filter', filter: { creation_request_key: 'inventory-part-request:6b295b0bbedb3908fe5230fd' }, limit: 5 });
const rows = inv.data?.rows || inv.data || [];
const row = Array.isArray(rows) ? rows[0] : null;
console.log('INVENTORY ROW:', row ? JSON.stringify({ id: row.id?.slice(-6), material_name: row.material_name, material_type: row.material_type, unit: row.unit, cost_per_unit: row.cost_per_unit, show_in_foundation: row.show_in_foundation }, null, 1) : 'NOT FOUND', 'status', inv.status);
// the source part linkage — read the builder part
const part = await read('BuilderPart', { op: 'get', id: '6b2957a36f8b6daf1922b1a7' });
const p = part.data?.row || part.data;
console.log('PART:', p ? JSON.stringify({ name: p.part_name, frozen: p.frozen_unit_cost, qty: p.quantity, evidence: (p.price_evidence || []).length, invLink: p.inventory_part_id?.slice(-6) || p.master_inventory_id?.slice(-6) || 'none', linkKeys: Object.keys(p).filter(k => /inventory|linked|master/i.test(k)) }, null, 1) : 'not found');
