import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PART_ID = '6b2957a36f8b6daf1922b1a7';
const ESTIMATE_ID = '6b2957129e4ee9f82fbf773a';
const REQ_ID = 'zz-x7-liveval-baggedconcrete-02';
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction';
const call = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 320)); };

// 1. fresh linked submit
const submit = await call({ action: 'submit', source_builder_part_id: PART_ID, estimate_id: ESTIMATE_ID, request_id: REQ_ID });
step('submit', { status: submit.status, ok: submit.data?.ok, reused: submit.data?.reused, reqId: submit.data?.request?.id?.slice(-6), error: submit.data?.error });
if (!submit.data?.ok) throw new Error('submit failed');
const rid = submit.data.request.id;

// 2. admin review — read-only options view
const review = await call({ action: 'review', id: rid });
step('review', { status: review.status, unitMode: review.data?.unit_mode, optionKeys: Object.keys(review.data?.options || {}).length, concreteTypes: review.data?.options?.concrete_stone?.types, concreteModes: review.data?.options?.concrete_stone?.modes, hintsCount: review.data?.duplicate_hints?.length ?? 'n/a' });

// 3. preview_approval with admin-supplied type + QA-tagged name
const adminInputs = { proposed: { material_type: 'bagged_concrete', name: 'ZZ X7 QA Bagged Concrete (do not use)' } };
const preview = await call({ action: 'preview_approval', id: rid, ...adminInputs });
step('preview', { status: preview.status, ok: preview.data?.ok, catalog: preview.data?.catalog ? JSON.stringify(preview.data.catalog).slice(0, 260) : null, error: preview.data?.error });
if (!preview.data?.catalog) throw new Error('preview failed — aborting before approve');

// 4. approve
const approve = await call({ action: 'approve', id: rid, ...adminInputs });
step('approve', { status: approve.status, ok: approve.data?.ok, reqStatus: approve.data?.request?.status, createdInventoryId: approve.data?.request?.created_inventory_id?.slice(-6), inventoryRow: approve.data?.inventory ? JSON.stringify(approve.data.inventory).slice(0, 240) : 'n/a', keys: Object.keys(approve.data || {}).slice(0, 10), error: approve.data?.error });

// 5. approve replay — must not duplicate
const replay = await call({ action: 'approve', id: rid, ...adminInputs });
step('approve-replay', { status: replay.status, ok: replay.data?.ok, reqStatus: replay.data?.request?.status, sameInventory: replay.data?.request?.created_inventory_id === approve.data?.request?.created_inventory_id, error: replay.data?.error?.slice?.(0, 100) });

// 6. readback the request final state
const final = await call({ action: 'list_mine', id: rid });
const row = final.data?.requests?.[0] || final.data?.request;
step('final-readback', { status: row?.status, reviewer: row?.reviewer_email, createdInventory: row?.created_inventory_id?.slice(-6), evidenceRows: (row?.price_evidence || []).length, partLink: row?.source_builder_part_id?.slice(-6) });

writeFileSync('.audit-work/x7-approve-chain.json', JSON.stringify(out, null, 1));
console.log('DONE');
