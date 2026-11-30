// Integration test for the dashboard's compact research→verification funnel.
// Runs the real live-serve script in an isolated cwd with tiny local ledgers.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-funnel-test-'));
fs.mkdirSync(path.join(tmp, '.audit-work'), { recursive: true });
const now = Date.now();
const write = (name, rows) => fs.writeFileSync(path.join(tmp, '.audit-work', name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
write('research-outcomes.jsonl', [
  { at: now - 2000, outcome_id: 'a', boost: true, phase: 'crawl', evidence_found: false, pending_extract: true },
  { at: now - 1000, outcome_id: 'a', boost: true, phase: 'extract', evidence_found: true, pending_extract: false },
  { at: now - 900, outcome_id: 'g', boost: false, phase: 'crawl', evidence_found: false, pending_extract: false },
]);
write('research-boost.jsonl', [
  { bid: 'done1', cls: 'demote', at: new Date(now - 5000).toISOString(), type: 'demote', locality_id: 'L1', finding: { type: 'demote' } },
  { bid: 'pending1', cls: 'contact', at: new Date(now - 4000).toISOString(), type: 'exists_unproven', locality_id: 'L2', finding: { type: 'exists_unproven' } },
]);
write('research-boost-done.jsonl', [{ bid: 'done1', at: new Date(now - 1000).toISOString() }]);
write('verify-first.jsonl', [
  { name: 'Alpha', state: 'OH', at: now - 1000 },
  { name: 'Alpha', state: 'OH', at: now - 900 },
]);
write('verify-promotions.jsonl', [{ at: now - 1000, office: 'Zoning', roles: ['zoning'] }]);
write('county-cascade.jsonl', [{ at: now - 1000, office: 'Placeholder', roles: ['building'] }]);

const port = 4831;
const child = spawn(process.execPath, [path.join(root, 'scripts', 'live-serve.tmp.mjs')], {
  cwd: tmp,
  env: { ...process.env, DASH_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stderr = '';
child.stderr.on('data', (d) => { stderr += d; });
let payload = null;
const deadline = Date.now() + 8000;
try {
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/research-funnel`, { cache: 'no-store' });
      if (r.ok) { payload = await r.json(); break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
} finally {
  child.kill('SIGTERM');
}
assert.ok(payload, `funnel endpoint never answered; stderr=${stderr.slice(0, 500)}`);
assert.equal(payload.passes_hour.boost, 1, 'crawl+extract collapse to one boost pass');
assert.equal(payload.passes_hour.generic, 1);
assert.equal(payload.boost.h1.hits, 1);
assert.equal(payload.boost.h1.hit_rate, 1);
assert.equal(payload.generic.h1.hit_rate, 0);
assert.equal(payload.verify_first.depth, 1, 'duplicate verify-first nudges count once per jurisdiction');
assert.equal(payload.boosts.pending, 1);
assert.equal(payload.boosts.pending_by_class.exists_unproven, 1, 'legacy contact-bucket exists_unproven row uses effective class');
assert.equal(payload.boosts.consumed_h1, 1);
assert.equal(payload.promotions.h1, 1);
assert.equal(payload.county_cascades.h1, 1);

const src = fs.readFileSync(path.join(root, 'scripts', 'live-serve.tmp.mjs'), 'utf8');
assert.ok(src.includes('Research → verification funnel') && src.includes('Boost backlog') && src.includes('pollFunnel'), 'verification tab renders the funnel card');

console.log('PASS dashboard-research-funnel');
