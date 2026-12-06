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
}));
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
  await new Promise((resolve) => setTimeout(resolve, 2500));
  assert.equal(exited, false, 'metrics worker should stay alive for periodic refreshes');
  await worker.terminate();
  console.log('PASS controller-metrics-worker');
} finally {
  if (!exited) await worker.terminate();
  rmSync(root, { recursive: true, force: true });
}
