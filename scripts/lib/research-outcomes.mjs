// Structured research outcome ledger. gap_target_done events are good for the
// activity feed, but hit-rate measurement needs stable machine fields — boost
// vs generic, evidence found, and whether a SWE extraction fallback is still
// pending. The extractor appends a later record with the same outcome_id when
// its answer lands; collapseOutcomes keeps the final phase per outcome.
import { appendFileSync } from 'node:fs';

export const RESEARCH_OUTCOME_FILE = '.audit-work/research-outcomes.jsonl';

export function newOutcomeId() {
  return `ro-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function appendResearchOutcome(rec) {
  try { appendFileSync(RESEARCH_OUTCOME_FILE, JSON.stringify({ at: Date.now(), ...rec }) + '\n'); return true; } catch { return false; }
}

export function collapseOutcomes(rows) {
  const byKey = new Map();
  for (const r of rows || []) {
    if (!r) continue;
    const key = r.outcome_id || `legacy-${r.boost_id || ''}-${r.locality_id || ''}-${r.at || 0}`;
    const prev = byKey.get(key);
    if (!prev || Number(r.at || 0) >= Number(prev.at || 0)) byKey.set(key, r);
  }
  return [...byKey.values()];
}

export function summarizeOutcomes(rows, since = 0) {
  const final = collapseOutcomes(rows).filter((r) => Number(r.at || 0) >= since);
  const stat = (pred) => {
    const xs = final.filter(pred);
    const pending = xs.filter((r) => r.pending_extract).length;
    const done = xs.filter((r) => !r.pending_extract);
    const hits = done.filter((r) => r.evidence_found).length;
    return { passes: xs.length, completed: done.length, hits, pending_extract: pending, hit_rate: done.length ? hits / done.length : null };
  };
  return {
    boost: stat((r) => r.boost),
    generic: stat((r) => !r.boost),
    all: stat(() => true),
  };
}
