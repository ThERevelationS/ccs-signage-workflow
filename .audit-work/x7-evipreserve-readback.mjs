// Correct readback — filter reads reject cursor params (400); query shapes are first-run so no stale cache.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PART_ID = '6b204a8bf05bb0931e08e4a9';
const REQ_ID = '6b29aa2faf0428f5a8e453eb';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions';
const call = async (fn, body) => {
  const res = await fetch(`${BASE}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const out = {};
const ZZ_NAME = 'ZZ X7 evidence-preserve concrete';

const pr = await call('staffDataRead', { entity: 'BuilderPart', op: 'filter', query: { id: PART_ID }, limit: 2 });
if (pr.status !== 200) { console.log('part read failed:', pr.status, JSON.stringify(pr.data).slice(0, 150)); process.exit(1); }
const p = (pr.data?.items || [])[0];
out.part = {
  cost: p?.frozen_unit_cost, ext: p?.frozen_extended_cost, qty: p?.quantity,
  eviCount: (p?.price_evidence || []).length,
  eviRows: (p?.price_evidence || []).map(e => ({ cents: e.unit_cost_cents, status: e.verification_status, unit: e.unit_label })),
  invId: p?.inventory_item_id || null, invEntity: p?.inventory_entity || null, invName: p?.inventory_item_name || null,
  sync: p?.builder_sync_state, override: p?.manual_cost_override,
};
console.log('part:', JSON.stringify(out.part));

const cat = await call('staffDataRead', { entity: 'FoundationInventory', op: 'filter', query: { id: '6b29aa70bb1c36a4bb1674e1' }, limit: 2 });
const c = (cat.data?.items || [])[0];
out.catalog = c ? { name: c.material_name, type: c.material_type, unit: c.unit, cost: c.cost_per_unit, key: c.creation_request_key, supplier: c.supplier } : { missing: true, status: cat.status };
console.log('catalog:', JSON.stringify(out.catalog));

const pass = out.part.cost === 6.25 && out.part.ext === 12.5 && out.part.qty === 2
  && out.part.eviCount === 3 && out.part.eviRows?.[0]?.cents === 720
  && out.part.invId === '6b29aa70bb1c36a4bb1674e1' && out.part.invEntity === 'FoundationInventory'
  && out.part.invName === ZZ_NAME
  && out.catalog?.cost === 6.25 && out.catalog?.key === `inventory-part-request:${REQ_ID}`;
out.pass = pass;
console.log('VERDICT:', pass ? 'PASS' : 'FAIL');
writeFileSync('.audit-work/x7-evipreserve-final.json', JSON.stringify(out, null, 1));
