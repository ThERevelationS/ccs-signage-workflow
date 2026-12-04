#!/usr/bin/env node
// E5-03 — adjudication verdict audit trail. Samples covered_elsewhere verdicts
// and re-checks their citations against the research corpus: are the cited
// evidence quotes real (verbatim-grounded in extraction output) or
// hallucinated? First-pass finding (2026-12-04): most citations are structural
// narrations ("KIPDA is a regional provider serving Knott County") rather than
// verbatim quotes — real-sounding facts the audit trail cannot machine-verify —
// plus a small malformed-JSON residue class where the adjudicator emitted raw
// JSON as a citation. Verdicts themselves look sound (the regional bodies named
// genuinely serve those counties); the gap is citation machine-checkability.
// Usage: node scripts/permitting-adjudication-audit.mjs [--sample 60]
import { readFileSync, writeFileSync } from 'node:fs';

const sampleN = process.argv.includes('--sample') ? Number(process.argv[process.argv.indexOf('--sample') + 1]) : 60;
const rowsOf = (x) => Array.isArray(x) ? x : (x.rows || Object.values(x).find((v) => Array.isArray(v)) || []);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const profiles = ['profiles-oh.json', 'profiles-ky.json'].flatMap((f) => rowsOf(JSON.parse(readFileSync('.audit-work/mirrors/' + f, 'utf8'))));
const corpus = [];
for (const p of profiles) for (const e of (p.office_research?.roles || [])) {
  const q = norm(e.responsibility_quote);
  if (q) corpus.push(q);
}

const rows = readFileSync('.audit-work/adjudication-results.jsonl', 'utf8').split('\n').filter(Boolean)
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const ce = rows.filter((r) => r.verdict?.verdict === 'covered_elsewhere');
const step = Math.max(1, Math.ceil(ce.length / sampleN));
const sample = ce.filter((_, i) => i % step === 0).slice(0, sampleN);

const stats = { sample: sample.length, grounded_verbatim: 0, ungrounded: 0, structural_narration: 0, malformed_json: 0, uncited: 0 };
const ungroundedEx = [], malformedEx = [];
for (const r of sample) {
  const quotes = Array.isArray(r.verdict?.evidence_quotes) ? r.verdict.evidence_quotes : [];
  if (!quotes.length) { stats.uncited++; continue; }
  for (const q0 of quotes.slice(0, 2)) {
    const raw = String(q0?.quote || q0 || '');
    const qs = norm(raw);
    if (!qs) { stats.uncited++; continue; }
    if (/^\s*[{[]|"(?:name|roles?|office)":/i.test(raw)) {
      stats.malformed_json++;
      if (malformedEx.length < 8) malformedEx.push({ jurisdiction: r.jurisdiction, citation: raw.slice(0, 90) });
      continue;
    }
    const hit = corpus.some((c) => qs.length >= 40 ? (c.includes(qs.slice(0, 40)) || qs.includes(c.slice(0, 40))) : c.includes(qs));
    if (hit) { stats.grounded_verbatim++; continue; }
    // not verbatim — is it a structural narration rather than a failed quote?
    if (/is a (?:regional|county|state|joint|shared) (?:provider|office|authority)|serving .+ count|not bbs|certified|performed by|covers? .+(?:township|village|city|county)/i.test(raw)) stats.structural_narration++;
    else {
      stats.ungrounded++;
      if (ungroundedEx.length < 8) ungroundedEx.push({ jurisdiction: r.jurisdiction, citation: raw.slice(0, 90) });
    }
  }
}

// malformed-JSON prevalence across the FULL results set, not just the sample
let malformedTotal = 0, citationTotal = 0;
for (const r of rows) {
  for (const q0 of (Array.isArray(r.verdict?.evidence_quotes) ? r.verdict.evidence_quotes : [])) {
    const raw = String(q0?.quote || q0 || '');
    if (!raw.trim()) continue;
    citationTotal++;
    if (/^\s*[{[]|"(?:name|roles?|office)":/i.test(raw)) malformedTotal++;
  }
}

const report = {
  at: new Date().toISOString(),
  corpus_quotes: corpus.length,
  sample_stats: stats,
  full_corpus_malformed: { malformed: malformedTotal, of_citations: citationTotal, share: citationTotal ? Math.round(1000 * malformedTotal / citationTotal) / 10 + '%' : '—' },
  ungrounded_examples: ungroundedEx,
  malformed_examples: malformedEx,
  note: 'structural narrations are real-sounding coverage facts that are not verbatim-verifiable against extraction output; the citation format does not separate verbatim quotes from structural facts, which is what makes the audit trail machine-unverifiable for the dominant citation class.',
};
writeFileSync('.audit-work/e5-03-adjudication-audit.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
