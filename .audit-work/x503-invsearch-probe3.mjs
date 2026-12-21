// X5-03 credit-free live probe: estimatorPriceEvidenceAction search_inventory against production.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/estimatorPriceEvidenceAction';
const call = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
// search for the known ZZ catalog row: bagged concrete at $6.25/bag in FoundationInventory
const r = await call({ action: 'search_inventory', item_description: 'ZZ X5-03 validation bracket', unit_label: 'ea' });
const out = {
  status: r.status,
  success: r.data?.success,
  error: r.data?.error,
  evidenceCount: r.data?.evidence?.length ?? r.data?.inventory?.evidence?.length ?? null,
  first: (r.data?.evidence || r.data?.inventory?.evidence || [])[0] || null,
  keys: r.data ? Object.keys(r.data) : [],
};
writeFileSync('.audit-work/x503-invsearch-zz.json', JSON.stringify({ full: r.data }, null, 1));
console.log('PROBE ' + JSON.stringify(out).slice(0, 500));
