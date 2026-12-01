import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { RestartableWorker } from './lib/restartable-worker.mjs';

let readyCount = 0;
let firstReady;
let secondReady;
const first = new Promise((resolve) => { firstReady = resolve; });
const second = new Promise((resolve) => { secondReady = resolve; });
const workerCode = "const { parentPort } = require('node:worker_threads'); parentPort.on('message', () => {}); parentPort.postMessage('ready');";
const manager = new RestartableWorker(
  () => new Worker(workerCode, { eval: true }),
  {
    restartDelaysMs: [20, 50, 100],
    healthyAfterMs: 10000,
    onMessage: (message) => {
      if (message !== 'ready') return;
      readyCount++;
      if (readyCount === 1) firstReady();
      if (readyCount === 2) secondReady();
    },
  },
);

try {
  await Promise.race([first, new Promise((_, reject) => setTimeout(() => reject(new Error('first worker did not start')), 3000))]);
  const firstWorker = manager.worker;
  await firstWorker.terminate();
  await Promise.race([second, new Promise((_, reject) => setTimeout(() => reject(new Error('worker did not respawn')), 3000))]);
  assert.equal(readyCount, 2);
  assert.notEqual(manager.worker, firstWorker);
  console.log('PASS restartable-worker');
} finally {
  await manager.stop();
}
