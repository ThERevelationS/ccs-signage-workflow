import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

const root = mkdtempSync(path.join(os.tmpdir(), 'permit-metrics-'));
const auditDir = path.join(root, 'audit');
const heartbeatDir = path.join(auditDir, 'heartbeats');
mkdirSync(path.join(auditDir, 'mirrors'), { recursive: true });
mkdirSync(path.join(auditDir, 'audit-state'), { recursive: true });
mkdirSync(heartbeatDir, { recursive: true });
const eventsFile = path.join(root, 'events.jsonl');
writeFileSync(eventsFile, '');
writeFileSync(path.join(auditDir, 'verification-ledger.json'), JSON.stringify({
  at: new Date().toISOString(), offices: { needs_verification: 4, needs_recheck: 2, needs_review: 30 },
  promotions: { last_hour: 1, last_24h: 2, events_last_24h: 2, by_day: [{ day: '2026-12-06', offices: 1, events: 1 }, { day: '2026-12-07', offices: 1, events: 1 }] },
}));
writeFileSync(path.join(auditDir, 'research-outcomes.jsonl'), [
  { at: Date.now() - 1000, outcome_id: 'one', evidence_found: true },
  { at: Date.now() - 2000, outcome_id: 'two', evidence_found: false },
].map((row) => JSON.stringify(row)).join('\n') + '\n');
writeFileSync(path.join(auditDir, 'mirrors', 'localities.json'), JSON.stringify({ rows: [{ state: 'OH', name: 'Example', offices: [] }] }));

const worker = new Worker(new URL('./lib/controller-metrics-worker.mjs', import.meta.url), {
  workerData: { auditDir, eventsFile, heartbeatDir, workerNames: [], sampleRss: false },
});
let exited = false;
worker.on('exit', () => { exited = true; });

try {
  const metrics = await Promise.race([
    new Promise((resolve) => worker.once('message', resolve)),
    new Promise((_, reject) => setTimeout(() => reject(new Error('metrics worker did not publish')), 5000)),
  ]);
  assert.equal(metrics.coverageCounts['US-OH'].jurisdictions, 1);
  assert.equal(metrics.pipelineDemand.verify_backlog, 6);
  assert.equal(metrics.pipelineDemand.verification_probe_source, 'ledger');
  assert.deepEqual(metrics.verificationProgress.promotions.by_day, [{ day: '2026-12-06', offices: 1, events: 1 }, { day: '2026-12-07', offices: 1, events: 1 }]);
  assert.equal(metrics.pipelineDemand.research_evidence_last_hour, 1);
  assert.equal(metrics.pipelineDemand.research_outcomes_last_hour, 2);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  assert.equal(exited, false, 'metrics worker should stay alive for periodic refreshes');
  await worker.terminate();
  console.log('PASS controller-metrics-worker');
} finally {
  if (!exited) await worker.terminate();
  rmSync(root, { recursive: true, force: true });
}
