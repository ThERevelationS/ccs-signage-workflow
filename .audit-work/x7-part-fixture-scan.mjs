// find ZZ manual parts suitable for the parts-evidence live validation
import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const read = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity: 'BuilderPart', op: 'filter', cursor: 'probe-' + Date.now(), limit: 60, ...body }) });
  const data = await res.json().catch(() => null);
  return data?.items || data?.records || [];
};
// manual parts whose names suggest bracket evidence matches
const probe = await read({ sort: '-updated_date' });
console.log('unfiltered count:', probe.length, 'sample keys:', probe[0] ? Object.keys(probe[0]).slice(0, 8).join(',') : 'none');
const rows = probe.filter(r => String(r.builder_sync_state || '').includes('manual'));
console.log('manual parts found:', rows.length);
for (const r of rows.slice(0, 20)) {
  console.log('-', JSON.stringify({ id: r.id?.slice(0, 8), name: r.part_name, qty: r.quantity, unit: r.unit,
    cost: r.frozen_unit_cost, evi: (r.price_evidence || []).length, est: r.estimate_id?.slice(0, 8), prod: r.builder_product_id?.slice(0, 8), updated: r.updated_date?.slice(0, 10) }));
}
