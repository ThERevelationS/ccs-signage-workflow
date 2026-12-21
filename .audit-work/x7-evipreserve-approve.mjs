// Approve the Concrete evidence-bearing request; verify the money-preservation contract:
// frozen cost + evidence rows survive inventory linking untouched.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PART_ID = '6b204a8bf05bb0931e08e4a9';
const REQ_ID = '6b29aa2faf0428f5a8e453eb';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions';
const out = {};
const call = async (fn, body) => {
  const res = await fetch(`${BASE}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const ZZ_NAME = 'ZZ X7 evidence-preserve concrete';

// 1. approve — name override ZZ-tags the created catalog row for the cleanup inventory
const ap = await call('inventoryPartRequestAction', { action: 'approve', id: REQ_ID,
  proposed: { name: ZZ_NAME, material_type: 'bagged_concrete' } });
out.approve = { status: ap.status, ok: ap.data?.ok, reqStatus: ap.data?.request?.status,
  invId: ap.data?.request?.created_inventory_id, invEntity: ap.data?.request?.created_inventory_entity, error: ap.data?.error };
console.log('approve:', JSON.stringify(out.approve));
if (ap.data?.request?.status !== 'approved' && ap.status !== 200) { writeFileSync('.audit-work/x7-evipreserve-final.json', JSON.stringify(out, null, 1)); process.exit(1); }

// 2. readback the part — THE preservation contract
const pr = await call('staffDataRead', { entity: 'BuilderPart', op: 'filter', query: { id: PART_ID }, limit: 2, cursor: 'post' + Date.now() });
const p = (pr.data?.items || [])[0];
out.part = {
  cost: p?.frozen_unit_cost, ext: p?.frozen_extended_cost, qty: p?.quantity,
  eviCount: (p?.price_evidence || []).length,
  eviFirst: (p?.price_evidence || [])[0] ? { cents: p.price_evidence[0].unit_cost_cents, status: p.price_evidence[0].verification_status, unit: p.price_evidence[0].unit_label } : null,
  invId: p?.inventory_item_id || null, invEntity: p?.inventory_entity || null, invName: p?.inventory_item_name || null,
  sync: p?.builder_sync_state, override: p?.manual_cost_override,
};
console.log('part:', JSON.stringify(out.part));

// 3. verify the catalog row
const cat = await call('staffDataRead', { entity: 'FoundationInventory', op: 'filter',
  query: { id: ap.data?.request?.created_inventory_id }, limit: 2, cursor: 'cat' + Date.now() });
const c = (cat.data?.items || [])[0];
out.catalog = c ? { name: c.material_name, type: c.material_type, unit: c.unit, cost: c.cost_per_unit, key: c.creation_request_key } : { missing: true };
console.log('catalog:', JSON.stringify(out.catalog));

// 4. verdict
const pass = out.part.cost === 6.25 && out.part.ext === 12.5 && out.part.eviCount === 3
  && out.part.eviFirst?.cents === 720 && out.part.invId && out.part.invName === ZZ_NAME
  && out.catalog?.cost === 6.25 && out.catalog?.key === `inventory-part-request:${REQ_ID}`;
out.pass = pass;
console.log('VERDICT:', pass ? 'PASS' : 'FAIL');
writeFileSync('.audit-work/x7-evipreserve-final.json', JSON.stringify(out, null, 1));
