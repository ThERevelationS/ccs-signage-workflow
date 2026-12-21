// Definitive full sweep of the plain/local test-* family, concurrency 5.
// Classification identical to the original inventory: exclude suites tagged
// playwright/sandbox/live-http or spawn-server patterns per source scan.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';

const all = readdirSync('scripts').filter(f => /^test-.*\.mjs$/.test(f));
const plain = [], tagged = [];
for (const f of all) {
  const src = readFileSync('scripts/' + f, 'utf8');
  const tags = [];
  if (/playwright|chromium/i.test(src)) tags.push('playwright');
  if (/sandbox|integration credits/i.test(src)) tags.push('sandbox');
  if (/spawnServer|spawn\(/.test(src) && /listen\(/.test(src)) tags.push('server');
  if (/fetch\(['"]https?:\/\/(?!localhost|127\.0\.0\.1)/.test(src)) tags.push('live-http');
  // Known false positives per prior inspection: bundling/isolated-temp-state tests are local.
  const falsePositive = /test-deep-links|test-spawn/.test(f);
  if (tags.length && !falsePositive) tagged.push(f + ' [' + tags.join(',') + ']');
  else plain.push(f);
}
writeFileSync('.audit-work/plain-list.txt', plain.join('\n') + '\n');
writeFileSync('.audit-work/tagged-list.txt', tagged.join('\n') + '\n');
console.log('plain:', plain.length, 'tagged:', tagged.length);

mkdirSync('.audit-work/sweepall-results', { recursive: true });
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}`], { timeout: 360000 }, (err, stdout, stderr) => {
    writeFileSync(`.audit-work/sweepall-results/${name}.txt`, (stdout || '') + '\n' + (stderr || ''));
    resolve(`${err ? 'FAIL' : 'PASS'} ${name}`);
  });
});
const results = [];
let idx = 0;
async function worker() {
  while (idx < plain.length) {
    const name = plain[idx++];
    const r = await run(name);
    results.push(r);
    if (r.startsWith('FAIL')) console.log(r);
  }
  console.log('worker done at', results.length);
}
await Promise.all([worker(), worker(), worker(), worker(), worker()]);
writeFileSync('.audit-work/sweepall-verdicts.txt', results.sort().join('\n') + '\n');
console.log('SWEEPALL-DONE pass=' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length);
