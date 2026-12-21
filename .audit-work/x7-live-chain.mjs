import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PART_ID = '6b2957a36f8b6daf1922b1a7';
const ESTIMATE_ID = '6b2957129e4ee9f82fbf773a';
const REQ_ID = 'zz-x7-liveval-baggedconcrete-01';
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction';
const call = async (body) => {
  const res = await fetch(URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 300)); };

// 1. submit linked to the Bagged concrete part (carries its 3 evidence rows)
const submit = await call({ action: 'submit', source_builder_part_id: PART_ID, estimate_id: ESTIMATE_ID, request_id: REQ_ID });
step('submit', { status: submit.status, ok: submit.data?.ok, reused: submit.data?.reused, reqId: submit.data?.request?.id?.slice(-6), reqStatus: submit.data?.request?.status, evidenceRows: (submit.data?.request?.price_evidence || []).length, hints: submit.data?.duplicate_hints?.length ?? submit.data?.hints?.length ?? 'n/a', error: submit.data?.error });
if (!submit.data?.ok) throw new Error('submit failed: ' + submit.data?.error);
const request = submit.data.request;
const rid = request.id;

// 2. evidence lossless check vs part rows
const evRows = request.price_evidence || [];
step('evidence-copy', {
  rows: evRows.length,
  amounts: evRows.map(e => e.amount ?? e.price ?? e.unit_price),
  kinds: evRows.map(e => (e.kind || e.source || '').slice(0, 30)),
  firstKeys: evRows[0] ? Object.keys(evRows[0]).slice(0, 14) : [],
});

// 3. replay same request_id — must reuse, not duplicate
const replay = await call({ action: 'submit', source_builder_part_id: PART_ID, estimate_id: ESTIMATE_ID, request_id: REQ_ID });
step('replay-idempotent', { status: replay.status, reused: replay.data?.reused, sameId: replay.data?.request?.id === rid });

// 4. preview_approval — read-only advisory
const preview = await call({ action: 'preview_approval', id: rid });
step('preview-approval', { status: preview.status, ok: preview.data?.ok, keys: preview.data ? Object.keys(preview.data).filter(k => k !== 'ok').slice(0, 8) : [], error: preview.data?.error?.slice?.(0, 120) });

// 5. list_pending as admin — must appear
const pending = await call({ action: 'list_pending' });
step('list-pending', { status: pending.status, count: pending.data?.requests?.length, contains: (pending.data?.requests || []).some(r => r.id === rid) });

// 6. list_mine filtered by source part
const mineFiltered = await call({ action: 'list_mine', source_builder_part_id: PART_ID });
step('list-mine-filtered', { count: mineFiltered.data?.requests?.length, contains: (mineFiltered.data?.requests || []).some(r => r.id === rid) });

// 7. negative: reject without note must 400
const badReject = await call({ action: 'reject', id: rid });
step('neg-reject-no-note', { status: badReject.status, error: badReject.data?.error?.slice(0, 80) });

// 8. negative: unsupported action
const badAction = await call({ action: 'explode' });
step('neg-bad-action', { status: badAction.status, error: badAction.data?.error?.slice(0, 60) });

// 9. withdraw — terminal
const withdraw = await call({ action: 'withdraw', id: rid, decision_note: 'ZZ X7 live validation complete — evidence copy chain verified' });
step('withdraw', { status: withdraw.status, reqStatus: withdraw.data?.request?.status, reviewer: withdraw.data?.request?.reviewer_email });

// 10. negative: withdraw again must 409
const doubleWithdraw = await call({ action: 'withdraw', id: rid });
step('neg-double-withdraw', { status: doubleWithdraw.status, error: doubleWithdraw.data?.error?.slice(0, 80) });

writeFileSync('.audit-work/x7-live-chain.json', JSON.stringify(out, null, 1));
console.log('DONE steps=' + out.steps.length);
