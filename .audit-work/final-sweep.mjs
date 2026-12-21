// Final re-verification of the originally-failing 99 suites, concurrency 4.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readFileSync('.audit-work/true-fails.txt', 'utf8').trim().split('\n');
mkdirSync('.audit-work/final-results', { recursive: true });
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}.mjs`], { timeout: 360000 }, (err, stdout, stderr) => {
    writeFileSync(`.audit-work/final-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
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
    console.log(r);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync('.audit-work/final-verdicts.txt', results.sort().join('\n') + '\n');
console.log('FINAL-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
