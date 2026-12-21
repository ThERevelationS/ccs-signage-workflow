import { execFile } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
const names = readFileSync('.audit-work/fsfix-list.txt', 'utf8').trim().split('\n');
mkdirSync('.audit-work/fsfix-results', { recursive: true });
const results = [];
for (const name of names) {
  const r = await new Promise((resolve) => {
    execFile('node', [`scripts/${name}`], { timeout: 300000 }, (err, stdout, stderr) => {
      writeFileSync(`.audit-work/fsfix-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
      resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
    });
  });
  results.push(r);
  console.log(r);
}
console.log('FSFIX-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
