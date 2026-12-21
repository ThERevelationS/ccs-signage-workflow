// post-publish scan robustness verification: 3 spaced searches, report completeness
import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/estimatorPriceEvidenceAction';
const call = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const rows = [];
for (let i = 0; i < 3; i++) {
  const started = Date.now();
  const r = await call({ action: 'search_inventory', item_description: 'u bracket', unit_label: 'ea' });
  rows.push({
    attempt: i + 1, ms: Date.now() - started, status: r.status, success: r.data?.success,
    evidence: r.data?.evidence?.length ?? null,
    incomplete: (r.data?.incomplete_sources || []).length,
    incompleteList: (r.data?.incomplete_sources || []).slice(0, 3).join(','),
    first: r.data?.evidence?.[0] ? `${r.data.evidence[0].item_description} $${(r.data.evidence[0].unit_cost_cents / 100).toFixed(2)}/${r.data.evidence[0].unit_label}` : null,
  });
  if (i < 2) await new Promise(r2 => setTimeout(r2, 12000));
}
console.log('SCAN-VERIFY ' + JSON.stringify(rows, null, 1).slice(0, 1100));
