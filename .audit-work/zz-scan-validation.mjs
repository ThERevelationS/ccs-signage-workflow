// Post-publish validation: zz_scan must flag exactly the known QA artifact chain
// (inventory: .audit-work/qa-artifact-inventory.json) with zero false-positive
// surprises on production reference data. SCAN ONLY — deletes nothing.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const out = { started: new Date().toISOString() };
const t0 = Date.now();
const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/zzCleanupAction', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token: token, action: 'zz_scan' }) });
out.http = res.status;
out.ms = Date.now() - t0;
const body = await res.json().catch(() => null);
out.ok = body?.success;
out.perEntity = body?.per_entity;
out.flaggedTotal = body?.flagged_total;
const flagged = body?.flagged || [];
// expectations from the artifact inventory
const inventory = JSON.parse(readFileSync('.audit-work/qa-artifact-inventory.json', 'utf8'));
const expect = [];
for (const r of inventory.artifacts.inventory_part_requests || []) expect.push(['InventoryPartRequest', r.id]);
for (const r of inventory.artifacts.FoundationInventory || []) expect.push(['FoundationInventory', r.id]);
for (const r of inventory.artifacts.SignHardwareInventory || []) expect.push(['SignHardwareInventory', r.id]);
const keys = new Set(flagged.map((f) => f.key));
out.expectedHits = expect.map(([ent, id]) => ({ key: `${ent}:${id}`, found: keys.has(`${ent}:${id}`) }));
out.missing = out.expectedHits.filter((e) => !e.found);
out.byEntity = {};
for (const f of flagged) {
  const ent = f.key.split(':')[0];
  out.byEntity[ent] = (out.byEntity[ent] || 0) + 1;
}
out.chainExtras = flagged.filter((f) => f.key.startsWith('BuilderPart:') || f.key.startsWith('EstimatePriceEvidence:')).slice(0, 12);
writeFileSync('.audit-work/zz-scan-validation.json', JSON.stringify(out, null, 1));
console.log('scan:', res.status, 'ok:', out.ok, 'flagged:', out.flaggedTotal, 'ms:', out.ms);
console.log('byEntity:', JSON.stringify(out.byEntity));
console.log('expected artifacts found:', out.expectedHits.filter((e) => e.found).length, '/', expect.length, '| missing:', out.missing.length);
if (out.missing.length) console.log('missing:', JSON.stringify(out.missing));
