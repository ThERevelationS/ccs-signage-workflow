// Reruns every still-red suite after the CRLF batch; writes fresh verdicts.
import { writeFileSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const green = new Set([
 'validate-sales-uncertain-general-save.mjs','validate-sales-follow-up-save-recovery.mjs',
 'validate-sales-uncertain-workspace-transition.mjs','validate-sales-archive-offpage-recovery.mjs',
 'validate-sales-uncertain-reload-fence.mjs','validate-order-save-and-sync.mjs',
 'validate-ui-motion-foundation.mjs','validate-sales-dialog-workspace-isolation.mjs',
 'validate-sales-estimator-import-activity.mjs','validate-sales-filter-detail-isolation.mjs',
 'validate-sales-filter-editor-mobile.mjs','validate-sales-activity-timestamp-guard.mjs',
 'validate-order-request-types.mjs','validate-fleet-work-order-focus.mjs',
 'validate-order-import-ambiguous-matching.mjs','validate-sales-admin-pending-audit-review.mjs',
 'validate-sales-field-history-stage-timing.mjs','validate-sales-follow-up-completion-concurrency.mjs',
 'validate-sales-history-concurrent-pagination.mjs','validate-sales-history-finalization-retry.mjs',
 'validate-sales-history-long-lived-pending.mjs','validate-sales-opportunity-committed-history.mjs',
 'validate-sales-opportunity-history-pagination.mjs',
]);
const suites = JSON.parse(readFileSync('.audit-work/vsweep-summary.json', 'utf8')).failures
  .filter(f => !green.has(f) && !['validate-entity-values.mjs'].includes(f));
const results = {};
let idx = 0;
async function runOne(name) {
  return new Promise((resolve) => {
    const child = spawn('node', [`scripts/${name}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ name, pass: false, sig: 'TIMEOUT' }); }, 180000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) { resolve({ name, pass: true, sig: 'PASS' }); return; }
      const lines = out.split('\n').map(l => l.trim()).filter(Boolean);
      const errLine = lines.find(l => /^(AssertionError|ReferenceError|TypeError|SyntaxError|Error)/.test(l)) || lines.find(l => l.startsWith('FAIL')) || '';
      resolve({ name, pass: false, sig: errLine.slice(0, 120) });
    });
    child.on('error', () => { clearTimeout(timer); resolve({ name, pass: false, sig: 'SPAWNERR' }); });
  });
}
async function worker() {
  while (idx < suites.length) {
    const mine = suites[idx++];
    const r = await runOne(mine);
    results[mine] = r;
    writeFileSync('.audit-work/resweep-results.json', JSON.stringify(results, null, 1));
    console.log(`${Object.keys(results).length}/${suites.length} ${r.pass ? 'PASS' : 'fail'} ${mine.replace('validate-','').replace('.mjs','')}`);
  }
}
await Promise.all([worker(), worker(), worker()]);
const passed = Object.values(results).filter(r => r.pass).length;
console.log(`RESWEEP DONE pass=${passed} fail=${suites.length - passed}`);
