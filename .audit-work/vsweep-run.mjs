// 2-way concurrent sweep of all validate-* suites with incremental verdicts.
// Per AGENTS.md: serial or <=2-way with generous timeouts for vite/browser suites.
import { readdirSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const VERDICTS = '.audit-work/vsweep-verdicts.txt';
const suites = readdirSync('scripts').filter(f => /^validate-.*\.mjs$/.test(f)).sort();
writeFileSync(VERDICTS, `# sweep started ${new Date().toISOString()} suites=${suites.length}\n`);
const pending = new Set(suites);
const running = new Map();
let done = 0, pass = 0, fail = 0;
const failures = [];

function launch(name) {
  if (running.has(name)) return;
  running.set(name, Date.now());
  const child = spawn('node', [`scripts/${name}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; if (out.length > 4000) out = out.slice(-4000); });
  child.stderr.on('data', d => { out += d; if (out.length > 4000) out = out.slice(-4000); });
  const timer = setTimeout(() => { child.kill('SIGKILL'); finish(name, 'TIMEOUT', out); }, 240000);
  child.on('error', (err) => { clearTimeout(timer); finish(name, `SPAWNERR(${err.message})`, out); });
  child.on('exit', (code) => { clearTimeout(timer); finish(name, code === 0 ? 'PASS' : `FAIL(${code})`, out); });
}
function finish(name, verdict, out) {
  if (!running.has(name)) return;
  running.delete(name); pending.delete(name); done++;
  const secs = ((Date.now() - (running.get(name) || Date.now())) / 1000).toFixed(0);
  if (verdict === 'PASS') pass++; else { fail++; failures.push(name); }
  appendFileSync(VERDICTS, `${verdict} ${name}\n`);
  console.log(`[${done}/${suites.length}] ${verdict} ${name}`);
  writeFileSync('.audit-work/vsweep-summary.json', JSON.stringify({ done, pass, fail, total: suites.length, failures, at: new Date().toISOString() }));
  pump();
}
function pump() {
  while (running.size < 2 && pending.size) {
    const next = pending.values().next().value;
    pending.delete(next);
    launch(next);
  }
  if (!pending.size && !running.size) {
    appendFileSync(VERDICTS, `# sweep complete pass=${pass} fail=${fail}\n`);
    console.log(`SWEEP DONE pass=${pass} fail=${fail}`);
    process.exit(0);
  }
}
pump();
