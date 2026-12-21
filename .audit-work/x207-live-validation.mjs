import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const URL_FIXTURE = 'https://raw.githubusercontent.com/ThERevelationS/ccs-signage-workflow/main/docs/vendor-fixtures/x207-validation-page.html';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/estimatorPriceEvidenceAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const PASSAGE = 'ZZ Industrial Mounting Bracket, galvanized steel, 4 inch — $7.83 each — in stock.';
// 1. create the evidence row (vendor_page)
const create = await act({ action: 'create', evidence: {
  module_key: 'metal', item_description: 'ZZ Industrial Mounting Bracket galvanized 4in',
  spec_text: 'galvanized steel / 4 inch', vendor_name: 'ZZ Validation Supplies',
  source_type: 'vendor_page', unit_cost_cents: 783, unit_label: 'each',
  url: URL_FIXTURE, quoted_text: PASSAGE, captured_at: new Date().toISOString(),
}});
console.log('create:', create.status, create.body?.success, create.body?.evidence?.id || create.body?.id || JSON.stringify(create.body).slice(0, 140));
const evid = create.body?.record?.evidence_id || create.body?.record?.id || create.body?.evidence?.id;
writeFileSync('.audit-work/x207-create.json', JSON.stringify(create, null, 1));
if (!evid) { console.log('NO EVIDENCE ID — inspect create json'); process.exit(0); }
// 2. verify it — expect verified status
const verify = await act({ action: 'verify', id: evid });
console.log('verify:', verify.status, JSON.stringify(verify.body).slice(0, 300));
writeFileSync('.audit-work/x207-verify.json', JSON.stringify(verify, null, 1));
