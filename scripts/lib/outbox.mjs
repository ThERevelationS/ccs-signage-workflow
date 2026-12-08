// Local write outbox — workers enqueue entity writes here instead of calling
// staffEntityWrite directly. One flusher daemon drains FIFO at a capped rate
// so the fleet's aggregate write volume can't starve the live site's entity
// budget (the "app-level read volume" + per-caller 140/60s the site shares).
import fs from 'node:fs';
import path from 'node:path';
import { mirrorApply, dedupeOfficeRows } from './entity-mirror.mjs';
import { countJsonlLines } from './bounded-files.mjs';
import { filterArchivedOffices, mergeLocalityWriteData, isArchiveRestoreWrite } from './office-archive.mjs';

export const OUTBOX = '.audit-work/outbox.jsonl';
export const OUTBOX_DONE = '.audit-work/outbox-done.jsonl';
export const OUTBOX_ERR = '.audit-work/outbox-errors.jsonl';
export const OUTBOX_CORRUPT = '.audit-work/outbox-corrupt.jsonl';

// Structural equality without object key-order noise. Arrays stay ordered
// (offices[] order is meaningful), object keys are not.
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqual(a[k], b[k])) return false;
  return true;
}

// Done/error journals are append-only forensic records, not operational
// inputs. Rotate them before they can reach V8's string-allocation ceiling
// again. Same-day archives intentionally overwrite (the day is the unit of
// retention); keep at most `keep` archives per journal.
export const JOURNAL_ROTATE_BYTES = 20 * 1024 * 1024;
export const JOURNAL_ARCHIVES_KEPT = 5;
// Backlog-adaptive write cap. The configured rate remains the low-water pace;
// a deep backlog may use up to maxRate, while a nearly-empty queue drops back
// to the gentle baseline. Batch latency means the effective rate is lower than
// these nominal record/minute caps (observed ~20–30s per 100-write invoke).
export function flusherRateForDepth(depth, baseRate = 35, maxRate = 120) {
  const want = depth >= 2500 ? 120 : depth >= 1000 ? 90 : depth >= 250 ? 60 : baseRate;
  return Math.max(1, Math.min(maxRate, Math.max(baseRate, want)));
}
export function journalArchivePath(file, date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  return file.replace(/\.jsonl$/, `-archived-${day}.jsonl`);
}
export function rotateJournalIfBig(file, { maxBytes = JOURNAL_ROTATE_BYTES, keep = JOURNAL_ARCHIVES_KEPT, now = new Date() } = {}) {
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size <= maxBytes) return false;
    const archive = journalArchivePath(file, now);
    try { fs.rmSync(archive, { force: true }); } catch {}
    try {
      try { fs.renameSync(file, archive); } catch {}
    } catch {
      // Windows can transiently deny a rename while another process has the
      // file open for reading. Copy+truncate preserves the rotation invariant;
      // the only writers are in this flusher process, so there is no append race.
      try { fs.copyFileSync(file, archive); fs.writeFileSync(file, ''); } catch { return false; }
    }
    // Retention cap: exact journal prefix + dated suffix only. Sorting the
    // ISO-date names is chronological; mtimes are only a tie-breaker.
    const dir = path.dirname(file), base = path.basename(file).replace(/\.jsonl$/, '');
    const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-archived-\\d{4}-\\d{2}-\\d{2}\\.jsonl$`);
    const archives = fs.readdirSync(dir).filter((f) => re.test(f)).sort();
    for (const old of archives.slice(0, Math.max(0, archives.length - keep))) {
      try { fs.rmSync(path.join(dir, old), { force: true }); } catch {}
    }
    return true;
  } catch { return false; }
}

// Cross-process append mutex — 20+ workers appendFileSync the same file; a
// torn line would otherwise poison the FIFO head forever. mkdir is the only
// atomic cross-process lock primitive that works on Windows.
const sleepSync = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {} };
// Windows: rename-over-existing throws EPERM while any AV/indexer/reader holds
// the target. These callers run inside the outbox mutex (writers serialized)
// and torn writes are already journaled/recoverable, so retry then fall back
// to a direct write rather than crashing the flusher.
function safeRenameSync(tmp, dest) {
  let lastErr = null;
  for (let i = 0; i < 5; i++) {
    try { fs.renameSync(tmp, dest); return; }
    catch (e) { lastErr = e; if (!/EPERM|EBUSY/i.test(String(e?.code || e))) break; sleepSync(150 * (i + 1)); }
  }
  fs.writeFileSync(dest, fs.readFileSync(tmp));
  try { fs.rmSync(tmp, { force: true }); } catch {}
}
const LOCK = '.audit-work/outbox-mutex';
function withLock(fn) {
  try { fs.mkdirSync('.audit-work', { recursive: true }); } catch {}
  for (let t = 0; ; t++) {
    try { fs.mkdirSync(LOCK); break; } catch {
      // Stale-lock break: a crashed writer leaves the dir behind.
      try { if (Date.now() - fs.statSync(LOCK).mtimeMs > 30000) { fs.rmdirSync(LOCK); continue; } } catch {}
      if (t > 2000) throw new Error('timed out acquiring outbox mutex');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.floor(Math.random() * 10));
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(LOCK); } catch {} }
}

// Schema enum for office authority_roles (base44/entities/PermitLocality.jsonc).
// Anything else — measured in production 2026-12-05: sign_permit_2, zoning_2,
// electrical_inspection_2/3, electrical_permit_2 — makes remote validation
// reject the ENTIRE locality update, which write-blocked 4 localities into
// infinite re-promotion loops (Cass Township re-promoted 18x in 5h). Suffixed
// variants are duplication artifacts of their base role: map back to base,
// drop the unrecognizable, dedupe. Losing the suffix loses nothing — the
// suffix never carried meaning beyond its base.
const VALID_OFFICE_ROLES = new Set(['sign_permit', 'zoning', 'building', 'electrical', 'electrical_permit', 'electrical_inspection', 'right_of_way', 'historic_review', 'planning', 'transportation', 'other']);
const cleanRoles = (roles) => {
  if (!Array.isArray(roles)) return roles;
  const out = [];
  for (const r of roles) {
    if (VALID_OFFICE_ROLES.has(r)) { if (!out.includes(r)) out.push(r); continue; }
    const base = String(r || '').replace(/_\d+$/, '');
    if (VALID_OFFICE_ROLES.has(base)) { if (!out.includes(base)) out.push(base); }
    // fully unrecognized roles drop — they can never validate or mean anything
  }
  return out;
};

export const sanitizeOffice = (o) => {
  if (!o || typeof o !== 'object') return o;
  let out = o;
  // field_confidence is a schema-typed dict; "" and other non-dict values make
  // remote validation reject the whole update.
  if ('field_confidence' in out
    && !(out.field_confidence === null || (typeof out.field_confidence === 'object' && !Array.isArray(out.field_confidence)))) {
    out = { ...out, field_confidence: null };
  }
  if (Array.isArray(out.authority_roles)) {
    // not_applicable_roles is authoritative: a covered/NA role must never ride
    // in the active role array in the same write. Full-array writers can carry
    // both transiently when stale research is merged over a fresh cascade.
    const active = out.authority_roles.filter((r) => !out.not_applicable_roles?.[r]);
    if (active.length !== out.authority_roles.length) out = { ...out, authority_roles: active };
    const cleaned = cleanRoles(out.authority_roles);
    if (cleaned.length !== out.authority_roles.length || cleaned.some((r, i) => r !== out.authority_roles[i])) out = { ...out, authority_roles: cleaned };
  }
  return out;
};

// Make every PermitLocality write internally archive-consistent before it can
// reach the queue or the remote gateway. This is a boundary invariant, not a
// merge rule: if the writer itself carried the archive array, no office matching
// one of those tombstones may ride in the same full offices[] replacement.
export function sanitizeLocalityWriteData(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.offices)) return data;
  const offices = filterArchivedOffices(data.offices, data.archived_offices).offices;
  return { ...data, offices: dedupeOfficeRows(offices).map(sanitizeOffice) };
}

export function enqueue(rec) {
  // rec: {entity, op, id, query, data, mirror, note}
  // Write-boundary office dedupe/archive filtering: a stale writer's full
  // offices[] can't re-introduce same-id rows or offices its own archive retires.
  if (rec?.entity === 'PermitLocality' && Array.isArray(rec?.data?.offices)) {
    rec = { ...rec, data: sanitizeLocalityWriteData(rec.data) };
  }
  const line = JSON.stringify({ at: Date.now(), attempts: 0, ...rec });
  withLock(() => fs.appendFileSync(OUTBOX, line + '\n'));
  // Workers see their own write immediately via the mirror — the flush to
  // remote is the only part that waits.
  if (rec.mirror && (rec.data?.id || rec.id)) {
    mirrorApply(rec.mirror, { id: rec.data?.id || rec.id, ...(rec.data || {}) });
  }
  return true;
}

export function outboxDepth() {
  // Advisory depth only — exact while small, size-estimated when the queue is
  // large. Never use this as a correctness input; it exists so throttles and
  // dashboards don't materialize an unbounded queue just to count it.
  try { return countJsonlLines(OUTBOX).count; } catch { return 0; }
}

// Point lookup for pending update writes against one entity row. Full-array
// locality writes are asynchronous for minutes under backlog; writers that are
// about to enqueue another replacement for the same row need these patches or
// they silently clobber a retirement/promotion still waiting for the flusher.
// The id substring prefilter keeps this cheap even on a multi-MB outbox — only
// plausible lines pay JSON.parse.
export function readPendingWritesFor(entity, id, { file = OUTBOX } = {}) {
  if (!entity || !id) return [];
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const rows = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line || !line.includes(id)) continue;
    let rec = null;
    try { rec = JSON.parse(line); } catch { continue; }
    if (rec?.entity !== entity || rec?.op !== 'update') continue;
    if (rec.id !== id && rec.query?.id !== id) continue;
    rows.push({ rec, index });
  }
  return rows
    .sort((a, b) => ((a.rec.at || 0) - (b.rec.at || 0)) || (a.index - b.index))
    .map((x) => x.rec);
}

// Pop `limit` pending writes FIFO; remaining entries are written back first so
// a crash mid-drain can't lose queued work (done/error lines append to their
// own journals — nothing is silently dropped).
export function takeBatch(limit, saveInflight) {
  // Locked read+rewrite: an enqueue landing between the read and the
  // writeFileSync would be silently lost otherwise (the clobber race).
  return withLock(() => {
    let lines = [];
    try { lines = fs.readFileSync(OUTBOX, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; }
    if (!lines.length) return [];
    // Priority lane: recs marked priority:1 drain ahead of the FIFO bulk, but
    // not forever. While the verification sweep runs, almost every locality
    // write is priority — uncapped priority starved month-old non-priority
    // research/queue writes at the tail. Reserve 20% of each mixed batch for
    // ordinary FIFO records; unused slots flow back to priority. priority:2
    // is the hot promotion lane inside that share, so a fresh verified office
    // is not trapped behind hundreds of cascade/gap maintenance writes.
    const hot = [], normalPri = [], fifo = [], corrupt = [], parsed = [], highest = new Map();
    for (const l of lines) {
      let rec; try { rec = JSON.parse(l); } catch { corrupt.push(l); continue; }
      const key = rec.id ? JSON.stringify([rec.entity, rec.id]) : null;
      parsed.push([l, rec, key]);
      if (key) highest.set(key, Math.max(highest.get(key) || 0, rec.priority || 0));
    }
    for (const [l, rec, key] of parsed) {
      // Never let a hot full-row replacement pass an older one for that row;
      // the older offices[] would be flushed last and undo the promotion.
      const priority = key ? highest.get(key) : rec.priority;
      if (priority >= 2) hot.push(l);
      else if (priority) normalPri.push(l);
      else fifo.push(l);
    }
    const pri = hot.concat(normalPri);
    const priCap = fifo.length ? Math.ceil(limit * 0.8) : limit;
    let priTake = Math.min(pri.length, priCap);
    let fifoTake = Math.min(fifo.length, limit - priTake);
    const extraPri = Math.min(pri.length - priTake, limit - priTake - fifoTake);
    priTake += Math.max(0, extraPri);
    const batch = pri.slice(0, priTake).concat(fifo.slice(0, fifoTake));
    const rest = pri.slice(priTake).concat(fifo.slice(fifoTake));
    const batchRecs = [];
    for (const l of batch) { try { batchRecs.push(JSON.parse(l)); } catch { corrupt.push(l); } }
    // Corrupt lines (torn concurrent writes) go to a side journal — preserved
    // for recovery instead of silently dropped or re-blocking the head forever.
    if (corrupt.length) fs.appendFileSync(OUTBOX_CORRUPT, corrupt.join('\n') + '\n');
    if (batchRecs.length) saveInflight?.(batchRecs);
    const tmp = `${OUTBOX}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, rest.length ? rest.join('\n') + '\n' : '');
    safeRenameSync(tmp, OUTBOX);
    return batchRecs;
  });
}

// Locked tail-append for flusher requeues — same guarantee as enqueue without
// resetting the attempts counter.
export function requeueTail(rec) {
  withLock(() => fs.appendFileSync(OUTBOX, JSON.stringify(rec) + '\n'));
}

export function journal(file, rec) {
  try {
    if (file === OUTBOX_DONE || file === OUTBOX_ERR) rotateJournalIfBig(file);
    fs.appendFileSync(file, JSON.stringify({ flushed_at: Date.now(), ...rec }) + '\n');
  } catch {}
}

// Compact the FIFO: N workers re-write the same rows constantly (queue status
// closes, repeated index creates), so most pending lines are superseded by a
// later write to the same target. Updates to the same id merge their $set
// fields (later wins — no field is lost); duplicate creates collapse to the
// latest content per content-key. Locked read+rewrite, same as takeBatch.
const mergeSet = (a, b) => {
  if (!a && !b) return undefined;
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) out[k] = k === '$set' ? { ...(a?.$set || {}), ...(v || {}) } : v;
  return out;
};
export function compactOutbox() {
  return withLock(() => {
    let lines = [];
    try { lines = fs.readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean); } catch { return { before: 0, after: 0, dropped: 0 }; }
    const before = lines.length;
    const slots = new Map(); // key -> rec (merged/latest)
    const order = [];        // first-seen key order preserves FIFO semantics
    for (const l of lines) {
      let rec; try { rec = JSON.parse(l); } catch { return { before, after: before, dropped: 0 }; } // let takeBatch journal the original bytes
      let k = null;
      if (rec.op === 'update' && (rec.id || rec.query)) k = `${rec.entity}|u|${rec.id || JSON.stringify(rec.query)}`;
      else if (rec.op === 'create' && rec.entity === 'PermitLookupIndex' && rec.data?.address_key) k = `${rec.entity}|c|${rec.data.address_key}`;
      if (!k) { const pk = `p|${order.length}`; slots.set(pk, rec); order.push(pk); continue; }
      const prev = slots.get(k);
      if (!prev) { slots.set(k, rec); order.push(k); continue; }
      if (rec.op === 'update') {
        prev.data = rec.entity === 'PermitLocality'
          ? mergeLocalityWriteData(prev.data || {}, rec.data || {}, { archiveRestore: isArchiveRestoreWrite(rec) })
          : { ...(prev.data || {}), ...(rec.data || {}) };
        prev.update = mergeSet(prev.update, rec.update);
        prev.at = rec.at ?? prev.at;
        prev.note = rec.note || prev.note;
        prev.priority = Math.max(prev.priority || 0, rec.priority || 0); // a hot write merging into ordinary/priority traffic keeps its hottest lane
        prev.mirror = rec.mirror || prev.mirror; // compaction must not strip write-through metadata
        if (rec.archive_restore) prev.archive_restore = true;
      } else slots.set(k, rec); // latest create wins
    }
    const out = order.map((k) => slots.get(k)).filter(Boolean);
    if (out.length !== before) {
      const tmp = `${OUTBOX}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, out.map((r) => JSON.stringify(r)).join('\n') + '\n');
      safeRenameSync(tmp, OUTBOX);
    }
    return { before, after: out.length, dropped: before - out.length };
  });
}
