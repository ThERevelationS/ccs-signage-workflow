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
  // Parallel scan pool — the work is I/O-bound crawling plus PDF child
  // processes, so concurrency is nearly free and the machine has idle cores.
  // State mutation stays in the single-threaded main flow (no races), and
  // host-pace.mjs already serializes same-host requests fleet-wide.
  const CONCURRENCY = Number(process.env.COVERAGE_SCAN_CONCURRENCY || 10);
  const seen = new Set();
  const until = Date.now() + 240000;
  const queue = [];
  for (const job of due) {
    if (queue.length >= 150) break;
    if (seen.has(job.row.locality_id)) continue;
    seen.add(job.row.locality_id);
    queue.push(job);
  }
  let cursor = 0, completed = 0;
  const scanOne = async (job) => {
    const r = job.row;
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
    completed += 1;
    saveAtomic(`${coverageDir}/progress.json`, JSON.stringify({ at: Date.now(), jurisdiction: r.jurisdiction,
      state: r.state, role: r.role, missing: job.missing, checked: completed, active: cursor - completed }));
  };
  const runners = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (cursor < queue.length) {
      if (!enabled() || Date.now() >= until) return;
      const job = queue[cursor++];
      if (!job) return;
      await scanOne(job);
    }
  });
  await Promise.all(runners);
  saveAtomic(`${coverageDir}/progress.json`, JSON.stringify({ at: Date.now(), checked: completed }));
}

mkdirSync(coverageDir, { recursive: true });
if (isMainThread) {
  await cycle(true);
} else {
  while (true) {
    try { await cycle(false); } catch (err) { console.error('Coverage:', err.message); }
    await sleep(15000);
  }
}
