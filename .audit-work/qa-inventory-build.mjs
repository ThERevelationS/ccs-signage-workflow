import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const GW = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const read = async (entity, body) => {
  const res = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return res.json().catch(() => null);
};
const inv = { generated: new Date().toISOString(), artifacts: {} };

// inventory part requests — the X7 QA chain
const reqs = [];
let offset = 0;
for (let page = 0; page < 10; page++) {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, action: 'list_mine', offset }) });
  const d = await res.json().catch(() => null);
  const rows = d?.requests || [];
  reqs.push(...rows);
  if (d?.next_offset == null || !rows.length) break;
  offset = d.next_offset;
}
inv.artifacts.inventory_part_requests = reqs.map(r => ({
  id: r.id, status: r.status, name: r.proposed?.name, requested_at: r.requested_at,
  requester: r.requested_by_email, created_inventory_id: r.created_inventory_id || null, source_part: r.source_builder_part_id || null,
}));
console.log('requests:', reqs.length);

// ZZ-tagged inventory rows in the two catalogs touched
for (const [entity, nameField] of [['FoundationInventory', 'material_name'], ['SignHardwareInventory', 'item_name']]) {
  const d = await read(entity, { op: 'filter', filter: {}, limit: 200 });
  const rows = (d?.items || []).filter(x => /ZZ/.test(x?.[nameField] || ''));
  inv.artifacts[entity] = rows.map(x => ({ id: x.id, name: x[nameField], unit: x.unit, cost: x.cost_per_unit }));
  console.log(entity, 'zz rows:', rows.length);
}
writeFileSync('.audit-work/qa-artifact-inventory.json', JSON.stringify(inv, null, 1));
console.log('written');
