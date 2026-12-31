# staffEntities dual-path routing — DRAFT FOR REVIEW, not applied

Goal: `staffEntities.X` keeps its exact caller-facing API, but for migrated
entities the read executes as a direct user-scoped SDK call instead of a
staffDataRead gateway invoke. Pages don't change. Fallback to the gateway
whenever no Base44 session exists (transition period, kiosk screens, portal).

## Integration points in src/components/staff/staffEntities.js

The gateway hop is centralized: every read path funnels through
`invokeGateway("staffDataRead", …)` in exactly three places —
`singleRead` (list/filter), the batch flush (`entities` array mode), and
`get`/point reads. The routing decision therefore lives in three small spots,
plus subscribe.

## Draft core

```js
import { base44 } from "@/api/base44Client";

// Entities whose reads go direct when a Base44 session exists.
// Filled per migration group as groups are validated by the parity harness;
// the set is the rollout switch — empty means everything stays on the gateway.
const DIRECT_READ_ENTITIES = new Set([
  // group 1 (estimator catalogs) lands here after parity PASS, etc.
]);

// True when the transition login produced a Base44 session for this browser.
// Implementation detail depends on the login wiring — the base44 SDK client
// holds the token internally once setToken/loginViaEmailPassword succeeds;
// EmailGate records whether the Base44 half of login succeeded.
import { hasBase44Session } from "@/components/auth/EmailGate";

const canDirect = (entity) =>
  DIRECT_READ_ENTITIES.has(entity) && hasBase44Session();

// Shape normalization: the platform SDK filter() returns a plain array in
// positional mode — matching what asRows() produces today, so callers see
// no difference. Options-object (paged) calls need the page shape; the SDK's
// options mode already answers {items, has_more, next_cursor}.
async function directList(entity, args) {
  const ent = base44.entities[entity];
  if (args.paged) {
    return ent.filter(args.query ?? {}, {
      sort: args.sort, limit: args.limit, skip: args.skip, fields: args.fields,
    });
  }
  return ent.filter(args.query ?? {}, args.sort ?? null, args.limit, args.skip);
}

// singleRead replacement:
const singleRead = (entity, args) => {
  if (canDirect(entity)) {
    return directList(entity, args).catch((err) => {
      // Auth problems mean the Base44 session is gone — fall back to the
      // gateway rather than breaking the page mid-transition.
      if (err?.status === 401 || err?.response?.status === 401) {
        return invokeGateway("staffDataRead", { entity, ...args }).then(asRows);
      }
      throw err;
      // NOTE: RLS-denied reads return EMPTY arrays, never errors — that is
      // exactly why the parity harness must PASS per entity before it enters
      // DIRECT_READ_ENTITIES. Empty-is-denied debugging happens there, not here.
    });
  }
  return invokeGateway("staffDataRead", { entity, ...args }).then(asRows, (err) => {
    if (isForbidden(err)) markDenied(entity);
    throw err;
  });
};
```

## Points that need care

1. **Batch mode**: mixed batches (some entities direct, some gateway) split into
   a direct fan-out plus a reduced gateway batch. Direct reads are per-user
   budget, so the batching pressure that motivated the 30ms window mostly
   evaporates for migrated entities — but unmigrated ones still need it.
2. **`get` point reads**: `base44.entities.X.get(id)` direct. Same 401 fallback.
   The `cursor` cache-buster becomes unnecessary on the direct path (no 45s
   server cache) — harmless to keep sending on the gateway path only.
3. **Client cache**: the 15-min catalog cache and 30s general cache can stay
   initially — identical behavior, less traffic. Revisit per group: direct
   reads are cheap per-user, so fresher data is a free win later.
4. **Subscriptions**: keep the polling implementation unchanged in phase 1
   (it reads through singleRead, so it goes direct automatically). Realtime
   `entities.X.subscribe` is a phase-2 enhancement per entity group.
5. **401 fallback is transition-only**: post-migration, a missing Base44
   session means the user isn't really signed in — the fallback masks that.
   Remove it when EmailGate retires, group by group.
6. **Kiosk/time-clock screens**: `hasBase44Session()` is false there (they
   never complete a personal Base44 login — the masterplan requires this),
   so they transparently stay on the gateway path with zero code change.

## Rollout mechanics per entity group

1. RLS rules land on the group (sandbox branch → publish).
2. Parity harness: admin PASS + test-user PASS per entity.
3. Entity enters `DIRECT_READ_ENTITIES`; publish.
4. Watch for missing-data reports (silent-empty failure mode) for a few days.
5. Next group.
