import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let mirrorDir = process.env.CCS_MIRROR_DIR || '.audit-work/mirrors';
let dbPath = process.env.CCS_MIRROR_DB_PATH || path.join(mirrorDir, 'mirror.db');
let loadMirror = null;
let loadBaseMirror = null;
let slimRow = (row) => row;
let withMirrorLock = null;
let db = null;
let ready = false;
let fallbackOnInitContention = false;
const statements = new Map();
const sourceCheckAt = new Map();

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const baseName = (name) => String(name || '').endsWith('.slim') ? String(name).slice(0, -5) : String(name || '');
const isSlimName = (name) => String(name || '').endsWith('.slim');
const normalizeName = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function configureMirrorDb(options = {}) {
  if (db) throw new Error('mirror DB is already open');
  if (options.mirrorDir) mirrorDir = options.mirrorDir;
  if (options.dbPath) dbPath = options.dbPath;
  if (options.loadMirror) loadMirror = options.loadMirror;
  if (options.loadBaseMirror) loadBaseMirror = options.loadBaseMirror;
  if (options.slimRow) slimRow = options.slimRow;
  if (options.withMirrorLock) withMirrorLock = options.withMirrorLock;
  if (options.fallbackOnInitContention != null) fallbackOnInitContention = Boolean(options.fallbackOnInitContention);
}

function isBusy(error) {
  return /SQLITE_BUSY|database is locked|database table is locked/i.test(`${error?.code || ''} ${error?.message || ''}`);
}

function withBusyRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try { return fn(); }
    catch (error) {
      if (!isBusy(error) || attempt >= 7) throw error;
      sleepSync(Math.min(500, 25 * (attempt + 1)));
    }
  }
}

function withTransaction(fn) {
  return withBusyRetry(() => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  });
}

function acquireInitializationLock(directory) {
  const lock = path.join(directory, 'mirror.db.init-lock');
  for (let attempt = 0; attempt < 18000; attempt++) {
    try {
      fs.mkdirSync(lock);
      return lock;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 30 * 60 * 1000) {
          fs.rmdirSync(lock);
          continue;
        }
      } catch {}
      // Journal-backed workers can use JSON while another process initializes SQLite.
      if (fallbackOnInitContention && loadMirror) throw new Error('mirror DB initialization in progress');
      sleepSync(100);
    }
  }
  throw new Error('timed out waiting for mirror DB initialization lock');
}

function statement(key, sql) {
  let value = statements.get(key);
  if (!value) {
    value = db.prepare(sql);
    statements.set(key, value);
  }
  return value;
}

function sourceStats(name) {
  const base = baseName(name);
  const mirrorPath = path.join(path.resolve(mirrorDir), `${base}.json`);
  const journalPath = `${mirrorPath}.journal.jsonl`;
  let json = { mtime_ms: 0, size: 0 };
  let journalSize = 0;
  try {
    const stat = fs.statSync(mirrorPath);
    json = { mtime_ms: stat.mtimeMs, size: stat.size };
  } catch {}
  try { journalSize = fs.statSync(journalPath).size; } catch {}
  return { json_mtime_ms: json.mtime_ms, json_size: json.size, journal_size: journalSize };
}

function recordSourceState(name, state) {
  statement('source-state-upsert', `
    INSERT INTO source_state(name, json_mtime_ms, json_size, journal_size)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      json_mtime_ms = excluded.json_mtime_ms,
      json_size = excluded.json_size,
      journal_size = excluded.journal_size
  `).run(baseName(name), state.json_mtime_ms, state.json_size, state.journal_size);
}

function entityTimeMs(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value).trim();
  if (!text) return 0;
  const zoned = /(?:z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`;
  return Date.parse(zoned) || 0;
}

function indexedColumns(name, row) {
  const base = baseName(name);
  const displayName = base === 'queue' ? row?.jurisdiction_name : row?.name;
  const county = base === 'queue'
    ? row?.parent_county_name
    : base === 'localities'
      ? row?.county_name || row?.parent_county_name
      : base.startsWith('profiles-')
        ? row?.parent_county?.name
        : row?.county_name || row?.parent_county_name || row?.parent_county?.name;
  const status = base === 'queue' ? row?.status : row?.verification_status || row?.status;
  return {
    state: row?.state == null ? null : String(row.state).toUpperCase(),
    nm: displayName == null ? null : normalizeName(displayName),
    county: county == null ? null : String(county),
    profile_id: base === 'localities' && row?.jurisdiction_profile_id != null ? String(row.jurisdiction_profile_id) : null,
    status: status == null ? null : String(status),
    updated_ms: entityTimeMs(row?.updated_date),
  };
}

function updateMeta(name, at, rowCount) {
  statement('meta-upsert', `
    INSERT INTO meta(name, at, row_count) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET at = MAX(meta.at, excluded.at), row_count = excluded.row_count
  `).run(name, at, rowCount);
}

function insertRow(name, id, row, baseRow = row) {
  const columns = indexedColumns(name, row);
  const json = JSON.stringify(row ?? null);
  const baseJson = baseRow === null ? 'null' : json === JSON.stringify(baseRow) ? '' : JSON.stringify(baseRow);
  statement('row-upsert', `
    INSERT INTO rows(name, id, json, base_json, state, nm, county, profile_id, status, updated_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(name, id) DO UPDATE SET
      json = excluded.json,
      base_json = excluded.base_json,
      state = excluded.state,
      nm = excluded.nm,
      county = excluded.county,
      profile_id = excluded.profile_id,
      status = excluded.status,
      updated_ms = excluded.updated_ms
  `).run(name, id, json, baseJson, columns.state, columns.nm, columns.county, columns.profile_id, columns.status, columns.updated_ms);
}

function tombstoneRow(name, id) {
  const existing = statement('row-get-with-base', 'SELECT json, base_json FROM rows WHERE name = ? AND id = ?').get(name, id);
  if (existing) {
    statement('row-tombstone', `
      UPDATE rows SET json = 'null', base_json = CASE WHEN base_json = '' THEN json ELSE base_json END, state = NULL, nm = NULL, county = NULL,
        profile_id = NULL, status = NULL, updated_ms = 0
      WHERE name = ? AND id = ?
    `).run(name, id);
    return existing.json !== 'null';
  }
  insertRow(name, id, null);
  return false;
}

function replaceRows(name, rows, at, baseRows = rows) {
  name = baseName(name);
  const input = Array.isArray(rows) ? rows : [];
  const baseInput = Array.isArray(baseRows) ? baseRows : input;
  const currentById = new Map(input.map((row, index) => [row?.id == null ? `__row_${index}` : String(row.id), row]));
  const seen = new Set();
  withTransaction(() => {
    statement('row-delete-name', 'DELETE FROM rows WHERE name = ?').run(name);
    let index = 0;
    for (const baseRow of baseInput) {
      const id = baseRow?.id == null ? `__row_${index}` : String(baseRow.id);
      const current = currentById.get(id);
      insertRow(name, id, current ?? null, baseRow);
      if (current) seen.add(id);
      index++;
    }
    index = 0;
    for (const row of input) {
      const id = row?.id == null ? `__row_${index}` : String(row.id);
      if (!seen.has(id)) insertRow(name, id, row, null);
      index++;
    }
    const rowCount = statement('row-count', "SELECT COUNT(*) AS count FROM rows WHERE name = ? AND json <> 'null'").get(name).count;
    updateMeta(name, Number(at) || Date.now(), rowCount);
  });
}

function backfillNames(directory) {
  try {
    return fs.readdirSync(directory)
      .filter((file) => file.endsWith('.json') && !file.endsWith('.slim.json') && !file.endsWith('.pending.json'))
      .map((file) => file.slice(0, -5));
  } catch { return []; }
}

function readJsonMirror(name, directory) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(directory, `${name}.json`), 'utf8'));
    return Array.isArray(value?.rows) ? value : null;
  } catch { return null; }
}

function readJournalTail(name, offset, size) {
  const journalPath = path.join(path.resolve(mirrorDir), `${baseName(name)}.json.journal.jsonl`);
  let fd;
  try {
    fd = fs.openSync(journalPath, 'r');
    const buffer = Buffer.alloc(Math.max(0, size - offset));
    const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, offset);
    const text = buffer.subarray(0, bytesRead).toString('utf8');
    const newline = text.lastIndexOf('\n');
    if (newline < 0) return { events: [], consumed: 0 };
    const complete = text.slice(0, newline + 1);
    const events = [];
    let consumed = 0;
    for (const line of complete.slice(0, -1).split('\n')) {
      consumed += Buffer.byteLength(`${line}\n`);
      if (!line) continue;
      try {
        const event = JSON.parse(line);
        if (event?.id) events.push({ event, end_offset: offset + consumed });
      } catch {}
    }
    return { events, consumed: Buffer.byteLength(complete) };
  } catch { return { events: [], consumed: 0 }; }
  finally { if (fd != null) try { fs.closeSync(fd); } catch {} }
}

function refreshFromSource(name, locked = false) {
  const refresh = () => {
    const current = sourceStats(name);
    const tracked = statement('source-state-get', `
      SELECT json_mtime_ms, json_size, journal_size FROM source_state WHERE name = ?
    `).get(name);
    if (tracked
      && Number(tracked.json_mtime_ms || 0) === current.json_mtime_ms
      && Number(tracked.json_size || 0) === current.json_size
      && Number(tracked.journal_size || 0) === current.journal_size) return;
    const mirror = loadMirror ? loadMirror(name) : readJsonMirror(name, path.resolve(mirrorDir));
    if (!Array.isArray(mirror?.rows)) return;
    const base = loadBaseMirror ? loadBaseMirror(name) : mirror;
    replaceRows(name, mirror.rows, mirror.at, base?.rows);
    recordSourceState(name, sourceStats(name));
  };
  if (!locked && withMirrorLock) withMirrorLock(name, refresh);
  else refresh();
}

// Cross-process single-writer lock for journal/snapshot replication. Every
// reader used to apply the same journal tail in its own BEGIN IMMEDIATE
// transaction — 130 workers serializing on identical redundant writes was the
// "database is locked" convoy. Writers already put rows directly into SQLite
// via mirrorDbApply, so a process that fails to grab the lock loses nothing:
// it reads what the lock holder (or the original writer) already committed.
function tryAcquireSyncLock(name) {
  const lock = path.join(path.resolve(mirrorDir), `mirror.db.sync-lock-${name}`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fs.mkdirSync(lock); return lock; }
    catch (error) {
      if (error?.code !== 'EEXIST') return null;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10 * 60 * 1000) {
          fs.rmdirSync(lock);
          continue;
        }
      } catch {}
      return null;
    }
  }
  return null;
}

function syncExternalChanges(name, locked = false) {
  name = baseName(name);
  if (!loadMirror) return;
  const now = Date.now();
  if (!locked && now - (sourceCheckAt.get(name) || 0) < 1000) return;
  sourceCheckAt.set(name, now);
  if (!locked) {
    const syncLock = tryAcquireSyncLock(name);
    if (!syncLock) return;
    try { replicateExternalChanges(name, false); }
    catch (error) { if (!isBusy(error)) throw error; }
    finally { try { fs.rmdirSync(syncLock); } catch {} }
    return;
  }
  replicateExternalChanges(name, true);
}

// The sync lock elects a reader. It is not the mirror writer's lock:
// a snapshot rebuild still needs that lock across read, replace and watermark.
function replicateExternalChanges(name, locked) {
  const current = sourceStats(name);
  const tracked = statement('source-state-get', `
    SELECT json_mtime_ms, json_size, journal_size FROM source_state WHERE name = ?
  `).get(name) || { json_mtime_ms: 0, json_size: 0, journal_size: 0 };
  const snapshotChanged = current.json_mtime_ms !== Number(tracked.json_mtime_ms || 0)
    || current.json_size !== Number(tracked.json_size || 0)
    || current.journal_size < Number(tracked.journal_size || 0);
  if (snapshotChanged) {
    refreshFromSource(name, locked);
    return;
  }
  if (current.journal_size <= Number(tracked.journal_size || 0)) return;
  const tail = readJournalTail(name, Number(tracked.journal_size || 0), current.journal_size);
  if (!tail.consumed) return;
  withTransaction(() => {
    const latestSource = statement('source-state-get', `
      SELECT json_mtime_ms, json_size, journal_size FROM source_state WHERE name = ?
    `).get(name);
    const sourceJsonMtime = Number(latestSource?.json_mtime_ms) || 0;
    const sourceJsonSize = Number(latestSource?.json_size) || 0;
    if (sourceJsonMtime !== current.json_mtime_ms || sourceJsonSize !== current.json_size) return;
    const appliedThrough = Number(latestSource?.journal_size) || 0;
    let rowCount = Number(statement('meta-get-count', 'SELECT row_count FROM meta WHERE name = ?').get(name)?.row_count) || 0;
    let at = Number(statement('meta-get-at', 'SELECT at FROM meta WHERE name = ?').get(name)?.at) || 0;
    let applied = false;
    for (const item of tail.events) {
      if (item.end_offset <= appliedThrough) continue;
      const event = item.event;
      const id = String(event.id);
      if (event.del) {
        if (tombstoneRow(name, id)) rowCount = Math.max(0, rowCount - 1);
      } else {
        const existing = statement('row-get-with-base', 'SELECT json, base_json FROM rows WHERE name = ? AND id = ?').get(name, id);
        const baseRow = existing
          ? existing.base_json === '' ? JSON.parse(existing.json) : JSON.parse(existing.base_json)
          : null;
        insertRow(name, id, { ...(baseRow || {}), ...(event.row || {}) }, baseRow);
        if (!existing || existing.json === 'null') rowCount++;
      }
      at = Math.max(at, Number(event.t) || 0);
      applied = true;
    }
    if (applied) updateMeta(name, at || Date.now(), rowCount);
    statement('source-state-tail', `
      INSERT INTO source_state(name, json_mtime_ms, json_size, journal_size)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET journal_size = MAX(source_state.journal_size, excluded.journal_size)
      WHERE source_state.json_mtime_ms = excluded.json_mtime_ms AND source_state.json_size = excluded.json_size
    `).run(name, current.json_mtime_ms, current.json_size, Number(tracked.journal_size || 0) + tail.consumed);
  });
}

function backfill(directory) {
  const hasMeta = statement('meta-has-name', 'SELECT 1 AS found FROM meta WHERE name = ?');
  for (const name of backfillNames(directory)) {
    if (hasMeta.get(name)) continue;
    let mirror = null;
    const source = sourceStats(name);
    try { mirror = loadMirror ? loadMirror(name) : readJsonMirror(name, directory); }
    catch (error) { console.warn(`[mirror-db] backfill ${name} failed: ${error?.message || error}`); }
    if (!Array.isArray(mirror?.rows)) continue;
    if (hasMeta.get(name)) continue;
    try {
      const base = loadBaseMirror ? loadBaseMirror(name) : mirror;
      replaceRows(name, mirror.rows, mirror.at, base?.rows);
      recordSourceState(name, { ...source, journal_size: 0 });
    }
    catch (error) { console.warn(`[mirror-db] backfill ${name} failed: ${error?.message || error}`); }
  }
}

function rebuildFromMirrors(directory) {
  for (const name of backfillNames(directory)) {
    const source = sourceStats(name);
    let mirror = null;
    try { mirror = loadMirror ? loadMirror(name) : readJsonMirror(name, directory); }
    catch (error) { console.warn(`[mirror-db] rebuild ${name} failed: ${error?.message || error}`); }
    if (!Array.isArray(mirror?.rows)) continue;
    const base = loadBaseMirror ? loadBaseMirror(name) : mirror;
    replaceRows(name, mirror.rows, mirror.at, base?.rows);
    recordSourceState(name, { ...source, journal_size: 0 });
  }
}

function ensureReady() {
  if (ready) return;
  const directory = path.resolve(mirrorDir);
  const target = path.resolve(dbPath);
  fs.mkdirSync(directory, { recursive: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const lock = acquireInitializationLock(directory);
  try {
    let baseColumnAdded = false;
    if (!db) {
      db = new DatabaseSync(target);
      db.exec('PRAGMA busy_timeout = 5000');
      withBusyRetry(() => db.exec('PRAGMA journal_mode = WAL'));
      db.exec('PRAGMA synchronous = NORMAL');
      db.exec(`
        CREATE TABLE IF NOT EXISTS rows (
          name TEXT NOT NULL,
          id TEXT NOT NULL,
          json TEXT NOT NULL,
          base_json TEXT NOT NULL DEFAULT '',
          state TEXT,
          nm TEXT,
          county TEXT,
          profile_id TEXT,
          status TEXT,
          updated_ms INTEGER,
          PRIMARY KEY(name, id)
        );
      CREATE TABLE IF NOT EXISTS meta (
          name TEXT PRIMARY KEY,
          at INTEGER,
          row_count INTEGER
        );
        CREATE TABLE IF NOT EXISTS source_state (
          name TEXT PRIMARY KEY,
          json_mtime_ms REAL,
          json_size INTEGER,
          journal_size INTEGER
        );
      `);
      const columns = db.prepare('PRAGMA table_info(rows)').all();
      if (!columns.some((column) => column.name === 'base_json')) {
        db.exec("ALTER TABLE rows ADD COLUMN base_json TEXT NOT NULL DEFAULT 'null'");
        baseColumnAdded = true;
      }
    }
    const schemaVersion = Number(db.prepare('PRAGMA user_version').get().user_version) || 0;
    if (baseColumnAdded || schemaVersion < 3) rebuildFromMirrors(directory);
    else backfill(directory);
    db.exec('PRAGMA user_version = 3');
    db.exec(`
      CREATE INDEX IF NOT EXISTS rows_name_state ON rows(name, state);
      CREATE INDEX IF NOT EXISTS rows_name_nm ON rows(name, nm);
      CREATE INDEX IF NOT EXISTS rows_name_profile_id ON rows(name, profile_id);
      CREATE INDEX IF NOT EXISTS rows_name_status ON rows(name, status);
    `);
    ready = true;
  } catch (error) {
    try { db?.close(); } catch {}
    db = null;
    statements.clear();
    throw error;
  } finally {
    try { fs.rmdirSync(lock); } catch {}
  }
}

function whereSql(where = {}) {
  const columns = { id: 'id', name: 'nm', nm: 'nm', state: 'state', county: 'county', profile_id: 'profile_id', status: 'status', updated_ms: 'updated_ms' };
  const clauses = [];
  const values = [];
  for (const [key, raw] of Object.entries(where || {})) {
    const column = columns[key];
    if (!column) throw new Error(`unsupported mirror query column: ${key}`);
    const normalize = (value) => (key === 'name' || key === 'nm') ? normalizeName(value) : key === 'state' ? String(value).toUpperCase() : value;
    if (Array.isArray(raw)) {
      if (!raw.length) { clauses.push('0 = 1'); continue; }
      clauses.push(`${column} IN (${raw.map(() => '?').join(', ')})`);
      values.push(...raw.map(normalize));
    } else if (raw == null) clauses.push(`${column} IS NULL`);
    else {
      clauses.push(`${column} = ?`);
      values.push(normalize(raw));
    }
  }
  return { sql: clauses.length ? ` AND ${clauses.join(' AND ')}` : '', values };
}

function decodeRow(json, slim) {
  const row = JSON.parse(json);
  return slim ? slimRow(row) : row;
}

export function mirrorDbPut(name, rows, at = Date.now()) {
  ensureReady();
  replaceRows(name, rows, at, rows);
  recordSourceState(name, { ...sourceStats(name), journal_size: 0 });
  sourceCheckAt.set(baseName(name), Date.now());
}

export function mirrorDbApply(name, record, at = Date.now(), { baseOnly = false } = {}) {
  if (!record?.id) return false;
  ensureReady();
  name = baseName(name);
  const id = String(record.id);
  withTransaction(() => {
    const existing = statement('row-get-with-base', 'SELECT json, base_json FROM rows WHERE name = ? AND id = ?').get(name, id);
    const base = existing
      ? baseOnly
        ? existing.base_json === '' ? JSON.parse(existing.json) : JSON.parse(existing.base_json)
        : JSON.parse(existing.json)
      : null;
    const merged = { ...(base || {}), ...record };
    insertRow(name, id, merged, baseOnly ? base : merged);
    const previousCount = Number(statement('meta-get-count', 'SELECT row_count FROM meta WHERE name = ?').get(name)?.row_count) || 0;
    updateMeta(name, Number(at) || Date.now(), previousCount + (!existing || existing.json === 'null' ? 1 : 0));
  });
  recordSourceState(name, sourceStats(name));
  sourceCheckAt.set(name, Date.now());
  return true;
}

export function mirrorDbRemove(name, id, at = Date.now()) {
  ensureReady();
  name = baseName(name);
  withTransaction(() => {
    const removed = tombstoneRow(name, String(id));
    const previousCount = Number(statement('meta-get-count', 'SELECT row_count FROM meta WHERE name = ?').get(name)?.row_count) || 0;
    updateMeta(name, Number(at) || Date.now(), Math.max(0, previousCount - (removed ? 1 : 0)));
  });
  recordSourceState(name, sourceStats(name));
  sourceCheckAt.set(name, Date.now());
}

export function mirrorDbSync(name, locked = false) {
  ensureReady();
  syncExternalChanges(name, locked);
}

export function mirrorGet(name, id) {
  ensureReady();
  const base = baseName(name);
  syncExternalChanges(base);
  const row = statement('row-get-live', "SELECT json FROM rows WHERE name = ? AND id = ? AND json <> 'null'").get(base, String(id));
  return row ? decodeRow(row.json, isSlimName(name)) : null;
}

export function* mirrorIter(name, where = {}, options = {}) {
  ensureReady();
  const base = baseName(name);
  syncExternalChanges(base);
  const filter = whereSql(where);
  const order = options.orderBy === 'demand_weight_desc'
    ? " ORDER BY CAST(json_extract(json, '$.demand_weight') AS REAL) DESC, rowid"
    : ' ORDER BY rowid';
  const sql = `SELECT json FROM rows WHERE name = ? AND json <> 'null'${filter.sql}${order}`;
  const stmt = statement(`iter:${sql}`, sql);
  for (const row of stmt.iterate(base, ...filter.values)) yield decodeRow(row.json, isSlimName(name));
}

export function mirrorFind(name, where = {}) {
  return [...mirrorIter(name, where)];
}

export function mirrorCount(name, where = {}) {
  ensureReady();
  const base = baseName(name);
  syncExternalChanges(base);
  const filter = whereSql(where);
  const sql = `SELECT COUNT(*) AS count FROM rows WHERE name = ? AND json <> 'null'${filter.sql}`;
  return statement(`count:${sql}`, sql).get(base, ...filter.values).count;
}

export function mirrorAtMs(name) {
  ensureReady();
  const base = baseName(name);
  syncExternalChanges(base);
  const row = statement('meta-get', 'SELECT at FROM meta WHERE name = ?').get(base);
  return row ? Number(row.at) || 0 : null;
}

export function closeMirrorDb() {
  try { db?.close(); } finally {
    db = null;
    ready = false;
    statements.clear();
    sourceCheckAt.clear();
  }
}

// Best-effort WAL maintenance. With dozens of long-lived reader connections
// the autocheckpoint starves and the WAL grows unboundedly — the 1.38GB WAL
// of 2026-12-22 eventually deadlocked recovery fleet-wide. A periodic
// TRUNCATE checkpoint from the main writer keeps it bounded. No-op when the
// db is in fallback; failures are fine — the next cycle retries.
export function mirrorDbCheckpoint() {
  if (!db || !ready) return false;
  try {
    const result = withBusyRetry(() => db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get());
    return Boolean(result) && !result.busy;
  } catch { return false; }
}
