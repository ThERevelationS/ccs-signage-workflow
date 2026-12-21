import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const suites = process.argv.slice(2);
const results = [];
for (const suite of suites) {
  const started = Date.now();
  const outcome = await new Promise((resolve) => {
    const child = execFile('node', [`scripts/${suite}`], { cwd: process.cwd(), timeout: 300000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve({ ok: true, tail: stdout.trim().split('\n').slice(-2).join(' | ') });
      const out = (stdout || '') + '\n' + (stderr || '');
      const lines = out.split('\n').map(l => l.trim()).filter(Boolean);
      const errLine = lines.find(l => /Error|error|Timeout|timeout|assert/i.test(l) && !l.startsWith('[baseline')) || lines[lines.length - 1] || 'unknown';
      const atLine = lines.find(l => /scripts[\\/]test-.*\.mjs:\d+/.test(l)) || '';
      resolve({ ok: false, err: errLine.slice(0, 190), at: atLine.slice(0, 110) });
    });
  });
  results.push({ suite, ms: Date.now() - started, ...outcome });
  console.log(`${outcome.ok ? 'PASS' : 'FAIL'} ${suite} ${Math.round((Date.now() - started) / 1000)}s ${outcome.err ? outcome.err.slice(0, 130) : outcome.tail}`);
}
await writeFile('.audit-work/sweep-permitting-results.json', JSON.stringify(results, null, 2));
console.log('DONE');
