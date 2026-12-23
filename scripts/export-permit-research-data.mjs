// Export permitting research intelligence as static data files for the app.
//
// The fleet's source of truth is .audit-work/permit-coverage/. This script
// derives a slim, app-ready export: structured intelligence only — no raw
// page text, no PDF bytes, no local paths. Documents link to the
// jurisdiction's own source URL so staff always reach the current version.
//
// Output (public/permitting-data/):
//   index.json      — tiny manifest with freshness timestamp + counts
//   coverage.json   — plaintext rows (committed; git delta-compresses well)
//   coverage.json.gz — same data gzipped for fast browser fetch (gitignored)
//
// Size discipline matters: Base44 deploy archives cap near 50MB and this data
// ships inside every build. Quotes are capped; if the gzip ever balloons the
// right fix is slimmer data, never raw evidence.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const SNAP = '.audit-work/permit-coverage/snapshot.json.gz';
const OUT_DIR = 'public/permitting-data';
const QUOTE_CAP = 220;

const cap = (s, n = QUOTE_CAP) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const slimDoc = (d) => d && ({
  kind: d.kind, title: cap(d.title, 120), url: d.url, source: d.source,
  status: d.status, revision: d.revision || null, format: d.format || null,
  discovered: d.discovered || null,
});

const slimFee = (f) => f && ({
  quote: cap(f.quote), category: f.category || null,
  rate: f.rate ?? null, unit: f.unit || null,
  min: f.min ?? null, max: f.max ?? null,
  url: f.url || null,
});

const slimChecklist = (c) => c && ({
  item: cap(c.item || c.quote, 160), classification: c.classification || null,
  quote: cap(c.quote), url: c.url || null,
});

const slimRule = (r) => r && ({
  rule: r.rule, type: r.type, value: r.value ?? null, unit: r.unit || null,
  detail: r.detail || null, quote: cap(r.quote), url: r.url || null,
});

const slimRow = (r) => {
  const out = {
    cid: r.coverage_id, jur: r.jurisdiction, st: r.state, co: r.county || '',
    off: r.office || '', role: r.role || '', layer: r.layer,
    step: r.next_step || '', phone: r.phone || '', email: r.email || '',
    web: r.website || '', addr: r.address || '',
    comp: r.completeness ?? null, conf: r.authority_confidence ?? null,
    missing: r.missing || [],
    jsite: r.jurisdiction_site || '', psite: r.permit_site || '',
    rurl: r.research_url || '', rq: cap(r.research_quote),
  };
  if (r.active_project) out.ap = 1;
  if (r.ccs_successes) {
    out.ccs = { n: r.ccs_successes, last: r.ccs_last || null, paid: r.ccs_paid ?? null, days: r.ccs_days ?? null, method: r.ccs_method || '' };
  }
  if (r.last_check) out.lc = r.last_check;
  if (r.next_check) out.nc = r.next_check;
  const rd = r.readiness;
  if (rd) {
    const slim = {};
    if (rd.documents?.length) slim.docs = rd.documents.map(slimDoc).filter(Boolean);
    if (rd.fees?.length) slim.fees = rd.fees.map(slimFee).filter(Boolean);
    if (rd.checklist?.length) slim.chk = rd.checklist.map(slimChecklist).filter(Boolean);
    if (rd.rules?.length) slim.rules = rd.rules.map(slimRule).filter(Boolean);
    if (Object.keys(slim).length) out.rd = slim;
  }
  return out;
};

export function exportResearchData({ snapshotPath = SNAP, outDir = OUT_DIR } = {}) {
  const snap = JSON.parse(gunzipSync(readFileSync(snapshotPath)).toString('utf8'));
  const rows = snap.rows.map(slimRow);
  const payload = {
    generated: snap.at || Date.now(),
    jurisdictions: snap.jurisdictions,
    totals: snap.totals || {},
    rows,
  };
  const json = JSON.stringify(payload);
  mkdirSync(outDir, { recursive: true });
  // Deploy asset is the gzip only — plaintext would waste 12MB of the 50MB
  // deploy cap for zero benefit. Both files are gitignored build artifacts;
  // .audit-work is the source of truth, so committing derived data nightly
  // would only bloat the repository.
  writeFileSync(`${outDir}/coverage.json.gz`, gzipSync(json, { level: 9 }));
  const index = {
    generated: payload.generated,
    rows: rows.length,
    jurisdictions: snap.jurisdictions,
    withDocuments: rows.filter((r) => r.rd?.docs).length,
    withFees: rows.filter((r) => r.rd?.fees).length,
    withChecklist: rows.filter((r) => r.rd?.chk).length,
    withRules: rows.filter((r) => r.rd?.rules).length,
  };
  writeFileSync(`${outDir}/index.json`, JSON.stringify(index, null, 1));
  return {
    ...index,
    rawMB: +(json.length / 1e6).toFixed(2),
    gzKB: Math.round(gzipSync(json, { level: 9 }).length / 1024),
  };
}

if (process.argv[1]?.endsWith('export-permit-research-data.mjs')) {
  console.log(JSON.stringify(exportResearchData(), null, 1));
}
