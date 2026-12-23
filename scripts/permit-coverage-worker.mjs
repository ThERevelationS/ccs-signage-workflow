import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { isMainThread } from 'node:worker_threads';
import { gzipSync, gunzipSync } from 'node:zlib';
import { attachLegacy, importLegacy } from './lib/permit-legacy-leads.mjs';
import { coverageDir, saveAtomic } from './lib/permit-evidence-history.mjs';
import { researchDirectory, writeResearchDirectory } from './lib/permit-research-layers.mjs';
import { buildCoverage } from './lib/permit-coverage.mjs';
import { researchFields } from './lib/permit-field-research.mjs';
import { replayBatch, trackWork } from './lib/permit-productivity.mjs';
import { exportResearchData } from './export-permit-research-data.mjs';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const stateFile = `${coverageDir}/state.json`;
const mirror = (name) => {
  const { rows } = read(`.audit-work/mirrors/${name}.json`);
  if (!Array.isArray(rows)) throw new Error(`Missing mirror: ${name}`);
  return rows;
};
const enabled = () => {
  const c = read('.audit-work/server-control.json');
  return c.state === 'running' && c.verification === true && !c.guard_paused?.length;
};

// One dashboard-owned worker; it never calls Base44, writes the outbox, or
// consumes AI sessions. All downloaded suggestions remain local leads.
async function cycle(once) {
  const state = existsSync(stateFile) ? read(stateFile) : { checks: {}, history: {} };
  const profiles = new Map(['oh', 'ky'].flatMap((s) => mirror(`profiles-${s}.slim`)).map((p) => [p.id, p]));
  const directory = researchDirectory(mirror('localities'), profiles);
  const legacyFile = `${coverageDir}/legacy.json.gz`;
  const legacy = existsSync(legacyFile) ? JSON.parse(gunzipSync(readFileSync(legacyFile))) : importLegacy();
  attachLegacy(directory.rows, legacy);
  const { due, ...summary } = buildCoverage(directory.rows, mirror('permit-lines'), state);
  summary.historical = directory.rows.filter((r) => r.historical_url).length;
  summary.replay = replayBatch(state, directory.rows);
  summary.productivity = state.productivity;
  const at = new Date().toISOString();
  saveAtomic(stateFile, JSON.stringify(state));
  saveAtomic(`${coverageDir}/snapshot.json.gz`, gzipSync(JSON.stringify({
    at, ...summary, due: due.length, counts: directory.counts, rows: directory.rows,
  })));
  writeResearchDirectory(directory, `${coverageDir}/coverage.csv`);
  // Keep the app's bundled data fresh — the deploy pipeline picks up whatever
  // is current in public/permitting-data/ at build time. Cheap local write.
  try { exportResearchData(); } catch (err) { console.warn('export:', err.message); }
  if (once) {
    console.log({ at, ...summary, due: due.length, counts: directory.counts });
    return;
  }
  const seen = new Set();
  const until = Date.now() + 240000;
  for (const job of due) {
    if (seen.size >= 20 || Date.now() >= until) break;
    const r = job.row;
    if (seen.has(r.locality_id)) continue;
    if (!enabled()) break;
    seen.add(r.locality_id);
    saveAtomic(`${coverageDir}/progress.json`, JSON.stringify({ at: Date.now(), jurisdiction: r.jurisdiction,
      state: r.state, role: r.role, missing: job.missing, checked: seen.size - 1 }));
    const start = Date.now();
    let result;
    try { result = await researchFields(job); }
    catch (err) { result = { result: 'Retry: site check failed', broken: true, leads: {} }; console.warn(err.message); }
    const checked = Date.now();
    const record = { at: checked, elapsed_ms: checked - start, id: r.coverage_id, locality_id: r.locality_id, office_id: r.office_id,
      role: r.role, missing: job.missing, signal: job.signal, ...result };
    appendFileSync(`${coverageDir}/field-history.jsonl`, JSON.stringify(record) + '\n');
    const previous = state.checks[r.coverage_id];
    trackWork(state, result, previous, checked - start);
    state.checks[r.coverage_id] = { at: checked, signal: job.signal, result: result.result,
      readiness_version: 2, readiness: result.readiness || previous?.readiness,
      broken: Boolean(result.broken), leads: { ...previous?.leads, ...result.leads } };
    saveAtomic(stateFile, JSON.stringify(state));
    await sleep(1000);
  }
  saveAtomic(`${coverageDir}/progress.json`, JSON.stringify({ at: Date.now(), checked: seen.size }));
}

mkdirSync(coverageDir, { recursive: true });
if (isMainThread) {
  await cycle(true);
} else {
  while (true) {
    try { await cycle(false); } catch (err) { console.error('Coverage:', err.message); }
    await sleep(60000);
  }
}
