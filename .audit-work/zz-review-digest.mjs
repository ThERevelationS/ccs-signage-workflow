// zz-cleanup review digest — captures the full flagged enumeration with reasons,
// enriched with identifying names, so the cleanup approval is a read-not-scan decision.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/zzCleanupAction';
const call = async (body) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return res.json().catch(() => null);
};
const scan = await call({ action: 'zz_scan' });
if (!scan?.success) { console.log('scan failed'); process.exit(1); }
const flagged = scan.flagged || [];
console.log('flagged:', flagged.length);
// group by entity+reason
const groups = {};
for (const f of flagged) {
  const ent = f.key.split(':')[0];
  const id = f.key.split(':')[1];
  const g = `${ent}|${f.reason}`;
  groups[g] = groups[g] || { entity: ent, reason: f.reason, count: 0, ids: [] };
  groups[g].count += 1;
  groups[g].ids.push(id);
}
// enrich samples: up to 3 names per group via get_row (bounded reads)
const NAMEY = ['company_name', 'project_name', 'part_name', 'material_name', 'item_name', 'title', 'name', 'vendor_name'];
for (const g of Object.values(groups)) {
  g.samples = [];
  for (const id of g.ids.slice(0, 3)) {
    const row = (await call({ action: 'get_row', entity: g.entity, id }))?.row;
    if (!row) { g.samples.push({ id, missing: true }); continue; }
    const name = NAMEY.map((f) => row[f]).find((v) => typeof v === 'string' && v) || row?.proposed?.name || '';
    g.samples.push({ id, name: String(name).slice(0, 90), created: String(row.created_date || '').slice(0, 10) });
  }
}
const digest = {
  generated: new Date().toISOString(),
  flagged_total: flagged.length,
  per_entity: scan.per_entity,
  groups: Object.values(groups).sort((a, b) => b.count - a.count),
  note: 'Scan-only enumeration; zz_cleanup re-verifies every row on load before deleting. Execution requires Brett approval.',
};
writeFileSync('.audit-work/zz-cleanup-review.json', JSON.stringify(digest, null, 1));
console.log('groups:', digest.groups.length);
for (const g of digest.groups.slice(0, 10)) {
  console.log(`${g.entity} [${g.reason}] x${g.count} — ${g.samples.map((s) => s.name || '?').join(' | ').slice(0, 110)}`);
}
