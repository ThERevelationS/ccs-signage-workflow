import { readFileSync, appendFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const PASSAGE = 'ZZ Industrial Mounting Bracket, galvanized steel, 4 inch — $7.83 each — in stock.';
const URLF = 'https://therevelations.github.io/ccs-signage-workflow/docs/vendor-fixtures/x207-validation-page.html';
async function probe(round) {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/estimatorPriceEvidenceAction', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, action: 'create', evidence: {
      module_key: 'metal', item_description: 'ZZ Industrial Mounting Bracket galvanized 4in',
      spec_text: 'galvanized steel / 4 inch', vendor_name: 'ZZ Validation Supplies',
      source_type: 'vendor_page', unit_cost_cents: 783, unit_label: 'each',
      url: URLF, quoted_text: PASSAGE, captured_at: new Date().toISOString(),
    } }) });
  const d = await res.json().catch(() => null);
  const r = d?.record || {};
  const line = `round${round}: ${r.verification_status} | ${r.verification_detail || '-'} | ${(r.evidence_id || '').slice(0, 22)} | ${new Date().toISOString().slice(11, 19)}`;
  console.log(line);
  appendFileSync('.audit-work/x207-spaced-probe.log', line + '\n');
  return r.verification_status;
}
for (let i = 1; i <= 6; i++) {
  const s = await probe(i);
  if (s === 'verified') { console.log('VERIFIED — full pass achieved'); break; }
  if (i < 6) await new Promise(r => setTimeout(r, 75000));
}
