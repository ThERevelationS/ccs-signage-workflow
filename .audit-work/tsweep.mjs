// Bulk sweep of the plain (isolated) test-* suites, concurrency 5.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = JSON.parse(readFileSync('.audit-work/test-plain-list.json', 'utf8'));
mkdirSync('.audit-work/tresults', { recursive: true });
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}`], { timeout: 300000 }, (err, stdout, stderr) => {
    writeFileSync(`.audit-work/tresults/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
    resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
  });
});
const results = [];
let idx = 0;
async function worker() {
  while (idx < names.length) {
    const name = names[idx++];
    results.push(await run(name));
    if (results.length % 40 === 0) console.log('progress ' + results.length + '/' + names.length);
  }
}
await Promise.all(Array.from({ length: 5 }, worker));
writeFileSync('.audit-work/tverdicts.txt', results.sort().join('\n') + '\n');
console.log('TSWEEP-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
