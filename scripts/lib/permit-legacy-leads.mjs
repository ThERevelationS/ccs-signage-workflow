import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { coverageDir, saveAtomic } from './permit-evidence-history.mjs';

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const identity = (id, office, role) => JSON.stringify([id, norm(office), role]);

// Older session logs have answers, not fetched pages or guard outcomes.
// Retain them as untrusted leads, including unmatched rows for later review.
export function importLegacy(dir = '.audit-work/devin-llm-archive') {
  const unique = new Map();
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.jsonl')) continue;
    for (const line of readFileSync(`${dir}/${name}`, 'utf8').split('\n')) {
      if (!line.includes('loc-')) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (row.kind !== 'output' || !row.unit?.startsWith('loc-') || !Array.isArray(row.output?.answers)) continue;
      for (const a of row.output.answers) {
        if (!a || !norm(a.office_name) || !a.role || !/^https?:\/\//i.test(a.source_url)) continue;
        const id = row.unit.slice(4);
        const k = JSON.stringify([id, a]);
        if (Number.isSafeInteger(row.t) && row.t <= Date.now() && (unique.get(k)?.at || 0) < row.t) {
          unique.set(k, { ...a, at: row.t, locality_id: id });
        }
      }
    }
  }
  const leads = [...unique.values()].sort((a, b) => b.at - a.at);
  saveAtomic(`${coverageDir}/legacy.json.gz`, gzipSync(JSON.stringify(leads)));
  return leads;
}

export function attachLegacy(rows, leads) {
  const index = new Map();
  for (const r of rows) {
    for (const role of r.role.split('; ')) {
      const k = identity(r.locality_id, r.office, role);
      index.set(k, index.has(k) ? null : r);
    }
  }
  for (const a of leads) {
    const r = index.get(identity(a.locality_id, a.office_name, a.role));
    if (!r || r.historical_url || (r.research_url === a.source_url && norm(r.research_quote) === norm(a.quote))) continue;
    r.historical_url = a.source_url;
    r.historical_at = new Date(a.at).toISOString();
    r.historical_excerpt = String(a.quote || '').slice(0, 500);
    r.historical_contact = [a.phone, a.email, a.address].filter(Boolean).join(' / ');
  }
}
