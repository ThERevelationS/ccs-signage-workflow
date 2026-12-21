import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const tests = process.argv.slice(2);
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}.mjs`], { timeout: 420000 }, (err, stdout, stderr) => {
    const out = (stdout || '') + '\n' + (stderr || '');
    writeFileSync(`.audit-work/batch-results/${name}.txt`, out);
    resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
  });
});
import { mkdirSync } from 'node:fs';
mkdirSync('.audit-work/batch-results', { recursive: true });
// 2 at a time
const results = [];
for (let i = 0; i < tests.length; i += 2) {
  const chunk = tests.slice(i, i + 2);
  results.push(...await Promise.all(chunk.map(run)));
  results.slice(-chunk.length).forEach(r => console.log(r));
}
console.log('BATCH-DONE ' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
