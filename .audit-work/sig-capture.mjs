// Captures the failure signature (error type + first message line + location)
// for each red suite, 3-way parallel. Static/vm suites dominate this set.
import { writeFileSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const suites = JSON.parse(readFileSync('.audit-work/vsweep-summary.json', 'utf8')).failures
  .filter(f => !['validate-fleet-work-order-focus.mjs', 'validate-entity-values.mjs'].includes(f));
const results = {};
let idx = 0;
async function runOne(name) {
  return new Promise((resolve) => {
    const child = spawn('node', [`scripts/${name}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ name, sig: 'TIMEOUT', detail: '' }); }, 180000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) { resolve({ name, sig: 'NOW-PASSES', detail: '' }); return; }
      const lines = out.split('\n').map(l => l.trim()).filter(Boolean);
      const errLine = lines.find(l => /^(AssertionError|ReferenceError|TypeError|SyntaxError|Error)/.test(l)) || '';
      const atLine = lines.find(l => l.startsWith('at file')) || '';
      const errType = (errLine.match(/^(\w+)/) || ['?', 'unknown'])[1];
      const msg = errLine.replace(/^\w+(\s*\[[^\]]*\])?:?\s*/, '').slice(0, 130);
      resolve({ name, sig: errType, detail: msg, at: atLine.replace(/.*scripts\//, '').slice(0, 60) });
    });
    child.on('error', (e) => { clearTimeout(timer); resolve({ name, sig: 'SPAWNERR', detail: e.message }); });
  });
}
async function worker() {
  while (idx < suites.length) {
    const mine = suites[idx++];
    const r = await runOne(mine);
    results[mine] = r;
    writeFileSync('.audit-work/sig-results.json', JSON.stringify(results, null, 1));
    console.log(`${Object.keys(results).length}/${suites.length} ${r.sig} ${mine}`);
  }
}
await Promise.all([worker(), worker(), worker()]);
console.log('SIG CAPTURE DONE');
