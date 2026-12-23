import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { FEED_FIELDS } from '../../shared/boardFeedFields.ts';
import { assertSearchable, visibleRecord } from '../../shared/privateFields.ts';

// Board/list feed for the app's largest tables. Workflow boards used to page
// the full WorkOrder table (~3.1k rows, ~15 MB) through entity reads on every
// mount and again on every poll, which saturated the shared entity_list rate
// budget and produced user-facing 500s. This endpoint exists to make those
// reads survivable:
//   - HEAVY_FIELDS are stripped per entity (~70% of WorkOrder bytes are the
//     smartsheet_sync_snapshot + work_notes blobs, which list views never
//     read; detail dialogs fetch single rows when they need them).
//   - `since` applies an updated_date delta cursor server-side, so a steady
//     board refresh transfers only changed rows in one read instead of
//     re-paging the whole table.
// A valid staff session is required, and a job's client contact details come
// off for anyone who isn't an admin or the person who added it.

const FEEDABLE: Record<string, { heavy: string[] }> = {
  WorkOrder: { heavy: ['smartsheet_sync_snapshot', 'work_notes', 'sales_import_snapshot', 'smartsheet_create_attempt'] },
  Order: { heavy: ['smartsheet_sync_snapshot', 'work_notes', 'smartsheet_create_attempt'] },
  JurisdictionProfile: { heavy: [] },
};

const ALLOWED_OPERATORS = new Set(['$ne', '$gt', '$gte', '$lt', '$lte', '$in', '$nin']);
const MAX_QUERY_BYTES = 4000;
// One 5k page pulls the whole active table in a single entity_list call
// (~2-5s) instead of ~7 sequential 500-row pages — both faster for the
// caller and ~7x cheaper against the shared entity_list rate budget.
const PAGE_SIZE = 5000;
const MAX_ROWS = 20000;
const MAX_FIELD_LIST = 200;
const SORT_PATTERN = /^(-?[A-Za-z_][\w.]*)(\s*,\s*-?[A-Za-z_][\w.]*){0,3}$/;

function bad(message: string) {
  return Object.assign(new Error(message), { status: 400 });
}

function cleanQuery(value: unknown) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw bad('Feed filter must be an object.');
  }
  const stack: any[] = [value];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    for (const [key, val] of Object.entries(node)) {
      if (key.startsWith('$') && !ALLOWED_OPERATORS.has(key)) {
        throw bad(`Feed filter operator is not permitted: ${key}`);
      }
      if (val && typeof val === 'object') stack.push(val);
    }
  }
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw bad('Feed filter must be JSON-serializable.');
  }
  if (serialized.length > MAX_QUERY_BYTES) throw bad('Feed filter is too large.');
  return value;
}

function cleanSort(value: unknown) {
  const sort = String(value || '').trim();
  if (!sort) return null;
  if (sort.length > 200 || !SORT_PATTERN.test(sort)) throw bad('Feed sort is invalid.');
  return sort;
}

function cleanFields(value: unknown) {
  if (value == null) return null;
  if (!Array.isArray(value) || value.length > MAX_FIELD_LIST) throw bad('Feed fields list is invalid.');
  const out = [...new Set(value.map((f) => String(f || '').trim()).filter((f) => /^[A-Za-z_][\w.]*$/.test(f)))];
  return out.length ? out : null;
}

function cleanSince(value: unknown) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) throw bad('Feed cursor is invalid.');
  return new Date(ms).toISOString();
}

function projectRow(row: any, fields: string[] | null, heavy: string[]) {
  if (!row || typeof row !== 'object') return row;
  if (fields) {
    const out: any = { id: row.id, created_date: row.created_date, updated_date: row.updated_date, created_by_staff_id: row.created_by_staff_id };
    for (const field of fields) out[field] = row[field];
    return out;
  }
  const clean = { ...row };
  for (const field of heavy) delete clean[field];
  return clean;
}

// Module-scope result cache — Deno isolates are reused across invocations,
// so a burst of identical full pulls (post-publish reloads, many staff tabs
// opening at once) collapses to one upstream read set instead of ~7 paged
// entity reads per tab. Delta pulls and custom projections are never
// cached; the cached payload keeps its own server_time so the caller
// delta cursor still covers the gap. Keyed per (entity|query|sort) — the
// board polls WorkOrder AND Order, and a single-slot cache thrashed on
// every alternating pull, collapsing each hit into a cold full-table scan.
const feedCache = new Map<string, { payload: any; expires: number; at: number }>();
const FEED_CACHE_TTL_MS = 30_000;
const FEED_CACHE_MAX_KEYS = 16;
function feedCacheGet(key: string) {
  const hit = feedCache.get(key);
  if (!hit) return null;
  if (hit.expires <= Date.now()) {
    feedCache.delete(key);
    return null;
  }
  return hit.payload;
}
function feedCacheSet(key: string, payload: any) {
  if (feedCache.size >= FEED_CACHE_MAX_KEYS) {
    // Evict expired entries first, then the oldest — a full cache must never
    // grow unbounded.
    const now = Date.now();
    for (const [k, v] of feedCache) {
      if (v.expires <= now) feedCache.delete(k);
    }
  }
  if (feedCache.size >= FEED_CACHE_MAX_KEYS) {
    let oldestKey: string | null = null;
    let oldestAt = Infinity;
    for (const [k, v] of feedCache) {
      if (v.at < oldestAt) { oldestAt = v.at; oldestKey = k; }
    }
    if (oldestKey !== null) feedCache.delete(oldestKey);
  }
  feedCache.set(key, { payload, expires: Date.now() + FEED_CACHE_TTL_MS, at: Date.now() });
}
// Set false permanently for the isolate if a projected filter is rejected —
// one fallback pulls the same page unprojected, and later calls skip the
// extra argument entirely. Keeps older SDK builds working unchanged.
let projectionSupported = true;

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 1 });
    const body = await req.json().catch(() => ({}));

    // Staff session required — WorkOrder/Order read RLS is role-gated, so an
    // anonymous service-role feed would reopen the access that lockdown closed.
    // The earlier .catch(() => null) let anonymous callers pull the whole feed;
    // fail closed instead — a stale token gets a 401 the client can re-auth,
    // not silent access to every work order on file.
    const user = await authenticateSignShopSession(base44, body.session_token);

    const entityName = String(body?.entity || '').trim();
    const spec = FEEDABLE[entityName];
    if (!spec) return Response.json({ error: 'This record type cannot be read here.' }, { status: 403 });

    const query = cleanQuery(body?.query) || {};
    const since = cleanSince(body?.since);
    if (since) {
      query.updated_date = { ...(query.updated_date && typeof query.updated_date === 'object' ? query.updated_date : {}), $gt: since };
    }
    const sort = cleanSort(body?.sort) || '-updated_date';
    assertSearchable(entityName, [...Object.keys(query), ...sort.split(',')], user);
    // The cache holds one copy for everyone, so private fields come off here.
    const respond = (payload: any) => Response.json({ ...payload, rows: payload.rows.map((row: any) => visibleRecord(entityName, row, user)) });
    const fields = cleanFields(body?.fields);
    const includeHeavy = body?.include_heavy === true;
    const heavy = includeHeavy ? [] : spec.heavy;
    // Server-side projection — the SDK's 5th filter arg keeps the heavy sync
    // blobs out of the entity read itself (~85% of WorkOrder row bytes),
    // instead of transferring them and stripping them in projectRow. Caller
    // field lists are pushed down too; the system fields dedupe and the
    // delta cursor need ride along either way.
    const projection = includeHeavy
      ? null
      : fields
        ? [...new Set([...fields, 'id', 'created_date', 'updated_date', ...(entityName === 'WorkOrder' ? ['created_by_staff_id'] : [])])]
        : FEED_FIELDS[entityName] || null;
    const cacheable = !since && !fields && !includeHeavy;
    const cacheKey = entityName + "|" + JSON.stringify(query) + "|" + sort;
    if (cacheable) {
      const hit = feedCacheGet(cacheKey);
      if (hit) return respond(hit);
    }

    const entity = base44.asServiceRole.entities[entityName];
    const rows: any[] = [];
    const seen = new Set<string>();
    let skip = 0;
    let rowsHit = 0;
    let truncated = false;
    while (true) {
      let page: any[] | null = null;
      if (projection && projectionSupported) {
        try {
          page = await entity.filter(query, sort, PAGE_SIZE, skip, projection);
        } catch {
          projectionSupported = false;
        }
      }
      if (page === null) page = await entity.filter(query, sort, PAGE_SIZE, skip);
      if (!Array.isArray(page)) throw new Error(`${entityName} feed could not be verified completely.`);
      rowsHit += page.length;
      for (const row of page) {
        const id = String(row?.id || '');
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        rows.push(projectRow(row, fields, heavy));
      }
      // A pull that scans MAX_ROWS rows is clamped — flag it on every pull
      // type (full and delta alike) so callers never mistake a partial feed
      // for a complete one.
      if (rowsHit >= MAX_ROWS) { truncated = true; break; }
      if (page.length < PAGE_SIZE) break;
      skip += PAGE_SIZE;
    }

    const payload = {
      rows,
      count: rows.length,
      truncated,
      server_time: new Date().toISOString(),
    };
    if (cacheable) feedCacheSet(cacheKey, payload);
    return respond(payload);
  } catch (error: any) {
    const status = Number(error?.status || error?.response?.status || 500);
    if ([400, 401, 403, 429].includes(status)) {
      return Response.json({ error: error?.message || 'Board feed failed.' }, { status });
    }
    console.error('boardFeed error:', error);
    return Response.json({ error: 'Data could not be loaded. Try again.' }, { status: 500 });
  }
});