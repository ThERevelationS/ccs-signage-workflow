import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
async function act(payload) {
  const res = await fetch(`${BASE}/api/functions/inventoryPartRequestAction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const rounds = [];
for (let round = 0; round < 4; round++) {
  const stamp = `${Date.now().toString(36).toUpperCase()}R${round}`;
  const NAME = `ZZ X7 Spaced ${stamp}`;
  const rid = crypto.randomUUID();
  const proposed = { name: NAME, unit_type: 'each', cost_per_unit: 4.56, target_source_key: 'sign_hardware' };
  const results = await Promise.all(Array.from({ length: 5 }, () => act({ action: 'submit', request_id: rid, proposed })));
  const ok200 = results.filter(r => r.status === 200).length;
  const ids = new Set(results.map(r => r.body?.request?.id).filter(Boolean));
  await new Promise(r => setTimeout(r, 2500));
  const mine = await act({ action: 'list_mine' });
  const rows = (mine.body?.requests || []).filter(r => (r.proposed?.name || '') === NAME);
  const pending = rows.filter(r => r.status === 'pending');
  const pass = pending.length === 1;
  rounds.push({ round, ok200, distinctIds: ids.size, rowsTotal: rows.length, pending: pending.length, pass });
  console.log(`round ${round}: 200s=${ok200} distinctIds=${ids.size} rows=${rows.length} pending=${pending.length} ${pass ? 'PASS' : 'FAIL'}`);
  for (const r of pending) await act({ action: 'withdraw', id: r.id, decision_note: 'ZZ spaced cleanup' }).catch(() => {});
  if (round < 3) await new Promise(r => setTimeout(r, 240000));
}
writeFileSync('.audit-work/x7-spaced-verify.json', JSON.stringify({ at: new Date().toISOString(), rounds }, null, 1));
const passes = rounds.filter(r => r.pass).length;
console.log(`FINAL: ${passes}/4 rounds pass`);
