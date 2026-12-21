// Full test-fleet sweep on current tip — definitive health inventory.
import { execFile } from 'node:child_process';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const names = readdirSync('scripts').filter(f => /^test-.*\.mjs$/.test(f)).map(f => f.replace(/\.mjs$/, '')).sort();
mkdirSync('.audit-work/fleet-results', { recursive: true });
console.log(`sweeping ${names.length} suites at concurrency 5`);
const run = (name) => new Promise((resolve) => {
  execFile('node', [`scripts/${name}.mjs`], { timeout: 300000 }, (err, stdout, stderr) => {
    const text = (stdout || '') + '\n' + (stderr || '');
    writeFileSync(`.audit-work/fleet-results/${name}.txt`, text);
    const passLine = /(^|\n)(PASS|ok |# pass|ℹ pass [1-9]|passed=[1-9])/.test(text) && !err;
    resolve({ name, verdict: err ? 'FAIL' : passLine ? 'PASS' : 'PASS-EXIT0', code: err?.code ?? 0, tail: text.trim().split('\n').slice(-2).join(' | ').slice(0, 160) });
  });
});
const results = [];
let idx = 0;
async function worker() {
  while (idx < names.length) {
    const name = names[idx++];
    const r = await run(name);
    results.push(r);
    if (r.verdict !== 'PASS' && r.verdict !== 'PASS-EXIT0') console.log(`${r.verdict} ${name} :: ${r.tail}`);
  }
}
await Promise.all([worker(), worker(), worker(), worker(), worker()]);
const fails = results.filter(r => r.verdict === 'FAIL');
const passes = results.filter(r => r.verdict !== 'FAIL');
writeFileSync('.audit-work/fleet-verdicts.json', JSON.stringify({ at: new Date().toISOString(), total: results.length, pass: passes.length, fail: fails.length, fails }, null, 1));
console.log(`FLEET-DONE pass=${passes.length}/${results.length} fail=${fails.length}`);
