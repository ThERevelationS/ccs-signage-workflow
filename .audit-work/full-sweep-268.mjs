// Definitive full sweep: every scripts/validate-*.mjs except the live-data audit.
import { execFile } from 'node:child_process';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readdirSync('scripts').filter(f => f.startsWith('validate-') && f.endsWith('.mjs') && f !== 'validate-entity-values.mjs');
mkdirSync('.audit-work/full-results', { recursive: true });
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}`], { timeout: 360000 }, (err, stdout, stderr) => {
    writeFileSync(`.audit-work/full-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
    resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
  });
});
const results = [];
let idx = 0;
async function worker() {
  while (idx < names.length) {
    const name = names[idx++];
    const r = await run(name);
    results.push(r);
    if (results.length % 20 === 0) console.log('progress ' + results.length + '/' + names.length);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync('.audit-work/full-verdicts.txt', results.sort().join('\n') + '\n');
console.log('FULL-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
