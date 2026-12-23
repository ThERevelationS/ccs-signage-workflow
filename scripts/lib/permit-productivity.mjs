import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { coverageDir, fingerprint, replayExtraction } from './permit-evidence-history.mjs';
import { analyzeReadiness } from './permit-readiness.mjs';

const rules = fingerprint(['./ai-extract-guard.mjs', './evidence-shape.mjs', './office-name-clean.mjs', './permit-readiness.mjs']
  .map(f => readFileSync(new URL(f, import.meta.url), 'utf8')));

// Replay is local and non-authoritative. Index exact office/role identities,
// not shared provider names or URLs, before attaching archived passages.
export function replayBatch(state, rows, root = coverageDir) {
  const dir = `${root}/extractions`;
  if (!existsSync(dir)) return;
  const files = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.json.gz'));
  if (state.replay?.rules !== rules) state.replay = { rules, done: {}, results: {}, ms: 0 };
  const index = state.replay;
  const start = Date.now();
  let processed = 0;
  for (const file of files) {
    if (index.done[file]) continue;
    if (processed++ >= 40) break;
    try {
      const { record, rescored } = replayExtraction(`${dir}/${file}`);
      const { meta } = record;
      const at = Date.parse(record.recorded_at);
      for (const office of meta.offices || []) {
        if (!office.office_id || !office.name) continue;
        for (const role of office.roles_missing || []) {
          const id = fingerprint([meta.locality_id, office.office_id, office.name, role, false]);
          const pages = meta.pages.map(p => ({ url: p.url, text: p.full_text || p.text, at }));
          const { fees, checklist } = analyzeReadiness({ role }, pages);
          const accepted = rescored.accepted.filter(a => a.role === role && a.office_name === office.name);
          if (!fees.length && !checklist.length && !accepted.length) continue;
          const prior = index.results[id];
          if (!prior || at > prior.at) index.results[id] = { at, fees, checklist,
            passages: accepted.map(a => ({ quote: a.quote, url: a.source_url })) };
        }
      }
      index.done[file] = { accepted: rescored.accepted.length, changed: JSON.stringify(record.accepted) !== JSON.stringify(rescored.accepted) };
    } catch (e) { console.warn('Cannot replay', file, e.message); }
  }
  index.ms += Date.now() - start;
  for (const row of rows) row.replayed = index.results[row.coverage_id];
  return { files: files.length, processed: Object.keys(index.done).length,
    changed: Object.values(index.done).filter(v => v.changed).length, ms: index.ms };
}

export function trackWork(state, result, previous, elapsed) {
  const stats = state.productivity ??= { checks: 0, ms: 0, requests: 0, reused: 0, bytes: 0,
    leads: 0, documents: 0, fees: 0, requirements: 0, failures: 0 };
  stats.checks++;
  stats.ms += elapsed;
  if (result.broken) stats.failures++;
  for (const key of ['requests', 'reused', 'bytes']) stats[key] += result.stats?.[key] || 0;
  stats.leads += Object.keys(result.leads).filter(k => !previous?.leads?.[k]).length;
  for (const [k, field] of [['documents','documents'], ['fees','fees'], ['requirements','checklist']]) {
    const old = new Set((previous?.readiness?.[field] || []).map(i => fingerprint([i.url, i.hash, i.quote, i.name])));
    for (const i of result.readiness?.[field] || []) if (!old.has(fingerprint([i.url, i.hash, i.quote, i.name]))) stats[k]++;
  }
  return stats;
}
