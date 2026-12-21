// Serial re-verification of red test suites — eliminates contention flakes.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const names = readFileSync('.audit-work/tred.txt', 'utf8').trim().split('\n').filter(Boolean);
const verdicts = [];
for (const name of names) {
  const r = await new Promise((resolve) => {
    execFile('node', [`scripts/${name}`], { timeout: 300000 }, (err, stdout, stderr) => {
      writeFileSync(`.audit-work/tresults/serial-${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
      resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
    });
  });
  verdicts.push(r);
  console.log(r);
}
writeFileSync('.audit-work/tserial-verdicts.txt', verdicts.join('\n') + '\n');
console.log('SERIAL-DONE pass=' + verdicts.filter(v => v.startsWith('PASS')).length + '/' + verdicts.length);
