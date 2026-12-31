// Parity harness — GATEWAY side + comparison. Plain node, no exec needed.
// For each entity in the direct capture, reads the same sample through the
// staffDataRead gateway (same person's staff session) and diffs rows + fields.
//
// Usage:
//   node .audit-work/readidentity/parity-compare.mjs [--label admin] [--entities X,Y] [--limit 50]
//   staff creds: permitCreds() default; override with PARITY_USER/PARITY_PASS env.
//
// Exit code 0 = every compared entity PASS, 1 = any FAIL.
import fs from 'node:fs';
import { permitCreds } from '../../scripts/lib/permit-creds.mjs';

const FN = 'https://base44.app/api/apps/68dfcc5e57bbbc35387da97c/functions';

const argv = process.argv.slice(2);
const argVal = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const label = argVal('label', 'admin');

const directFile = `D:/DevinProjects/ccs-deploy-tip/.audit-work/readidentity/parity-direct-${label}.json`;
if (!fs.existsSync(directFile)) {
  console.error(`missing direct capture ${directFile} — run parity-direct.ts inside base44 exec first`);
  process.exit(2);
}
const direct = JSON.parse(fs.readFileSync(directFile, 'utf8'));
const entities = argVal('entities', '').split(',').map(s => s.trim()).filter(Boolean);
const compareEntities = entities.length ? entities : Object.keys(direct.entities);
const limit = parseInt(argVal('limit', String(direct.limit || 50)), 10);
const sort = direct.sort || '-created_date';

const user = process.env.PARITY_USER || permitCreds().user;
const pass = process.env.PARITY_PASS || permitCreds().pass;
const login = await fetch(`${FN}/verifyLogin`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: user, password: pass }),
}).then(r => r.json());
const session_token = login?.token;
if (!session_token) { console.error('staff login failed'); process.exit(2); }

async function gatewayRead(entity) {
  const r = await fetch(`${FN}/staffDataRead`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token, entity, query: {}, sort, limit }),
  });
  const d = await r.json().catch(() => ({}));
  const body = d && typeof d === 'object' && 'data' in d ? d.data : d;
  const rows = Array.isArray(body?.items) ? body.items : Array.isArray(body) ? body : [];
  return { status: r.status, rows };
}

// Expected-diff model: the gateway deliberately strips created_by on every row
// (it is the creator's email — "never goes to a browser", see shared/privateFields.ts)
// plus PRIVATE_FIELDS rows conditionally. Direct reads include them. Fields the
// gateway strips BY DESIGN are ignored when they are direct-only widenings, but
// recorded as notes; everything else is a real diff. Gateway-only fields or
// missing rows are always failures (post-migration data loss).
const EXPECTED_DIRECT_ONLY = new Set(['created_by']);
const canon = (v) => v === undefined ? '__ABSENT__' : JSON.stringify(v);
function diffRow(id, a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  const diffs = [];
  const expected = [];
  for (const k of [...keys].sort()) {
    if (canon(a?.[k]) !== canon(b?.[k])) {
      const rec = { field: k, direct: a?.[k] === undefined ? '<absent>' : JSON.stringify(a[k])?.slice(0, 80), gateway: b?.[k] === undefined ? '<absent>' : JSON.stringify(b[k])?.slice(0, 80) };
      if (EXPECTED_DIRECT_ONLY.has(k) && b?.[k] === undefined) expected.push(rec);
      else diffs.push(rec);
    }
  }
  return (diffs.length || expected.length) ? { id, diffs: diffs.slice(0, 8), totalDiffs: diffs.length, expectedDiffs: expected.map(e => e.field) } : null;
}

const report = { compared_at: new Date().toISOString(), label, direct_who: direct.who, entities: {} };
let anyFail = false;

for (const entity of compareEntities) {
  const drec = direct.entities[entity];
  if (!drec) { report.entities[entity] = { verdict: 'SKIP', reason: 'not in direct capture' }; continue; }
  const entry = { direct_count: drec.ok ? drec.count : `ERR ${drec.status}` };
  if (!drec.ok) {
    entry.verdict = 'DIRECT_ERROR';
    entry.error = drec.error;
    // a direct read error is itself the parity-relevant fact (e.g. 403 before migration)
    report.entities[entity] = entry;
    anyFail = true;
    continue;
  }
  const gw = await gatewayRead(entity);
  entry.gateway_status = gw.status;
  entry.gateway_count = gw.rows.length;

  const dmap = new Map(drec.rows.map(r => [r.id, r]));
  const gmap = new Map(gw.rows.map(r => [r.id, r]));
  entry.only_direct = [...dmap.keys()].filter(id => !gmap.has(id));
  entry.only_gateway = [...gmap.keys()].filter(id => !dmap.has(id));
  const rowDiffs = [];
  let expectedOnly = 0;
  for (const [id, drow] of dmap) {
    if (!gmap.has(id)) continue;
    const d = diffRow(id, drow, gmap.get(id));
    if (d) {
      rowDiffs.push(d);
      if (d.totalDiffs === 0 && d.expectedDiffs?.length) expectedOnly++;
    }
  }
  entry.rows_with_diffs = rowDiffs.filter(d => d.totalDiffs > 0).length;
  entry.rows_with_expected_diffs_only = expectedOnly;
  entry.sample_diffs = rowDiffs.filter(d => d.totalDiffs > 0).slice(0, 3);
  const fail = entry.only_direct.length > 0 || entry.only_gateway.length > 0 || entry.rows_with_diffs > 0;
  entry.verdict = fail ? 'FAIL' : 'PASS';
  if (fail) anyFail = true;
  report.entities[entity] = entry;
}

const verdicts = Object.fromEntries(Object.entries(report.entities).map(([k, v]) => [k, v.verdict]));
report.verdict = anyFail ? 'FAIL' : 'PASS';
const outFile = `D:/DevinProjects/ccs-deploy-tip/.audit-work/readidentity/parity-report-${label}.json`;
fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ verdict: report.verdict, entities: verdicts, report: outFile }, null, 1));
process.exit(anyFail ? 1 : 0);
