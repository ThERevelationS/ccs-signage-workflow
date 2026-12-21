// Serial sweep of the tagged suites — most tags are false positives.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readFileSync('.audit-work/tagged-list.txt', 'utf8').trim().split('\n').map(l => l.split(' ')[0]);
mkdirSync('.audit-work/tagged-results', { recursive: true });
const results = [];
for (const name of names) {
  const r = await new Promise((resolve) => {
    execFile('node', [`scripts/${name}`], { timeout: 300000 }, (err, stdout, stderr) => {
      writeFileSync(`.audit-work/tagged-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
      resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
    });
  });
  results.push(r);
  console.log(r);
}
writeFileSync('.audit-work/tagged-verdicts.txt', results.sort().join('\n') + '\n');
console.log('TAGGED-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
