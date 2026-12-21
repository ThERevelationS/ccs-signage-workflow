import { useQuery } from "@tanstack/react-query";
import { queryClientInstance } from "@/lib/query-client";
import { invokeFleet, isFleetCoolingDown } from "@/components/fleet/fleetInvoke";
import { isPlatformRateLimit } from "@/api/requestGovernor.mjs";
import { getSessionToken } from "@/components/auth/EmailGate";

export const ALL_WORK_ORDERS_KEY = ["workOrders", "all"];
export const ALL_ORDERS_KEY = ["orders", "all"];

// Shared row store for the app's biggest tables. Every consumer — board pages,
// spreadsheets, schedulers — reads through boardFeed instead of paging the
// entity API, which keeps the heavy smartsheet/work_notes blobs off the wire
// (~70% smaller) and turns steady-state refreshes into single updated_date
// delta reads instead of full-table re-pages that exhausted the entity_list
// rate budget and surfaced as 500s.
const FEED_ENTITIES = {
  WorkOrder: { queryKey: ALL_WORK_ORDERS_KEY },
  Order: { queryKey: ALL_ORDERS_KEY },
};

const boardState = new Map();
const stateFor = (entity) => {
  if (!boardState.has(entity)) {
    boardState.set(entity, {
      rows: new Map(),
      cursor: "",
      fullSyncAt: 0,
      inFlight: null,
      generation: 0,
      hydrated: false,
      // True when the last FULL pull hit the backend row cap — the row set is
      // then the first N rows, not the whole table. Boards read this through
      // the meta key/hook below and show an honest "showing first N" notice
      // instead of silently presenting a partial board as complete.
      truncated: false,
    });
  }
  return boardState.get(entity);
};

// --- Cross-session persistence + cross-tab sharing ----------------------------------
// Every reload used to pay a full boardFeed pull (~3k rows) before painting.
// Snapshots persist to IndexedDB and broadcast to sibling tabs, so a fresh
// load paints from the last snapshot instantly and only delta-syncs upstream.
const IDB_NAME = 'ccs-board-cache';
const IDB_STORE = 'snapshots';
const boardChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ccs-board-sync') : null;
let idbPromise = null;
const idb = () => (idbPromise ||= new Promise((resolve) => {
  try {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  } catch { resolve(null); }
}));
async function idbRead(entity) {
  const db = await idb();
  if (!db) return null;
  return new Promise((resolve) => {
    const req = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(entity);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}
async function idbWrite(entity, state) {
  const db = await idb();
  if (!db) return;
  try {
    db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE)
      .put({ rows: state.rows, cursor: state.cursor, fullSyncAt: state.fullSyncAt, truncated: state.truncated === true, savedAt: Date.now() }, entity);
  } catch { /* quota or serialization failures are non-fatal */ }
}
const publishSnapshot = (entity, state) => {
  const key = FEED_ENTITIES[entity]?.queryKey;
  if (key) queryClientInstance.setQueryData(key, [...state.rows.values()]);
  // Boards subscribe to this meta key for the honest completeness flag.
  queryClientInstance.setQueryData(boardMetaKey(entity), getBoardFeedMeta(entity));
  try {
    boardChannel?.postMessage({ type: 'snapshot', entity, rows: state.rows, cursor: state.cursor, fullSyncAt: state.fullSyncAt, truncated: state.truncated === true });
  } catch { /* cross-context clone failures are non-fatal */ }
};
async function ensureHydrated(entity) {
  const state = stateFor(entity);
  if (state.hydrated) return;
  state.hydrated = true;
  const snap = await idbRead(entity).catch(() => null);
  if (snap?.rows instanceof Map && snap.rows.size > 0 && state.rows.size === 0) {
    state.rows = snap.rows;
    state.cursor = snap.cursor || '';
    state.fullSyncAt = snap.fullSyncAt || 0;
    state.truncated = snap.truncated === true;
    publishSnapshot(entity, state);
    return;
  }
  if (boardChannel) {
    try {
      boardChannel.postMessage({ type: 'request', entity });
    } catch { /* clone failures are non-fatal */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}
if (boardChannel) {
  boardChannel.onmessage = (event) => {
    const msg = event?.data || {};
    if (!FEED_ENTITIES[msg.entity]) return;
    const state = stateFor(msg.entity);
    if (msg.type === 'snapshot' && msg.rows instanceof Map && state.rows.size === 0) {
      state.rows = msg.rows;
      state.cursor = msg.cursor || '';
      state.fullSyncAt = msg.fullSyncAt || 0;
      state.truncated = msg.truncated === true;
      publishSnapshot(msg.entity, state);
    } else if (msg.type === 'request' && state.rows.size > 0) {
      publishSnapshot(msg.entity, state);
    }
  };
}
// A full re-sync on a timer is the safety net for hard deletes and any row a
// delta pass could not surface; delta sync alone cannot observe removals.
// Full resyncs re-pull the entire table (~3.1k rows) and are the dominant
// entity-read volume for warm sessions. 30 minutes keeps the board honest
// while cutting steady-state feed traffic ~3x vs the old 10-minute cadence;
// a truncated delta still forces a resync immediately.
const FULL_RESYNC_MS = 30 * 60 * 1000;

const rowUpdatedDate = (row) => String(row?.updated_date || row?.created_date || "");

async function boardFeed(payload) {
  const res = await invokeFleet("boardFeed", payload);
  const data = res?.data || res;
  if (!data || !Array.isArray(data.rows)) {
    throw new Error("Board data could not be verified completely.");
  }
  return data;
}

async function fetchFeedRows(entity, { forceFull = false, preferSnapshot = false } = {}) {
  const state = stateFor(entity);
  // Guests must never hydrate from the persisted snapshot — that cache holds
  // the last signed-in session's board and would leak it to a signed-out tab
  // on a shared device. Guests get an empty board, same as the gateways give.
  if (!getSessionToken()) return [];
  if (state.inFlight && preferSnapshot && !forceFull) {
    // A snapshot-first caller declares tolerance for slightly older data, so
    // it may join a running refresh: hydration first, then the in-flight pass
    // when nothing has hydrated yet. It never starts a duplicate pull.
    await (state.hydratePromise || Promise.resolve());
    if (state.rows.size > 0) return [...state.rows.values()];
    return state.inFlight;
  }
  // Every network read is its own generation and never joins an in-flight
  // one. A refresh triggered by a mutation must observe post-mutation state,
  // but a read already in flight may have started before that mutation — the
  // SIPs conflict-recovery loop that joined it consumed pre-conflict rows and
  // conflicted again forever. When a newer generation starts, the older read
  // is superseded: its rows are still returned to its own caller as the
  // point-in-time snapshot they are, but they never merge into the shared
  // store, never advance the delta cursor past mutations they cannot have
  // seen, and never publish. The 30-minute full resync remains the safety
  // net for deletions a discarded full pull could have detected.
  const generation = ++state.generation;
  const readPromise = (async () => {
    const hydrate = ensureHydrated(entity);
    state.hydratePromise = hydrate;
    await hydrate;
    // A pull issued while the shared function budget is cooling down is a
    // guaranteed 429 that would also blank the board — the persisted snapshot
    // is free, so serve it and let the next interval try again.
    if (!forceFull && isFleetCoolingDown() && state.rows.size > 0) {
      return [...state.rows.values()];
    }
    // Fetch phase — no shared-state mutation here. A read superseded while in
    // flight must be able to discard its result without having already
    // cleared the row base out from under the newer read.
    const needsFull = forceFull || !state.cursor || Date.now() - state.fullSyncAt > FULL_RESYNC_MS;
    let data;
    let dataIsFullPull = needsFull;
    try {
      data = await boardFeed({ entity, sort: "-updated_date", since: needsFull ? null : state.cursor });
      if (!needsFull && data.truncated) {
        // More changed than one delta can carry — resync rather than merge a
        // partial change window over stale rows.
        data = await boardFeed({ entity, sort: "-updated_date" });
        dataIsFullPull = true;
      }
    } catch (err) {
      // A rate-limited refresh must never surface as a broken board: keep the
      // rows we already have and retry on the next interval. Only a first load
      // with nothing cached is allowed to throw.
      if (isPlatformRateLimit(err) && state.rows.size > 0) {
        return [...state.rows.values()];
      }
      throw err;
    }
    if (generation !== state.generation) {
      // Superseded in flight — return the honest point-in-time rows to the
      // caller (its own freshness guards decide whether to use them) but
      // leave the shared store, cursor and published snapshot untouched.
      return data.rows.filter((row) => row?.id);
    }
    if (dataIsFullPull) {
      // A delta pull merges onto the current base; only a full pull replaces
      // it and can prove the row set complete again.
      state.rows = new Map();
      state.fullSyncAt = Date.now();
      // "truncated" is the backend's hard row-cap flag and a FULL pull can
      // arrive truncated too — the branch above only catches the delta case.
      // Keep the flag on state so boards can warn "showing first N" instead
      // of silently presenting a clamped feed as the whole table.
      state.truncated = data.truncated === true;
      if (state.truncated) {
        console.warn(`[workOrderCache] ${entity} feed truncated at ${data.rows.length} rows — the board is showing a partial set.`);
      }
    }
    let maxUpdated = state.cursor;
    for (const row of data.rows) {
      if (!row?.id) continue;
      state.rows.set(row.id, row);
      const updated = rowUpdatedDate(row);
      if (updated > maxUpdated) maxUpdated = updated;
    }
    if (maxUpdated) state.cursor = maxUpdated;
    idbWrite(entity, state);
    publishSnapshot(entity, state);
    return [...state.rows.values()];
  })();
  // The newest read owns the snapshot-join slot; a superseded read clearing
  // the slot must not disconnect joiners from the newer read replacing it.
  state.inFlight = readPromise;
  readPromise.finally(() => {
    if (state.inFlight === readPromise) state.inFlight = null;
  }).catch(() => {});
  // Snapshot-first reads paint the hydrated board immediately while the
  // refresh continues in the background; publishSnapshot still lands the
  // delta for react-query subscribers and sibling tabs when it completes.
  if (preferSnapshot && !forceFull) {
    await (state.hydratePromise || Promise.resolve());
    if (state.rows.size > 0) return [...state.rows.values()];
  }
  return readPromise;
}

const boardMetaKey = (entity) => ["boardFeedMeta", entity];

export function getBoardFeedMeta(entity) {
  const state = stateFor(entity);
  return { truncated: state.truncated === true, count: state.rows.size };
}

// Boards subscribe here for the honest completeness flag — re-renders when a
// pull publishes fresh meta (including a truncated full pull).
export function useBoardFeedMeta(entity) {
  const query = useQuery({
    queryKey: boardMetaKey(entity),
    queryFn: () => getBoardFeedMeta(entity),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchInterval: false,
  });
  return query.data || getBoardFeedMeta(entity);
}

export function fetchAllWorkOrders(options) {
  return fetchFeedRows("WorkOrder", options);
}

export function fetchAllOrders(options) {
  return fetchFeedRows("Order", options);
}

export function refreshAllWorkOrders() {
  return queryClientInstance.refetchQueries({ queryKey: ALL_WORK_ORDERS_KEY });
}

// The staff-gateway subscribe() shim emits `{ type: "update", data: null }` —
// events never carry a row id or payload, so the old live-patch handlers here
// could never apply anything (every event bailed on the missing id) while the
// subscription itself still polled a 50-row staffDataRead every 120s in every
// open tab. Removed: the query's refetchInterval below is the freshness
// mechanism and is unchanged.

const EMPTY_WORK_ORDERS = [];

export function useAllWorkOrders({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: ALL_WORK_ORDERS_KEY,
    queryFn: () => fetchAllWorkOrders(),
    enabled,
    staleTime: 60000,
    refetchInterval: 120000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
  // Stable identity while unfetched: consumers destructure `data: x = []` and
  // use x in effect deps — an undefined `data` makes every render a fresh [],
  // which loops setState-in-effect on the WO board pages during slow fetches.
  return { ...query, data: query.data ?? EMPTY_WORK_ORDERS };
}