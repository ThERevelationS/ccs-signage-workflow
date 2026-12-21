// Re-run the environment-fixed browser suites serially with generous timeouts.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readFileSync('.audit-work/env-fixed-candidates.txt', 'utf8').trim().split('\n');
mkdirSync('.audit-work/suite-results2', { recursive: true });
const verdicts = [];
for (const name of names) {
  const out = `.audit-work/suite-results2/${name}.txt`;
  let verdict = 'PASS';
  try {
    const r = execFileSync('node', [`scripts/${name}.mjs`], { timeout: 300000, encoding: 'utf8', stdio: 'pipe' });
    writeFileSync(out, r);
  } catch (e) {
    verdict = 'FAIL';
    writeFileSync(out, (e.stdout || '') + '\n' + (e.stderr || '') + '\nexit=' + e.status);
  }
  verdicts.push(`${verdict} ${name}`);
  console.log(`${verdict} ${name}`);
}
writeFileSync('.audit-work/suite-verdicts-env.txt', verdicts.join('\n') + '\n');
console.log('DONE pass=' + verdicts.filter(v => v.startsWith('PASS')).length + '/' + verdicts.length);
