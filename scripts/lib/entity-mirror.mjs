// Local entity mirrors — the fleet reads snapshots from disk, never a running
// stream of staffDataRead pages against the app. One sync daemon owns remote
// reads; workers consume mirrors and write-through after confirmed writes.
//
// Mirror file: .audit-work/mirrors/<name>.json  →  {at: epochMs, rows: [...]}
// Canonical names: profiles-oh, profiles-ky, localities, queue.
import fs from 'node:fs';
import path from 'node:path';
import {
  configureMirrorDb,
  mirrorDbSync,
  mirrorDbApply,
  mirrorDbPut,
  mirrorDbRemove,
  mirrorGet as dbMirrorGet,
  mirrorIter as dbMirrorIter,
  mirrorCount as dbMirrorCount,
  mirrorAtMs as dbMirrorAtMs,
} from './mirror-db.mjs';

export const MIRROR_DIR = '.audit-work/mirrors';
export const mirrorPath = (n) => `${MIRROR_DIR}/${n}.json`;
const journalPath = (n) => `${mirrorPath(n)}.journal.jsonl`;
const mirrorDbWarnings = new Set();
function writeMirrorDb(action, name, fn) {
  try { fn(); }
  catch (error) {
    const key = `${action}:${name}`;
    if (mirrorDbWarnings.has(key)) return;
    mirrorDbWarnings.add(key);
    console.warn(`[mirror-db] ${action} ${name} failed: ${error?.message || error}`);
  }
}

// Base44 entity timestamps are ISO strings WITHOUT a zone designator
// ("2026-11-30T10:31:42.676000"). JavaScript treats that shape as local
// time; on this EST host every remote row then appears five hours newer than
// a just-written local pending row, so snapshot folding clears the pending
// protection and rolls unflushed writes back. Entity timestamps are UTC —
// append Z when the string has no explicit offset before comparing them.
export function entityTimeMs(value) {
  if (value == null || value === '') return 0;
  if (value instanceof Date) return value.getTime() || 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const s = String(value).trim();
  if (!s) return 0;
  const zoned = /(?:z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s}Z`;
  return Date.parse(zoned) || 0;
}

// Slim companion mirrors — profiles carry ~85MB workers never read
// (document bodies/summaries, discovery_scan_state internals, activity_log).
// <name>.slim.json is written alongside every putMirror of the base name and
// reads fold the SAME journal + pending as the full mirror, so write-through
// stays consistent. Workers that only need identity/office_research/doc
// metadata read 'profiles-oh.slim' and parse ~half the bytes.
const SLIM_NAMES = new Set(['profiles-oh', 'profiles-ky']);
const SLIM_DOC_KEEP = ['id', 'title', 'url', 'file_url', 'doc_type', 'source', 'catalog_state', 'last_fetched', 'downloaded_at', 'superseded'];
const SLIM_TOP_DROP = new Set(['discovery_scan_state', 'ai_summary', 'activity_log']);
const slimBase = (n) => (n.endsWith('.slim') ? n.slice(0, -5) : null);
export function slimRow(r) {
  if (!r || typeof r !== 'object') return r;
  const out = {};
  for (const k in r) if (!SLIM_TOP_DROP.has(k)) out[k] = r[k];
  if (Array.isArray(out.documents)) {
    out.documents = out.documents.map((d) => {
      if (!d || typeof d !== 'object') return d;
      const s = {};
      for (const k of SLIM_DOC_KEEP) if (k in d) s[k] = d[k];
      return s;
    });
  }
  return out;
}

// Write journal — mirrorApply appends one line instead of rewriting the whole
// base file (profiles-oh is 80MB; ~40 workers doing full rewrites per write was
// a disk+parse storm). getMirror folds the journal over the base at read time;
// putMirror folds+truncates so the journal stays bounded between snapshots.
function readJournal(name) {
  try {
    const raw = fs.readFileSync(journalPath(name), 'utf8');
    const map = new Map(); // id -> {row} | {del:true}
    let latest = 0;
    for (const line of raw.split('\n')) {
      if (!line) continue;
      try {
        const e = JSON.parse(line);
        if (e?.id) { map.set(e.id, e); if (e.t > latest) latest = e.t; }
      } catch {}
    }
    return { map, latest };
  } catch { return { map: new Map(), latest: 0 }; }
}
function foldJournal(name, rows, slim = false) {
  const { map: j } = readJournal(name);
  if (!j.size) return rows;
  const byId = new Map(rows.map((r) => [r?.id, r]));
  const out = [];
  for (const r of rows) {
    const e = j.get(r?.id);
    if (!e) { out.push(r); continue; }
    if (e.del) continue;
    out.push({ ...r, ...(slim ? slimRow(e.row) : e.row) });
    j.delete(r.id);
  }
  for (const e of j.values()) if (!e.del && e.row?.id) out.push(slim ? slimRow(e.row) : e.row);
  return out;
}

// Base-file parse cache keyed by mtime+size. The localities mirror alone is
// 65MB; with the mirror-db locked every point lookup in every worker was
// re-parsing it — hundreds of multi-hundred-MB parse spikes per hour across
// the fleet, the commit pressure that kept hard-crashing the auditor with
// VirtualAlloc failures. Writes never go to the base file (mirrorApply uses
// the journal, which is still read fresh on every call), so the cache cannot
// hide local writes; remote sync updates rewrite the base file and bump its
// mtime, which is exactly the invalidation key.
const mirrorParseCache = new Map();
function readBaseParsed(f) {
  let stat = null;
  try { stat = fs.statSync(f); } catch { return null; }
  const key = `${stat.mtimeMs}:${stat.size}`;
  const hit = mirrorParseCache.get(f);
  if (hit && hit.key === key) return hit.parsed;
  const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
  mirrorParseCache.set(f, { key, parsed });
  if (mirrorParseCache.size > 12) {
    // Bounded map — workers touch a handful of mirror names, but never let
    // the cache itself become the leak.
    const first = mirrorParseCache.keys().next().value;
    mirrorParseCache.delete(first);
  }
  return parsed;
}

export function getMirror(name) {
  const base = slimBase(name);
  try {
    const f = base ? `${MIRROR_DIR}/${base}.slim.json` : mirrorPath(name);
    const j = readBaseParsed(f);
    if (!Array.isArray(j?.rows)) {
      if (!base) return null;
      const full = getMirror(base);
      return full ? { ...full, rows: full.rows.map(slimRow) } : null;
    }
    const jn = base || name;
    const { latest } = readJournal(jn);
    // Journal writes bump freshness — otherwise mirrorRead's maxAge check would
    // fall back to full remote reads between 10min daemon syncs.
    return { ...j, at: Math.max(j.at || 0, latest), rows: foldJournal(jn, j.rows, Boolean(base)) };
  } catch {
    // Slim file not written yet (pre-upgrade mirror) — derive the view from
    // the full mirror so readers never come back empty.
    if (base) { const full = getMirror(base); return full ? { ...full, rows: full.rows.map(slimRow) } : null; }
    return null;
  }
}
export function getMirrorBase(name) {
  name = slimBase(name) || name;
  try {
    const mirror = JSON.parse(fs.readFileSync(mirrorPath(name), 'utf8'));
    return Array.isArray(mirror?.rows) ? mirror : null;
  } catch { return null; }
}
configureMirrorDb({ loadMirror: getMirror, loadBaseMirror: getMirrorBase, slimRow, withMirrorLock, fallbackOnInitContention: true });
function fallbackColumn(name, row, column) {
  const base = slimBase(name) || name;
  if (column === 'id') return row?.id == null ? null : String(row.id);
  if (column === 'state') return row?.state == null ? null : String(row.state).toUpperCase();
  if (column === 'name' || column === 'nm') {
    const value = base === 'queue' ? row?.jurisdiction_name : row?.name;
    return value == null ? null : String(value).trim().toLowerCase().replace(/\s+/g, ' ');
  }
  if (column === 'county') {
    const value = base === 'queue' ? row?.parent_county_name : base === 'localities' ? row?.county_name || row?.parent_county_name : base.startsWith('profiles-') ? row?.parent_county?.name : row?.county_name || row?.parent_county_name || row?.parent_county?.name;
    return value == null ? null : String(value);
  }
  if (column === 'profile_id') return base === 'localities' && row?.jurisdiction_profile_id != null ? String(row.jurisdiction_profile_id) : null;
  if (column === 'status') {
    const value = base === 'queue' ? row?.status : row?.verification_status || row?.status;
    return value == null ? null : String(value);
  }
  if (column === 'updated_ms') return entityTimeMs(row?.updated_date);
  throw new Error(`unsupported mirror query column: ${column}`);
}
function fallbackMatches(name, row, where = {}) {
  return Object.entries(where || {}).every(([column, wanted]) => {
    const actual = fallbackColumn(name, row, column);
    const equal = (value) => actual === (value == null ? null : ['name', 'nm'].includes(column) ? String(value).trim().toLowerCase().replace(/\s+/g, ' ') : ['id', 'state', 'profile_id', 'status', 'county'].includes(column) ? String(value) : Number(value));
    return Array.isArray(wanted) ? wanted.some(equal) : equal(wanted);
  });
}
function reportMirrorDbReadFailure(action, name, error) {
  const key = `read:${action}:${name}`;
  if (mirrorDbWarnings.has(key)) return;
  mirrorDbWarnings.add(key);
  console.warn(`[mirror-db] ${action} ${name} read failed; using JSON mirror: ${error?.message || error}`);
}
export function mirrorGet(name, id) {
  try { return dbMirrorGet(name, id); }
  catch (error) {
    reportMirrorDbReadFailure('get', name, error);
    return getMirror(name)?.rows.find((row) => String(row?.id) === String(id)) || null;
  }
}
export function* mirrorIter(name, where = {}, options = {}) {
  let yielded = false;
  try {
    for (const row of dbMirrorIter(name, where, options)) {
      yielded = true;
      yield row;
    }
    return;
  } catch (error) {
    if (yielded) throw error;
    reportMirrorDbReadFailure('iterate', name, error);
  }
  let rows = (getMirror(name)?.rows || []).filter((row) => fallbackMatches(name, row, where));
  if (options.orderBy === 'demand_weight_desc') rows = rows.sort((a, b) => Number(b.demand_weight || 0) - Number(a.demand_weight || 0));
  yield* rows;
}
export function mirrorFind(name, where = {}) {
  return [...mirrorIter(name, where)];
}
export function mirrorCount(name, where = {}) {
  try { return dbMirrorCount(name, where); }
  catch (error) {
    reportMirrorDbReadFailure('count', name, error);
    return [...mirrorIter(name, where)].length;
  }
}
export function mirrorAtMs(name) {
  try { return dbMirrorAtMs(name); }
  catch (error) {
    reportMirrorDbReadFailure('at', name, error);
    return getMirror(name)?.at ?? null;
  }
}
export function mirrorAgeMs(name) {
  const m = getMirror(name);
  return m ? Date.now() - m.at : Infinity;
}
export function putMirror(name, rows, { fold = true } = {}) {
  name = slimBase(name) || name; // slim is a view — the base file is the only write target
  fs.mkdirSync(MIRROR_DIR, { recursive: true });
  if (fold) rows = foldJournal(name, rows); // journal is newer than any base snapshot
  const at = Date.now();
  const tmp = `${mirrorPath(name)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ at, rows }));
  // Windows EPERM: rename fails while another worker holds the file open for
  // read. Retry briefly, then fall back to copy-over (atomicity loss is fine —
  // a torn JSON read just falls back to the previous snapshot or self-sync).
  let renamed = false;
  for (let i = 0; i < 5; i++) {
    try { fs.renameSync(tmp, mirrorPath(name)); renamed = true; break; }
    catch (e) {
      if (e?.code !== 'EPERM' && e?.code !== 'EBUSY') throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200 + i * 300);
    }
  }
  if (!renamed) {
    try { fs.copyFileSync(tmp, mirrorPath(name)); } catch {}
    try { fs.unlinkSync(tmp); } catch {}
  }
  // Slim companion — same rows minus the fields workers never read.
  if (SLIM_NAMES.has(name)) writeSlim(name, rows);
  // Base now carries journal — reset it. This must run on the SUCCESSFUL
  // rename too: the old early-return skipped it and let journals grow
  // unbounded (observed 111MB, re-folded on every getMirror).
  try { fs.unlinkSync(journalPath(name)); } catch {}
  writeMirrorDb('put', name, () => mirrorDbPut(name, rows, at));
}
// Companion write, same tmp→rename→copy fallback discipline as the base.
function writeSlim(name, rows) {
  const slimPath = `${MIRROR_DIR}/${name}.slim.json`;
  const slimTmp = `${slimPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(slimTmp, JSON.stringify({ at: Date.now(), rows: rows.map(slimRow) }));
    try { fs.renameSync(slimTmp, slimPath); }
    catch { try { fs.copyFileSync(slimTmp, slimPath); } catch {} try { fs.unlinkSync(slimTmp); } catch {} }
  } catch {}
}
// Write-through: after a confirmed remote write, fold the change into the
// local mirror so every other worker sees it before the next daemon sync.
// `record` should be the response record when available; a {id,...patch}
// merge works for CAS patches (updated_date will be stale until next sync —
// point-reads anchor CAS anyway, so this is safe).
// Cross-process merge mutex — mirrorApply is get→merge→put across ~20
// worker processes; without a lock two writers can interleave reads and lose
// each other's record. mkdir is the atomic primitive on Windows.
export function withMirrorLock(name, fn) {
  const lock = `${mirrorPath(name)}.lock`;
  try { fs.mkdirSync(MIRROR_DIR, { recursive: true }); } catch {}
  for (let t = 0; ; t++) {
    try { fs.mkdirSync(lock); break; } catch {
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 30000) { fs.rmdirSync(lock); continue; } } catch {}
      if (t > 1000) return fn(); // ~5s fallback — never hang a worker on a dead lock
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.floor(Math.random() * 10));
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch {} }
}

// Local-pending ledger — mirrorApply/mirrorRemove effects live in the mirror
// before the outbox flushes them remotely. If the sync daemon then pulls a
// remote snapshot taken BEFORE that flush, a wholesale putMirror would roll
// the mirror back (apply-ready oscillated 741→654 this way). The ledger
// records which ids have local deltas; putMirrorSnapshot keeps the local row
// until the remote row's updated_date proves the write landed.
const pendingPath = (n) => `${mirrorPath(n)}.pending.json`;
function readPending(name) {
  try {
    const j = JSON.parse(fs.readFileSync(pendingPath(name), 'utf8'));
    return { upserts: j.upserts || {}, deletes: j.deletes || {} };
  } catch { return { upserts: {}, deletes: {} }; }
}
function writePending(name, p) {
  const cutoff = Date.now() - 24 * 3600 * 1000; // prune dead entries
  for (const bag of [p.upserts, p.deletes]) for (const [id, ts] of Object.entries(bag)) if (ts < cutoff) delete bag[id];
  try { fs.writeFileSync(pendingPath(name), JSON.stringify(p)); } catch {}
}

// Write-boundary office dedupe — the offices[] same-id corruption kept returning
// because any worker holding a pre-dedupe array writes the whole stale array
// back (last-write-wins). Every write path carrying offices[] gets deduped
// here so stale writers can't re-corrupt. Id-keyed only — name-merge is too
// aggressive for a boundary (distinct offices can share generic names).
export function dedupeOfficeRows(offices) {
  if (!Array.isArray(offices) || offices.length < 2) return offices;
  const out = []; const byId = new Map();
  let changed = false;
  for (const o of offices) {
    if (!o) { changed = true; continue; }
    const k = o.id ? `id:${o.id}` : null;
    const prev = k && byId.has(k) ? byId.get(k) : -1;
    if (prev < 0) { if (k) byId.set(k, out.length); out.push(o); continue; }
    const a = out[prev], b = o;
    const score = (x) => (x?.authority_verification_status === 'staff_verified' ? 100 : 0) + (x?.authority_roles || []).length + Object.keys(x || {}).length;
    const [keep, drop] = score(a) >= score(b) ? [a, b] : [b, a];
    const notApplicable = { ...(drop.not_applicable_roles || {}), ...(keep.not_applicable_roles || {}) };
    const roles = new Set([...(keep.authority_roles || []), ...(drop.authority_roles || [])].filter((r) => !notApplicable[r]));
    const unproven = new Set([...(keep.unproven_roles || []), ...(drop.unproven_roles || [])].filter((r) => !roles.has(r) && !notApplicable[r]));
    const merged = { ...drop, ...keep, authority_roles: [...roles] };
    if (Object.keys(notApplicable).length) merged.not_applicable_roles = notApplicable;
    if (unproven.size) merged.unproven_roles = [...unproven]; else delete merged.unproven_roles;
    for (const f of ['contact_phone', 'contact_email', 'contact_website', 'contact_address', 'contact_person', 'contact_notes', 'service_area']) {
      if (!String(merged[f] || '').trim() && String(drop[f] || '').trim()) merged[f] = drop[f];
    }
    out[prev] = merged; changed = true;
  }
  return changed ? out : offices;
}

export function mirrorApply(name, record) {
  name = slimBase(name) || name; // slim is a read view — writes always hit the base journal
  if (!record?.id) return false;
  if (Array.isArray(record.offices)) record = { ...record, offices: dedupeOfficeRows(record.offices) };
  writeMirrorDb('sync', name, () => mirrorDbSync(name));
  return withMirrorLock(name, () => {
    writeMirrorDb('sync', name, () => mirrorDbSync(name, true));
    const at = Date.now();
    try { fs.appendFileSync(journalPath(name), JSON.stringify({ id: record.id, row: record, t: at }) + '\n'); } catch { return false; }
    const p = readPending(name);
    p.upserts[record.id] = at; delete p.deletes[record.id];
    writePending(name, p);
    writeMirrorDb('apply', name, () => mirrorDbApply(name, record, at, { baseOnly: true }));
    // Safety valve: a journal that outgrows the base means the sync daemon is
    // dead — fold inline so reads stay cheap and data stays durable.
    try { if (fs.statSync(journalPath(name)).size > 40 * 1024 * 1024) { const m = getMirror(name); if (m) putMirror(name, m.rows); } } catch {}
    return true;
  });
}
export function mirrorRemove(name, id) {
  name = slimBase(name) || name;
  writeMirrorDb('sync', name, () => mirrorDbSync(name));
  return withMirrorLock(name, () => {
    writeMirrorDb('sync', name, () => mirrorDbSync(name, true));
    const at = Date.now();
    try { fs.appendFileSync(journalPath(name), JSON.stringify({ id, del: true, t: at }) + '\n'); } catch { return false; }
    const p = readPending(name);
    p.deletes[id] = at; delete p.upserts[id];
    writePending(name, p);
    writeMirrorDb('remove', name, () => mirrorDbRemove(name, id, at));
    return true;
  });
}
// Daemon snapshot write — the ONLY path bulk remote reads should land through.
// Preserves rows whose local state is newer than the incoming snapshot so a
// sync taken mid-outbox never rolls back unflushed promotions/deletes.
export function putMirrorSnapshot(name, rows) {
  return withMirrorLock(name, () => {
    const p = readPending(name);
    const cur = getMirror(name);
    const localById = new Map((cur?.rows || []).map((r) => [r.id, r]));
    const remoteAt = (r) => entityTimeMs(r?.updated_date);
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      const id = r?.id;
      if (!id) { out.push(r); continue; }
      seen.add(id);
      if (p.deletes[id] && remoteAt(r) <= p.deletes[id]) continue; // locally deleted, remote still stale
      if (p.upserts[id] && remoteAt(r) <= p.upserts[id]) { out.push(localById.get(id) || r); continue; }
      delete p.upserts[id]; delete p.deletes[id]; // remote is as-new — the write landed
      out.push(r);
    }
    // Unflushed creates missing from remote — keep the local row.
    for (const [id] of Object.entries(p.upserts)) {
      if (!seen.has(id) && localById.has(id)) out.push(localById.get(id));
    }
    writePending(name, p);
    putMirror(name, out, { fold: false }); // localById already carried journal rows
    return true;
  });
}
// Mirror-first read: fresh mirror → rows immediately. Stale/missing → caller's
// remoteSync() (a full read) then putMirror. `remoteSync` must return rows or
// null on failure (never [] for failure).
export async function mirrorRead(name, maxAgeMs, remoteSync) {
  const m = getMirror(name);
  if (m && Date.now() - m.at < maxAgeMs) return m.rows;
  const rows = await remoteSync();
  if (rows === null) return m ? m.rows : null; // serve stale over nothing
  // Lock around the write: putMirror folds+truncates the journal, and a
  // mirrorApply append between fold and unlink must not get lost.
  withMirrorLock(name, () => putMirror(name, rows));
  return rows;
}
