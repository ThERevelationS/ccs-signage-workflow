#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.dirname(scriptDir);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ccs-mirror-db-'));
const originalCwd = process.cwd();
const mirrorDir = path.join(tempRoot, '.audit-work', 'mirrors');
const concurrencyDir = path.join(tempRoot, 'concurrency');
const concurrencyDb = path.join(concurrencyDir, 'mirror.db');
const fixtureAt = Date.now() - 10000;
let closeMirrorDb;

const writeMirror = (name, rows, at = fixtureAt) => {
  fs.writeFileSync(path.join(mirrorDir, `${name}.json`), JSON.stringify({ at, rows }));
};
const parity = (name, getMirror, mirrorIter, mirrorCount, mirrorAtMs) => {
  const expected = getMirror(name);
  assert.ok(expected, `${name} JSON mirror exists`);
  const actual = [...mirrorIter(name)];
  assert.deepEqual(actual, expected.rows, `${name} rows match after journal fold`);
  assert.equal(mirrorCount(name), expected.rows.length, `${name} count matches`);
  assert.equal(mirrorAtMs(name), getMirror(name.endsWith('.slim') ? name.slice(0, -5) : name).at, `${name} timestamp matches`);
};

function runWriter(mode, writer = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(scriptDir, 'test-mirror-db-concurrent-writer.mjs'), mode, writer], {
      cwd: repoRoot,
      env: {
        ...process.env,
        CCS_MIRROR_DIR: concurrencyDir,
        CCS_MIRROR_DB_PATH: concurrencyDb,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), 60000);
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`${mode} ${writer} exited ${code}: ${stderr}`));
      else resolve(stdout.trim());
    });
  });
}

try {
  fs.mkdirSync(mirrorDir, { recursive: true });
  const queue = [
    { id: 'q1', jurisdiction_name: 'Akron', state: 'OH', parent_county_name: 'Summit County', status: 'not_started', demand_weight: 1 },
    { id: 'q2', jurisdiction_name: 'Covington', state: 'KY', parent_county_name: 'Kenton County', status: 'partial_gaps' },
  ];
  const localities = [
    { id: 'l1', name: 'Akron', state: 'OH', county_name: 'Summit County', jurisdiction_profile_id: 'p1', offices: [{ id: 'o1', name: 'Building' }] },
    { id: 'l2', name: 'Covington', state: 'KY', parent_county_name: 'Kenton County', jurisdiction_profile_id: 'p2', offices: [{ id: 'o2', name: 'Planning' }] },
  ];
  const profilesOh = [
    {
      id: 'p1',
      name: 'Akron',
      state: 'OH',
      type: 'city',
      parent_county: { name: 'Summit County' },
      office_research: { roles: [{ role: 'building' }], researched_at: 'base' },
      discovery_scan_state: { internal: true },
      activity_log: [{ detail: 'private' }],
      documents: [{ id: 'd1', title: 'Permit', body: 'removed', url: 'https://example.test/permit' }],
    },
  ];
  const profilesKy = [
    { id: 'p2', name: 'Covington', state: 'KY', type: 'city', parent_county: { name: 'Kenton County' } },
  ];

  writeMirror('queue', queue);
  writeMirror('localities', localities);
  writeMirror('profiles-oh', profilesOh);
  writeMirror('profiles-ky', profilesKy);
  writeMirror('permit-lines', [{ id: 'line1', state: 'OH', status: 'observed' }]);
  writeMirror('rules', [{ id: 'rule1', state: 'OH', status: 'active' }]);
  fs.writeFileSync(path.join(mirrorDir, 'queue.json.journal.jsonl'), [
    JSON.stringify({ id: 'q1', row: { id: 'q1', status: 'partial_gaps' }, t: fixtureAt + 100 }),
    JSON.stringify({ id: 'q1', row: { id: 'q1', demand_weight: 7 }, t: fixtureAt + 200 }),
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(mirrorDir, 'profiles-oh.json.journal.jsonl'), [
    JSON.stringify({ id: 'p1', row: { id: 'p1', provider_type: 'regional' }, t: fixtureAt + 100 }),
    JSON.stringify({ id: 'p1', row: { id: 'p1', office_research: { roles: [{ role: 'zoning' }] } }, t: fixtureAt + 200 }),
  ].join('\n') + '\n');
  const oldDb = new DatabaseSync(path.join(mirrorDir, 'mirror.db'));
  oldDb.exec(`
    CREATE TABLE rows (
      name TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, state TEXT, nm TEXT,
      county TEXT, profile_id TEXT, status TEXT, updated_ms INTEGER, PRIMARY KEY(name, id)
    );
    CREATE TABLE meta (name TEXT PRIMARY KEY, at INTEGER, row_count INTEGER);
    INSERT INTO rows(name, id, json) VALUES ('queue', 'stale', '{"id":"stale"}');
    INSERT INTO meta(name, at, row_count) VALUES ('queue', 1, 1);
  `);
  oldDb.close();

  process.chdir(tempRoot);
  process.env.CCS_MIRROR_DIR = path.join(tempRoot, '.audit-work', 'mirrors');
  process.env.CCS_MIRROR_DB_PATH = path.join(mirrorDir, 'mirror.db');
  const entityMirror = await import(new URL('./lib/entity-mirror.mjs', import.meta.url));
  const dbModule = await import(new URL('./lib/mirror-db.mjs', import.meta.url));
  closeMirrorDb = dbModule.closeMirrorDb;
  const { getMirror, putMirror, mirrorApply, mirrorRemove, mirrorGet, mirrorFind, mirrorIter, mirrorCount, mirrorAtMs } = entityMirror;

  assert.equal(mirrorGet('queue', 'q1').status, 'not_started');
  assert.equal(mirrorGet('queue', 'q1').demand_weight, 7);
  assert.equal(mirrorGet('profiles-oh', 'p1').provider_type, undefined);
  assert.deepEqual(mirrorGet('profiles-oh', 'p1').office_research.roles, [{ role: 'zoning' }]);
  assert.deepEqual(mirrorFind('queue', { state: 'OH', status: 'not_started' }).map((row) => row.id), ['q1']);
  assert.deepEqual(mirrorFind('localities', { profile_id: 'p1', state: 'OH' }).map((row) => row.id), ['l1']);
  assert.deepEqual(mirrorFind('profiles-oh.slim', { name: 'AKRON' }).map((row) => row.id), ['p1']);
  assert.equal(mirrorCount('queue', { status: ['partial_gaps', 'not_started'] }), 2);
  assert.equal(mirrorAtMs('queue'), getMirror('queue').at);

  const slim = mirrorGet('profiles-oh.slim', 'p1');
  assert.equal('discovery_scan_state' in slim, false);
  assert.equal('activity_log' in slim, false);
  assert.deepEqual(slim.documents, [{ id: 'd1', title: 'Permit', url: 'https://example.test/permit' }]);

  for (const name of ['queue', 'localities', 'profiles-oh', 'profiles-ky', 'permit-lines', 'rules', 'profiles-oh.slim', 'profiles-ky.slim']) {
    parity(name, getMirror, mirrorIter, mirrorCount, mirrorAtMs);
  }

  await new Promise((resolve) => setTimeout(resolve, 1100));
  fs.appendFileSync(path.join(mirrorDir, 'queue.json.journal.jsonl'), `${JSON.stringify({ id: 'q2', row: { id: 'q2', status: 'sources_found' }, t: fixtureAt + 300 })}\n`);
  assert.equal(mirrorGet('queue', 'q2').status, 'sources_found');
  assert.deepEqual([...mirrorIter('queue')], getMirror('queue').rows);

  await new Promise((resolve) => setTimeout(resolve, 1100));
  writeMirror('queue', [
    { id: 'q1', jurisdiction_name: 'Akron', state: 'OH', status: 'not_started', demand_weight: 1 },
    { id: 'q2', jurisdiction_name: 'Covington', state: 'KY', status: 'partial_gaps' },
    { id: 'q3', jurisdiction_name: 'Cleveland', state: 'OH', status: 'not_started' },
  ], fixtureAt + 500);
  fs.writeFileSync(path.join(mirrorDir, 'queue.json.journal.jsonl'), '');
  assert.equal(mirrorGet('queue', 'q3').status, 'not_started');
  assert.deepEqual([...mirrorIter('queue')], getMirror('queue').rows);

  assert.equal(mirrorApply('queue', { id: 'q1', status: 'sources_found' }), true);
  assert.equal(mirrorApply('queue', { id: 'q1', missing_next: 'none' }), true);
  assert.equal(mirrorGet('queue', 'q1').status, 'not_started');
  assert.equal(mirrorGet('queue', 'q1').demand_weight, 1);
  assert.equal(mirrorGet('queue', 'q1').missing_next, 'none');

  assert.equal(mirrorApply('localities', {
    id: 'l1',
    offices: [
      { id: 'o1', authority_roles: ['building'], contact_phone: '' },
      { id: 'o1', authority_roles: ['zoning'], contact_phone: '555-0100' },
    ],
  }), true);
  assert.deepEqual(mirrorGet('localities', 'l1'), getMirror('localities').rows.find((row) => row.id === 'l1'));
  assert.equal(mirrorGet('localities', 'l1').offices.length, 1);

  assert.equal(mirrorRemove('queue', 'q2'), true);
  assert.equal(mirrorGet('queue', 'q2'), null);
  assert.equal(mirrorRemove('queue', 'q1'), true);
  assert.equal(mirrorApply('queue', { id: 'q1', status: 'not_started' }), true);
  assert.deepEqual(mirrorGet('queue', 'q1'), getMirror('queue').rows.find((row) => row.id === 'q1'));
  for (const name of ['queue', 'localities', 'profiles-oh', 'profiles-ky', 'permit-lines', 'rules', 'profiles-oh.slim', 'profiles-ky.slim']) {
    parity(name, getMirror, mirrorIter, mirrorCount, mirrorAtMs);
  }

  putMirror('queue', [{ id: 'q3', jurisdiction_name: 'Cleveland', state: 'OH', status: 'not_started' }], { fold: false });
  assert.deepEqual([...mirrorIter('queue')], getMirror('queue').rows);
  assert.equal(mirrorCount('queue'), 1);
  assert.equal(mirrorAtMs('queue'), getMirror('queue').at);

  process.chdir(originalCwd);
  await runWriter('init');
  await Promise.all([runWriter('write', 'writer_a'), runWriter('write', 'writer_b')]);
  const concurrent = JSON.parse(await runWriter('verify'));
  assert.equal(concurrent.count, 201);
  assert.deepEqual(concurrent.shared, { id: 'shared', initial: true, writer_a: 99, writer_b: 99 });
  console.log('test-mirror-db: ok');
} finally {
  try { closeMirrorDb?.(); } catch {}
  process.chdir(originalCwd);
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
