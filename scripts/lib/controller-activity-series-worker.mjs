// Lightweight per-minute completion-series worker for the desktop Overview.
// This is deliberately separate from the heavyweight controller metrics
// worker: review-queue assembly can legitimately take minutes under load, but
// these tiny append-only log reads must stay fresh.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const ACTIVITY_SERIES_MINUTES = 60;
const ACTIVITY_SERIES_KEYS = ['research_outcomes', 'usable_evidence', 'ai_extractions_accepted', 'offices_verified', 'recycling_settled'];

function blankActivityBucket(minute) {
  const bucket = { minute, t: minute * 60000 };
  for (const key of ACTIVITY_SERIES_KEYS) bucket[key] = 0;
  return bucket;
}

export function createActivitySeriesRing(minutes = ACTIVITY_SERIES_MINUTES) {
  const size = Math.max(1, Math.floor(Number(minutes)) || ACTIVITY_SERIES_MINUTES);
  return { minutes: size, slots: Array.from({ length: size }, () => null), newestMinute: null };
}

export function recordActivitySeriesEvent(ring, kind, at, count = 1) {
  const stamp = typeof at === 'number' ? at : Date.parse(at || '');
  const amount = Math.floor(Number(count));
  if (!ring || !ACTIVITY_SERIES_KEYS.includes(kind) || !Number.isFinite(stamp) || stamp <= 0 || !Number.isFinite(amount) || amount <= 0) return false;
  const minute = Math.floor(stamp / 60000);
  if (ring.newestMinute == null || minute > ring.newestMinute) ring.newestMinute = minute;
  if (minute < ring.newestMinute - ring.minutes + 1) return false;
  const slotIndex = ((minute % ring.minutes) + ring.minutes) % ring.minutes;
  let slot = ring.slots[slotIndex];
  if (!slot || slot.minute !== minute) {
    slot = blankActivityBucket(minute);
    ring.slots[slotIndex] = slot;
  }
  slot[kind] += amount;
  return true;
}

export function activitySeriesSnapshot(ring, now = Date.now()) {
  const minutes = ring?.minutes || ACTIVITY_SERIES_MINUTES;
  const endMinute = Math.floor(now / 60000);
  const startMinute = endMinute - minutes + 1;
  const buckets = [];
  const totals = Object.fromEntries(ACTIVITY_SERIES_KEYS.map((key) => [key, 0]));
  for (let minute = startMinute; minute <= endMinute; minute++) {
    const slotIndex = ((minute % minutes) + minutes) % minutes;
    const slot = ring?.slots?.[slotIndex];
    const live = slot && slot.minute === minute ? slot : null;
    const bucket = { t: minute * 60000 };
    for (const key of ACTIVITY_SERIES_KEYS) {
      bucket[key] = live?.[key] || 0;
      totals[key] += bucket[key];
    }
    buckets.push(bucket);
  }
  return { at: new Date(now).toISOString(), window: `last_${minutes}_minutes`, bucket_minutes: 1, buckets, totals };
}

// Incremental JSONL tail reader. First use backfills a bounded tail (enough
// for the one-hour chart); later calls stat first and read only appended bytes.
function createIncrementalJsonlReader(file, initialBytes) {
  let offset = 0;
  let carry = '';
  let initialized = false;
  return function readNewRows() {
    let stat;
    try { stat = statSync(file); } catch { return []; }
    if (!stat.isFile()) return [];
    let start = offset;
    let skipPartial = false;
    if (!initialized || stat.size < offset) {
      start = Math.max(0, stat.size - initialBytes);
      carry = '';
      skipPartial = start > 0;
      initialized = true;
    }
    if (stat.size <= start) {
      offset = stat.size;
      return [];
    }
    const length = stat.size - start;
    try {
      const fd = openSync(file, 'r');
      let buffer;
      try {
        buffer = Buffer.alloc(length);
        let done = 0;
        while (done < length) {
          const got = readSync(fd, buffer, done, length - done, start + done);
          if (!got) break;
          done += got;
        }
        buffer = buffer.subarray(0, done);
      } finally { closeSync(fd); }
      offset = stat.size;
      const lines = (carry + buffer.toString('utf8')).split('\n');
      carry = lines.pop() || '';
      if (skipPartial) lines.shift();
      return lines.filter(Boolean).flatMap((line) => {
        try { return [JSON.parse(line)]; } catch { return []; }
      });
    } catch { return []; }
  };
}

function activityEventStamp(row) {
  if (typeof row?.t === 'number') return row.t;
  if (typeof row?.at === 'number') return row.at;
  return Date.parse(row?.t || row?.at || '');
}

function recyclingSettledCount(detail) {
  const text = String(detail || '');
  const passed = Number(/\bpassed (\d+)/.exec(text)?.[1]) || 0;
  const failed = Number(/\bfailed (\d+)/.exec(text)?.[1]) || 0;
  const timeouts = Number(/\btimeouts? (\d+)/.exec(text)?.[1]) || 0;
  return passed + failed + timeouts;
}

if (parentPort) {
  const { auditDir, eventsFile } = workerData;
  const ring = createActivitySeriesRing(ACTIVITY_SERIES_MINUTES);
  const readers = {
    researchOutcomes: createIncrementalJsonlReader(path.join(auditDir, 'research-outcomes.jsonl'), 4 * 1024 * 1024),
    events: createIncrementalJsonlReader(eventsFile, 2 * 1024 * 1024),
    promotions: createIncrementalJsonlReader(path.join(auditDir, 'verify-promotions.jsonl'), 512 * 1024),
  };

  function refresh() {
    try {
      for (const row of readers.researchOutcomes()) {
        const stamp = activityEventStamp(row);
        recordActivitySeriesEvent(ring, 'research_outcomes', stamp);
        if (row?.evidence_found === true) recordActivitySeriesEvent(ring, 'usable_evidence', stamp);
      }
      for (const row of readers.events()) {
        const stamp = activityEventStamp(row);
        if (row?.stage === 'ai_extract_accepted') recordActivitySeriesEvent(ring, 'ai_extractions_accepted', stamp);
        else if (row?.stage === 'review_recycle_pass') {
          const settled = recyclingSettledCount(row.detail);
          if (settled > 0) recordActivitySeriesEvent(ring, 'recycling_settled', stamp, settled);
        }
      }
      for (const row of readers.promotions()) recordActivitySeriesEvent(ring, 'offices_verified', activityEventStamp(row));
      parentPort.postMessage(activitySeriesSnapshot(ring, Date.now()));
    } catch (error) {
      parentPort.postMessage({ at: new Date().toISOString(), error: String(error?.message || error), buckets: [] });
    }
  }

  refresh();
  setInterval(refresh, 1000);
}
