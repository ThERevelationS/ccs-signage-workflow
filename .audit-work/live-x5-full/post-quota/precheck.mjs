// Post-quota batch preflight. Runs FREE read-only checks first (token validity,
// estimate state, v6 fixture detection), then the single AI probe LAST.
// Exit 0 = GO, exit 2 = NO-GO with a readable reason per check.
import fs from 'node:fs';
const APP = '68dfcc5e57bbbc35387da97c';
const token = fs.readFileSync('.audit-work/session-token.txt', 'utf8').trim();
const EST = '6b1915b53b1155b450cda9d0';
let failed = false;
const noGo = (msg) => { console.log('NO-GO:', msg); failed = true; };
const ok = (msg) => console.log('  ok:', msg);

async function inv(fn, payload = {}) {
  const r = await fetch(`https://ccshub.app/api/apps/${APP}/functions/${fn}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }),
  });
  const d = await r.json().catch(() => ({}));
  return { status: r.status, d };
}

// 1. Token validity + estimate state (read-only, zero AI cost)
const est = await inv('staffDataRead', { entity: 'AllInOneEstimate', op: 'get', id: EST, cursor: String(Date.now()) });
if (est.status === 401 || est.status === 403) {
  noGo(`session token rejected (${est.status}) — refresh .audit-work/session-token.txt before anything else`);
  process.exit(2);
}
const record = est.d?.item || est.d;
if (!record?.id) {
  noGo(`EST-00017 unreadable (${est.status}) — token or entity access problem`);
} else {
  if (!['draft', 'calculated'].includes(record.status)) {
    noGo(`EST-00017 status is "${record.status}" — harnesses need a draft/calculated QA estimate`);
  } else ok(`EST-00017 status ${record.status}`);
  const pending = (record.line_items || []).filter((l) => l.price_acceptance_pending?.key);
  if (pending.length) {
    noGo(`EST-00017 has ${pending.length} pending mutation(s) (${pending.map((l) => l.price_acceptance_pending.kind).join(', ')}) — resume or clear them before the batch; v4 creates its own interruption`);
  } else ok('no pending mutations on EST-00017');
  const drafts = (record.line_items || []).filter((l) => l.intake_draft);
  if (drafts.length) console.log(`  note: ${drafts.length} line(s) still carry intake_draft — v4 expects to create its own; stale drafts suggest an earlier incomplete run`);
}

// 2. v6 fixture detection (informational — determines part-linked vs standalone path)
const parts = await inv('staffDataRead', { entity: 'BuilderPart', op: 'filter', query: { part_name: 'Concrete' }, limit: 10 });
const partRows = parts.d?.items || parts.d || [];
const zz = Array.isArray(partRows) ? partRows.find((p) => /concrete/i.test(p.part_name || '') && p.unit === 'bag') : null;
console.log(zz
  ? `  ok: ZZ bag concrete part exists (${zz.id}) — v6 will use the part-linked path`
  : '  note: no ZZ bag concrete part — v6 will use its standalone fallback (both paths dry-run validated)');

// 3. AI probe LAST — the only credit-touching check
if (failed) {
  console.log('NO-GO: fix the read-only prerequisites above before spending even a probe credit');
  process.exit(2);
}
const r = await fetch(`https://ccshub.app/api/apps/${APP}/functions/estimatorDesignAction`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ session_token: token, action: 'job_brief', input: { text: 'quota probe' } }),
});
const d = await r.json().catch(() => ({}));
const msg = String(d?.error || d?.message || '');
if (r.status >= 400) {
  if (/limit of integrations/i.test(msg)) {
    console.log('NO-GO: monthly AI integration quota still exhausted (renews on the 23rd)');
    process.exit(2);
  }
  console.log(`NO-GO: probe failed ${r.status}: ${msg.slice(0, 160)}`);
  process.exit(2);
}
console.log('GO: all prerequisites pass, AI integration quota is live');
