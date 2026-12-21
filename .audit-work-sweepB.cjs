// Crash-safe incremental probe: run each suite solo, record pass/fail counts.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const suites = process.argv.slice(2);
const out = {};
for (const s of suites) {
  try {
    const r = execFileSync('node', [s], { cwd: path.resolve(__dirname), timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] });
    const text = r.toString();
    out[s] = { status: 'pass', passes: (text.match(/^PASS/gm) || []).length };
  } catch (e) {
    const text = (e.stdout || '').toString() + (e.stderr || '').toString();
    out[s] = {
      status: 'fail',
      passes: (text.match(/^PASS /gm) || []).length,
      fails: (text.match(/^FAIL /gm) || []).length,
      err: text.split('\n').filter((l) => /Error|error:/.test(l)).slice(0, 1).join(' ').slice(0, 150),
    };
  }
  fs.writeFileSync('.audit-work-sweep3.json', JSON.stringify(out, null, 1));
}
