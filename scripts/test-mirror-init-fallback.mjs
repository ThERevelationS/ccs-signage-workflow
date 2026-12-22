import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccs-mirror-init-fallback-'));
const dir = path.join(temp, '.audit-work', 'mirrors');
const dbPath = path.join(dir, 'mirror.db');
const lock = path.join(dir, 'mirror.db.init-lock');
const moduleUrl = new URL('./lib/entity-mirror.mjs', import.meta.url).href;
const code = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mirrorGet, mirrorApply, mirrorIter } from ${JSON.stringify(moduleUrl)};

const lock = path.join(process.env.CCS_MIRROR_DIR, 'mirror.db.init-lock');
const dbPath = process.env.CCS_MIRROR_DB_PATH;
assert.equal(mirrorGet('localities', 'L1').name, 'Test');
assert.equal(mirrorApply('localities', { id: 'L1', name: 'Updated' }), true);
assert.deepEqual([...mirrorIter('localities')], [{ id: 'L1', name: 'Updated', state: 'OH' }]);
assert.ok(fs.statSync(lock).isDirectory());
assert.equal(fs.existsSync(dbPath), false);

fs.rmdirSync(lock);
assert.equal(mirrorGet('localities', 'L1').name, 'Updated');
assert.equal(fs.existsSync(dbPath), true);
`;

try {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'localities.json'), JSON.stringify({ at: Date.now(), rows: [{ id: 'L1', name: 'Test', state: 'OH' }] }));
  fs.mkdirSync(lock);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: temp,
    encoding: 'utf8',
    timeout: 12000,
    env: { ...process.env, CCS_MIRROR_DIR: dir, CCS_MIRROR_DB_PATH: dbPath },
  });
  assert.equal(child.status, 0, child.error?.message || child.stderr);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('PASS mirror-init-fallback');
