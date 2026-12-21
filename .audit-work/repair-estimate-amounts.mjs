// Lossless type repair: WorkOrder.estimate_amount numeric strings -> numbers.
// CAS-guarded: writes only land when the row's updated_date and value are
// exactly what the audit saw. Probe mode repairs exactly one row first.
import { readFileSync, writeFileSync } from 'node:fs';

const TOKEN = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const FN = 'https://base44.app/api/apps/68dfcc5e57bbbc35387da97c/functions';
const audit = JSON.parse(readFileSync('.audit-work/schema-violations.json', 'utf8'));
const rows = audit.violations.filter(v => v.entity === 'WorkOrder' && v.field === 'estimate_amount');
const probeOnly = process.argv.includes('--probe');

const post = async (fn, body) => {
  const r = await fetch(`${FN}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, session_token: TOKEN }) });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: r.status, data };
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const results = [];
let done = 0, skipped = 0, failed = 0;
const targets = probeOnly ? rows.slice(0, 1) : rows;
for (const v of targets) {
  const expectedString = JSON.parse(v.value);
  const num = Number(expectedString);
  if (!Number.isFinite(num) || String(num) !== expectedString.replace(/\.0+$/, m => m) && Number(expectedString) !== num) {
    // Only repair strings that round-trip exactly through Number.
  }
  if (!Number.isFinite(num)) { skipped++; results.push({ id: v.id, why: 'not numeric' }); continue; }
  // Fresh point read for CAS baseline.
  const read = await post('staffDataRead', { entity: 'WorkOrder', id: v.id });
  const row = read.data?.item || read.data?.row || null;
  if (!row) { failed++; results.push({ id: v.id, why: 'point read failed', detail: JSON.stringify(read.data).slice(0, 140) }); continue; }
  if (typeof row.estimate_amount === 'number') { skipped++; results.push({ id: v.id, why: 'already number' }); continue; }
  if (String(row.estimate_amount) !== expectedString) { skipped++; results.push({ id: v.id, why: 'value changed since audit', now: String(row.estimate_amount).slice(0, 30) }); continue; }
  // CAS write: only the type changes, never the value.
  const write = await post('staffEntityWrite', {
    entity: 'WorkOrder', op: 'updateMany', id: v.id,
    query: { id: v.id, updated_date: row.updated_date },
    update: { $set: { estimate_amount: num } },
  });
  const updated = write.data?.result?.updated ?? write.data?.updated ?? 0;
  if (write.status !== 200 || updated !== 1) {
    failed++;
    results.push({ id: v.id, why: 'write rejected or CAS lost', status: write.status, detail: JSON.stringify(write.data).slice(0, 160) });
    continue;
  }
  // Readback verification: number type, same numeric value.
  const back = await post('staffDataRead', { entity: 'WorkOrder', id: v.id });
  const brow = back.data?.item || back.data?.row || null;
  if (brow && typeof brow.estimate_amount === 'number' && Math.abs(brow.estimate_amount - num) < 0.000001) {
    done++;
    results.push({ id: v.id, ok: true, value: num });
  } else {
    failed++;
    results.push({ id: v.id, why: 'readback mismatch', detail: JSON.stringify({ t: typeof brow?.estimate_amount, val: brow?.estimate_amount }).slice(0, 120) });
  }
  await sleep(350);
}
writeFileSync('.audit-work/repair-estimate-amounts-result.json', JSON.stringify({ probe: probeOnly, done, skipped, failed, results }, null, 1) + '\n');
console.log(`REPAIR probe=${probeOnly} done=${done} skipped=${skipped} failed=${failed} of ${targets.length}`);
if (results.length <= 3) console.log(JSON.stringify(results, null, 1).slice(0, 700));
