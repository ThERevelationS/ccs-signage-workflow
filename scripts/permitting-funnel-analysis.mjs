#!/usr/bin/env node
// E2-03 — research funnel analysis. Measures conversion per stage over the
// events stream(s): gap targets → research completions → pages crawled →
// role-evidence extracted → extraction outputs → judge verdicts → promotions.
// The worst conversion stage is the throughput bottleneck.
// Usage: node scripts/permitting-funnel-analysis.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const files = ['.live-events-prev.jsonl', '.live-events.jsonl'].filter(existsSync);
const funnel = {
  gap_targets: 0,
  gap_targets_done: 0,
  office_research_done: 0,
  research_ok: 0,
  research_no_evidence: 0,
  pages_crawled: 0,
  permit_pdfs: 0,
  role_evidence_new: 0,
  roles_found_num: 0,
  roles_found_den: 0,
  extract_feeds: 0,
  extract_units_offices: 0,
  devin_batches: 0,
  devin_outputs: 0,
  devin_outputs_expected: 0,
  devin_rate_limited: 0,
  judge_answered: 0,
  judge_yes: 0,
  judge_no: 0,
  judge_unclear: 0,
  audit_findings: 0,
  audit_actions: 0,
  verify_passes: 0,
  verify_scanned: 0,
  verify_promoted: 0,
  verify_gapped: 0,
  verify_wrote: 0,
};
let first = Infinity, last = 0;

for (const f of files) {
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (typeof e.t === 'number') { first = Math.min(first, e.t); last = Math.max(last, e.t); }
    const d = String(e.detail || '');
    switch (e.stage) {
      case 'gap_target': funnel.gap_targets++; break;
      case 'gap_target_done': {
        funnel.gap_targets_done++;
        if (/no_evidence/.test(d)) funnel.research_no_evidence++;
        break;
      }
      case 'office_res_done': {
        funnel.office_research_done++;
        if (e.ok !== false) funnel.research_ok++;
        const m = d.match(/(\d+)\/(\d+) roles \(\+(\d+) new\)/);
        if (m) { funnel.roles_found_num += +m[1]; funnel.roles_found_den += +m[2]; funnel.role_evidence_new += +m[3]; }
        break;
      }
      case 'office_res_step': {
        const m = d.match(/crawled (\d+) page\(s\)(?: · (\d+) permit PDF\(s\))?/);
        if (m) { funnel.pages_crawled += +m[1]; funnel.permit_pdfs += +(m[2] || 0); }
        break;
      }
      case 'ai_extract_feed': {
        funnel.extract_feeds++;
        const m = d.match(/\((\d+) office\(s\),/);
        if (m) funnel.extract_units_offices += +m[1];
        break;
      }
      case 'devin_batch_done': {
        funnel.devin_batches++;
        const m = d.match(/(\d+)\/(\d+) outputs/);
        if (m) { funnel.devin_outputs += +m[1]; funnel.devin_outputs_expected += +m[2]; }
        break;
      }
      case 'devin_rate_limited': funnel.devin_rate_limited++; break;
      case 'ai_judge_answered': {
        funnel.judge_answered++;
        if (/\byes\b/i.test(d)) funnel.judge_yes++;
        else if (/\bno\b/i.test(d)) funnel.judge_no++;
        else if (/unclear/i.test(d)) funnel.judge_unclear++;
        break;
      }
      case 'ai_audit_finding': funnel.audit_findings++; break;
      case 'ai_audit_action': funnel.audit_actions++; break;
      case 'auth_verify_done': {
        funnel.verify_passes++;
        const m = d.match(/scanned (\d+) offices · promoted (\d+) · cascaded \d+ offices\/(\d+) roles · gapped (\d+) · wrote (\d+)/);
        if (m) {
          funnel.verify_scanned += +m[1];
          funnel.verify_promoted += +m[2];
          funnel.verify_gapped += +m[4];
          funnel.verify_wrote += +m[5];
        }
        break;
      }
    }
  }
}

const hours = (last - first) / 3600e3;
const rate = (n) => Math.round((n / hours) * 10) / 10;
const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');

const report = {
  at: new Date().toISOString(),
  window: { from: new Date(first).toISOString(), to: new Date(last).toISOString(), hours: Math.round(hours * 10) / 10 },
  volumes: funnel,
  per_hour: Object.fromEntries(Object.entries(funnel).map(([k, v]) => [k, rate(v)])),
  conversions: {
    research_completion_per_target: pct(funnel.gap_targets_done, funnel.gap_targets),
    no_evidence_share_of_completions: pct(funnel.research_no_evidence, funnel.gap_targets_done),
    roles_covered_per_research: pct(funnel.roles_found_num, funnel.roles_found_den),
    new_evidence_per_completion: funnel.gap_targets_done ? Math.round((funnel.role_evidence_new / funnel.gap_targets_done) * 100) / 100 : null,
    extraction_yield_per_batch: pct(funnel.devin_outputs, funnel.devin_outputs_expected),
    promotions_per_scanned: pct(funnel.verify_promoted, funnel.verify_scanned),
    promotions_per_hour: rate(funnel.verify_promoted),
  },
};
writeFileSync('.audit-work/e2-03-funnel.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
