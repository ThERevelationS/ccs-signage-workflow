// Post-cache-change full browser-fleet re-verification, concurrency 3.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readFileSync('.audit-work/fleet-list.txt', 'utf8').trim().split('\n');
mkdirSync('.audit-work/fleet-results', { recursive: true });
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}.mjs`], { timeout: 900000, env: { ...process.env, JOB_INTAKE_PLAYWRIGHT_PATH: 'file:///C:/Users/BrettHeinlein/AppData/Roaming/npm/node_modules/playwright/index.mjs' } }, (err, stdout, stderr) => {
    writeFileSync(`.audit-work/fleet-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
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
await Promise.all([worker(), worker(), worker()]);
writeFileSync('.audit-work/fleet-verdicts.txt', results.sort().join('\n') + '\n');
console.log('FLEET-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
