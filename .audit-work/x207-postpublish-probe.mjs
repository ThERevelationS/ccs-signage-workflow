// Post-publish regression probe: positive vendor verification through the rewritten
// numeric IPv6 parser (DNS answers for github.io exercise isBlockedIpv6 on real input).
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const URL_FIXTURE = 'https://therevelations.github.io/ccs-signage-workflow/docs/vendor-fixtures/x207-validation-page.html';
const PASSAGE = 'ZZ Industrial Mounting Bracket, galvanized steel, 4 inch — $7.83 each — in stock.';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/estimatorPriceEvidenceAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const create = await act({ action: 'create', evidence: {
  module_key: 'metal', item_description: 'ZZ Industrial Mounting Bracket galvanized 4in',
  spec_text: 'galvanized steel / 4 inch', vendor_name: 'ZZ Validation Supplies',
  source_type: 'vendor_page', unit_cost_cents: 783, unit_label: 'each',
  url: URL_FIXTURE, quoted_text: PASSAGE, captured_at: new Date().toISOString(),
}});
const evid = create.body?.record?.evidence_id || create.body?.record?.id || create.body?.evidence?.id;
console.log('create:', create.status, evid || JSON.stringify(create.body).slice(0, 140));
if (!evid) { writeFileSync('.audit-work/x207-postpublish.json', JSON.stringify({ create }, null, 1)); process.exit(1); }
// inline verification may already have run on create; explicit verify either way
const verify = await act({ action: 'verify', id: evid });
const v = verify.body?.verification || verify.body?.record?.verification || {};
const out = { create: create.status, evid, verifyStatus: verify.status, verification: v };
console.log('verify:', JSON.stringify(v).slice(0, 200));
const pass = v.status === 'verified' && String(v.detail || '').includes('quote_and_unit_cost_matched');
out.pass = pass;
console.log('VERDICT:', pass ? 'PASS — positive path healthy through rewritten parser' : 'INCONCLUSIVE/FAIL — inspect json');
writeFileSync('.audit-work/x207-postpublish.json', JSON.stringify(out, null, 1));
