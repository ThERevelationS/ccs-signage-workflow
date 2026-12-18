// Post-quota verification batch orchestrator. Runs each step as a child process
// from the repo root, halts on the first FAIL. ~30-45 min end to end.
// node .audit-work/live-x5-full/post-quota/run-all.cjs [--approve-x7]
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const PQ = __dirname;
const X5 = path.join(PQ, '..');
const approveX7 = process.argv.includes('--approve-x7');

const steps = [
  ['precheck', 'precheck.mjs', [path.join(PQ, 'precheck.mjs')]],
  ['channel-probe', 'chanprobe.mjs', [path.join(X5, 'chanprobe.mjs')]],
  ['channel-e2e', 'x501mod.cjs', [path.join(X5, 'x501mod.cjs'), 'chanpq', path.join(X5, 'desc-channel.txt')]],
  ['maintenance-e2e', 'x501mod.cjs', [path.join(X5, 'x501mod.cjs'), 'mntpq', path.join(X5, 'desc-maintenance.txt')]],
  ['draft-recovery', 'v4-draft-recovery.cjs', [path.join(PQ, 'v4-draft-recovery.cjs')]],
  ['answer-loop', 'v5-answer-loop.cjs', [path.join(PQ, 'v5-answer-loop.cjs')]],
  ['x7-bagged', 'v6-x7-bagged.cjs', [path.join(PQ, 'v6-x7-bagged.cjs'), ...(approveX7 ? ['--approve'] : [])]],
];

const results = [];
for (const [name, script, args] of steps) {
  console.log(`\n=== ${name} (${script}) ===`);
  const r = spawnSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: process.cwd(), timeout: 20 * 60 * 1000 });
  const stdout = String(r.stdout || ''), stderr = String(r.stderr || '');
  const tail = stdout.trim().split('\n').slice(-3).join('\n');
  if (tail) console.log(tail);
  if (stderr.trim()) console.log('stderr:', stderr.trim().slice(-300));
  const failed = r.status !== 0;
  results.push({ name, pass: !failed });
  if (failed) {
    console.log(`\n${name} FAILED — halting batch. Fix forward, then re-run.`);
    break;
  }
}
console.log('\n=== batch summary ===');
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
const failedCount = results.filter((r) => !r.pass).length;
console.log(failedCount ? `${failedCount} step(s) failed` : `all ${results.length} steps passed`);
process.exitCode = failedCount ? 1 : 0;
