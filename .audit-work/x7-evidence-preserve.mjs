// X7-07 non-empty evidence preservation live validation: the u bracket part carries
// 1 verified evidence row — submit for permanent inventory, approve, verify the link
// preserves evidence + frozen cost exactly.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PART_ID = '6b204a8bf05bb0931e08e4a9';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions';
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 400)); writeFileSync('.audit-work/x7-evipreserve-progress.json', JSON.stringify(out, null, 1)); };
const call = async (fn, body) => {
  const res = await fetch(`${BASE}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};

// 0. part state before
const before = await call('staffDataRead', { entity: 'BuilderPart', op: 'get', id: PART_ID, cursor: 'pre' + Date.now() });
const pb = before.data?.item || before.data;
step('before', { cost: pb?.frozen_unit_cost, ext: pb?.frozen_extended_cost, evi: (pb?.price_evidence || []).length, inv: pb?.inventory_item_id || null, unit: pb?.unit });

// 1. submit linked request
const requestId = 'zzevipreserve' + Date.now().toString(36);
const sub = await call('inventoryPartRequestAction', { action: 'submit', source_builder_part_id: PART_ID, request_id: requestId });
const req = sub.data?.request;
step('submit', { status: sub.status, ok: sub.data?.ok, id: req?.id, error: sub.data?.error,
  eviInRequest: (req?.price_evidence || []).length, proposedName: req?.proposed?.name, proposedUnit: req?.proposed?.unit_type, proposedCost: req?.proposed?.cost_per_unit, target: req?.proposed?.target_source_key });
if (!req?.id) { console.log('SUBMIT FAILED'); process.exit(1); }

// 2. evidence transferred to the request row?
const evRow = (req.price_evidence || [])[0];
step('evidence-transfer', {
  rows: (req.price_evidence || []).length,
  first: evRow ? { type: evRow.source_type, status: evRow.verification_status, cents: evRow.unit_cost_cents, unit: evRow.unit_label } : null,
});

// 3. preview the approval to learn required inputs
const preview = await call('inventoryPartRequestAction', { action: 'preview_approval', id: req.id });
step('preview', { status: preview.status, keys: preview.data ? Object.keys(preview.data).slice(0, 10) : [], body: JSON.stringify(preview.data).slice(0, 300) });
writeFileSync('.audit-work/x7-evipreserve-progress.json', JSON.stringify({ ...out, previewFull: preview.data }, null, 1));
