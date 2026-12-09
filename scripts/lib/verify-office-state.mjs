// Shared verification office-state store.
//
// The monolithic verify-office-state.json predates fleet slicing and is kept
// only as a legacy/backstop snapshot. Live verifier instances write one tiny
// shard per office under verify-office-state/. Every consumer must read the
// merged view: legacy rows as the base, shard rows winning when newer. This
// module keeps a per-process cache so researchers do not reparse thousands of
// shards on every work loop; writes through this module update the cache
// immediately.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';

export const OFFICE_STATE_FILE = '.audit-work/verify-office-state.json';
export const OFFICE_STATE_DIR = '.audit-work/verify-office-state';

export function officeShardPath(key) {
  return path.join(OFFICE_STATE_DIR, `${encodeURIComponent(key)}.json`);
}

export function officeKeyFromShardFile(file) {
  if (!String(file || '').endsWith('.json')) return null;
  try { return decodeURIComponent(String(file).slice(0, -5)); } catch { return null; }
}

export function officeKeyFor(localityId, office = {}) {
  return `${localityId}:${office.id || office.name || ''}`;
}

// Newer comparison is deliberately layered: records rewritten in the same
// second used to clobber one another. An evaluated row (has reasons) beats an
// unevaluated carry-forward at the same timestamp; more attempts and richer
// detail then break remaining ties.
export function newerOfficeRecord(a, b) {
  if (!a) return b;
  if (!b) return a;
  const at = (r) => Date.parse(r?.last_at || '') || Date.parse(r?.last_attempt_at || '') || 0;
  const ta = at(a), tb = at(b);
  if (ta !== tb) return ta > tb ? a : b;
  const ea = (a.reasons || []).length ? 1 : 0, eb = (b.reasons || []).length ? 1 : 0;
  if (ea !== eb) return ea > eb ? a : b;
  if ((a.attempts || 0) !== (b.attempts || 0)) return (a.attempts || 0) > (b.attempts || 0) ? a : b;
  return String(JSON.stringify(a)).length >= String(JSON.stringify(b)).length ? a : b;
}

function readJsonFile(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}
function sigFor(file) {
  try { const s = statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return null; }
}

let cache = null;
let cacheAt = 0;
const CACHE_TTL_MS = 15000;

function parseLegacy() {
  const obj = readJsonFile(OFFICE_STATE_FILE);
  return obj?.offices && typeof obj.offices === 'object' ? obj.offices : {};
}

function emptyCache() {
  return {
    legacySig: undefined,
    legacy: {},
    files: new Map(), // file -> {sig,key,rec}
    fileByKey: new Map(), // key -> file
    merged: {},
  };
}

function applyShardToMerged(state, key) {
  const legacy = state.legacy[key] || null;
  const file = state.fileByKey.get(key);
  const shard = file ? state.files.get(file)?.rec || null : null;
  const best = newerOfficeRecord(legacy, shard);
  if (best) state.merged[key] = best;
  else delete state.merged[key];
}

function rebuildMerged(state) {
  const merged = {};
  for (const [key, rec] of Object.entries(state.legacy)) if (rec) merged[key] = rec;
  state.fileByKey = new Map();
  for (const [file, entry] of state.files.entries()) {
    if (!entry.key || !entry.rec) continue;
    state.fileByKey.set(entry.key, file);
    merged[entry.key] = newerOfficeRecord(merged[entry.key], entry.rec);
  }
  state.merged = merged;
}

function refreshOfficeStateCache({ force = false } = {}) {
  const now = Date.now();
  if (cache && !force && now - cacheAt < CACHE_TTL_MS) return cache;
  if (!cache) cache = emptyCache();

  const legacySig = sigFor(OFFICE_STATE_FILE);
  let rebuildAll = false;
  if (legacySig !== cache.legacySig) {
    cache.legacy = legacySig ? parseLegacy() : {};
    cache.legacySig = legacySig;
    rebuildAll = true;
  }

  let names = [];
  try { names = readdirSync(OFFICE_STATE_DIR).filter((n) => n.endsWith('.json')); } catch { names = []; }
  const seen = new Set(names);
  for (const [file, entry] of [...cache.files.entries()]) {
    if (!seen.has(file)) {
      cache.files.delete(file);
      if (cache.fileByKey.get(entry.key) === file) cache.fileByKey.delete(entry.key);
      if (!rebuildAll) applyShardToMerged(cache, entry.key);
    }
  }
  for (const file of names) {
    const full = path.join(OFFICE_STATE_DIR, file);
    const sig = sigFor(full);
    if (!sig) continue;
    const prev = cache.files.get(file);
    if (prev?.sig === sig && !rebuildAll) continue;
    const key = officeKeyFromShardFile(file);
    const rec = key ? readJsonFile(full) : null;
    if (key && rec) {
      cache.files.set(file, { sig, key, rec });
      cache.fileByKey.set(key, file);
      if (!rebuildAll) applyShardToMerged(cache, key);
    } else if (prev) {
      cache.files.delete(file);
      if (cache.fileByKey.get(prev.key) === file) cache.fileByKey.delete(prev.key);
      if (!rebuildAll) applyShardToMerged(cache, prev.key);
    }
  }
  if (rebuildAll) rebuildMerged(cache);
  cacheAt = now;
  return cache;
}

export function loadOfficeState({ force = false } = {}) {
  const state = refreshOfficeStateCache({ force });
  return { offices: state.merged };
}

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function writeOfficeStateRecord(key, rec) {
  mkdirSync(OFFICE_STATE_DIR, { recursive: true });
  const full = officeShardPath(key);
  const tmp = `${full}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(rec) + '\n');
  // Windows transiently refuses renames while the indexer/antivirus or a
  // sibling worker holds the destination open (EPERM). The record is small
  // and rewritten every pass, so retry briefly and then fall back to a direct
  // overwrite — dropping the row entirely is worse than a non-atomic write.
  let renamed = false;
  for (let attempt = 0; attempt < 5 && !renamed; attempt++) {
    try { renameSync(tmp, full); renamed = true; } catch (error) {
      if (error?.code !== 'EPERM' && error?.code !== 'EBUSY') break;
      sleepSync(25 * (attempt + 1));
    }
  }
  if (!renamed) {
    try { writeFileSync(full, readFileSync(tmp)); } catch {}
    try { unlinkSync(tmp); } catch {}
  }
  if (cache) {
    const file = path.basename(full);
    const sig = sigFor(full);
    if (sig) { cache.files.set(file, { sig, key, rec }); cache.fileByKey.set(key, file); }
    applyShardToMerged(cache, key);
    cacheAt = Date.now();
  }
}

export function flushOfficeStateRecords(st, dirtyKeys) {
  let n = 0;
  for (const key of dirtyKeys) {
    if (!st.offices[key]) continue;
    writeOfficeStateRecord(key, st.offices[key]);
    n++;
  }
  return n;
}
