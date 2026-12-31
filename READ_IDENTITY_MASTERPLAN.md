# Read-identity rework — masterplan

Goal (Brett, 2026-11-23): staff stop sharing one Base44 rate-limit allowance. Each person's
reads should count against their own allowance so the app "runs smooth" for everyone.
Brett chose a whole-app rework (not estimator-only) and accepts that some things may break
during the move. Run it in its own session with an explicit scope grant in AGENTS.md.

## Why it is needed (evidence)

- Live 429 body: `Rate limit exceeded: entity_list allows 140 requests per 60s for each caller
  of this app (a signed-in user, a visitor's IP or a service token).`
  Samples: `ccs-cb-import/.audit-work/q-func/*.json`.
- Every staff read goes `staffEntities` (src/components/staff/staffEntities.js) →
  `staffDataRead` → `asServiceRole`. All staff and all modules share ONE service-token allowance.
- Staff sign in through the app's own EmailGate (`src/components/auth/EmailGate.jsx`,
  `verifyLogin`/`verifySession`, token in localStorage `sss_session_token`). They are not
  Base44 app users; `base44.auth.me()` rejects for them.
- Apps API docs list plan multipliers (Builder 2x, Pro 3x, Business 5x, Enterprise 10x).
  Brett does not want to pay for a limit increase.

## Already done (estimator read reduction, 2026-11-23)

Same 5-product flow on EST-00009, single-counted list entries: 62 → 32.
- `d8c285780` scoped product refresh (62 → 50)
- `5352afedb` 15-min client cache for 18 price-list catalogs, write-settled (50 → 42)
- `bc834de34` one batched Parts/Groups read per estimate (42 → 32)
429s still occur under load. Harness + artifacts: `ccs-cb-import/.audit-work/q-func/load-*.mjs|json`.

## Platform facts (docs.base44.com)

- Entities support RLS (create/read/update/delete) and FLS (per-field create/read/update/write).
  Conditions: `{{user.email}}`, `{{user.id}}`, `{{user.role}}`, `{{user.data.*}}`,
  `user_condition`, `$or/$and/$nor/$in/$nin`. Denied list/filter → empty; denied get → 404;
  denied write → 403. Admins are NOT exempt from FLS. `asServiceRole` bypasses both.
- App users are invited from the dashboard (≤50 per batch, CSV ok), roles User/Admin, custom
  fields on the User entity. No per-app-user fee found in billing docs. Private visibility
  needs Starter+.

## Current security model to preserve (staffDataRead)

- `STAFF_READABLE`: 128 entities.
- `FIELD_DENYLIST` (everyone), `STAFF_FIELD_DENYLIST` (non-admins), `OWNER_FIELD_DENYLIST`
  (owner row only, e.g. AuthorizedEmail.hr_data).
- `OWNER_SCOPED`: TimeEntry, TimeClockAudit, TimeClockBreak, TimeClockCorrectionRequest,
  TimeClockLaborSegment, TimeClockWorkPause, TimeOffRequest, UserPTOBalance.
- Library entities (PartTemplate, QuickProduct, QuickProductCategory) owner/`product_group` rules
  via `base44/shared/libraryFilteredRead.ts`.
- `authenticateSignShopSession` (used by 115 functions) rejects deactivated users and
  expired access dates — per-user identity must keep that.
- Customer/portal users must never gain read access to staff/cost data — RLS rules need a
  staff marker (e.g. `user_condition: {"data.is_staff": true}`), not just "signed in".

## Phases

### P0 — prove it (gate; no app code changes)
**RESULT 2026-11-24 00:26Z — PASS for direct user reads (path b).** `base44 exec` (user-scoped, Brett's
login, no `--privileged`) made 140 `Announcement.list` calls → call 141 got 429 "…140 requests per 60s
for each caller… Retry after 37s". 1.4s later a staff read through `staffDataRead` (service role, uncached
BuilderPart filter) succeeded. Brett's user allowance and the service-token allowance are separate.
Scripts: `ccs-cb-import/.audit-work/q-func/p0-user.ts`, `p0-staff.mjs`. Still untested: path (a),
user-scoped reads made INSIDE a backend function with the caller's token.

Throwaway function + throwaway entity. With Brett signed in as a Base44 app user, make N list
reads (a) user-scoped from inside a function, (b) direct from the browser SDK, (c) asServiceRole;
drive one path to 429 and confirm the others still succeed. Pass = user-scoped reads have their
own allowance. If (a) fails but (b) passes, design must use direct browser reads. If neither,
stop — the rework does not help.

### P1 — design (settle with Brett before code)
**Decided 2026-11-24 (Brett):** (1) Base44 sign-in REPLACES EmailGate — one login. (2) Reads go
direct from the browser as the person (path b, proven in P0) — chosen for reliability, load time and
UX (no function hop, per-user allowance, live subscriptions instead of 2-min polling). Aggregate
feeds (queueFeed, reports) may stay server-side. (3) Customers use the app-generated portal login
(`CustomerPortal.jsx` → `customerPortalAction` with a portal token) — NOT Base44 users; untouched.

**Draft design (awaiting Brett's approval):**
- Identity: each AuthorizedEmail staff row ↔ one Base44 app user (same email). Server-maintained
  User custom fields: `data.staff_id`, `data.is_staff`, `data.access_ok` (false when
  `is_deactivated` or past `access_expires_on`). Base44 role `admin` ⇔ AuthorizedEmail role admin.
  A sync function keeps these current on AuthorizedEmail change + daily.
- Sign-in: Base44 login page; then a `staffSessionV2` call validates the staff record and returns
  the profile EmailGate returns today (role, sales_roles, permissions). `authenticateSignShopSession`
  accepts a Base44 user token (lookup by email, same deactivation/expiry checks) so the 115
  functions keep working without per-function edits (needs a full app publish).
- Reads: `staffEntities` keeps its API; per migrated entity its list/filter/get/subscribe call
  `base44.entities.X` directly, else fall back to `staffDataRead`. Pages don't change.
- Rules per entity (in `base44/entities/*.jsonc`): staff read
  `{"user_condition": {"data.is_staff": true, "data.access_ok": true}}`; admin-only tables add
  role admin; OWNER_SCOPED time-clock tables `$or` owner-field = `{{user.email}}` / admin (owner
  field names to verify per entity); FIELD/STAFF/OWNER denylists → FLS `read` rules (admins are
  not exempt — add the admin condition explicitly). Library product_group rules → RLS `$or`.
- Writes stay on the service-role gateways for now (validation lives there; the bottleneck is
  entity_list).
- Shared devices (Time Clock face/kiosk flows) keep going through functions.
- Parity harness before each group switch: for an admin and a non-admin test staff account,
  direct read == gateway read (same rows, same fields) for every entity in the group. Denied
  reads return EMPTY silently, so missing-data bugs only show up in this comparison.

**Findings 2026-11-24 (read-only checks):**
- SDK `@base44/sdk` has `auth.loginViaEmailPassword(email, password)`, `resetPasswordRequest`,
  `resetPassword`, `inviteUser(email, role)`, `register`+`verifyOtp`, `setToken`, `logout`. So the
  EXISTING EmailGate screen can stay and call Base44 underneath; no redirect to a Base44 page needed.
- Transition login (no lockouts): EmailGate keeps calling `verifyLogin(username, password)`; on
  success it also tries `loginViaEmailPassword(record.email, password)`. Success → direct reads;
  failure (no Base44 account yet / different password) → today's gateway path, unchanged.
- Gating must use `{{user.role}}`, NOT `user.data.*` flags: `auth.updateMe()` lets a user edit
  their own custom User fields, so a `data.is_staff` flag would be self-grantable. Proposal: Base44
  role `staff` (or `admin`), set by a server sync from AuthorizedEmail; deactivated/expired →
  role `disabled` (or user removed). MUST PROBE: custom role values accepted? role not
  self-editable via updateMe? does a role change apply to an existing token immediately?
- Precedents already in schemas: field-level `rls` on properties (User.jsonc google tokens), and
  9 time-clock entities already carry owner rules `{"data.user_email":"{{user.email}}"}` OR admin.
  OWNER_SCOPED owner field is `user_email` on all 8 owner-scoped entities.
- Gateway inventory (`staffDataRead`): ~119 STAFF_READABLE, 15 ADMIN_READABLE, FIELD_DENYLIST
  (AuthorizedEmail secrets → server-only FLS), OWNER_FIELD_DENYLIST (AuthorizedEmail.hr_data → owner
  or admin), STAFF_FIELD_DENYLIST (TimeClockPayPeriod payroll aggregates → admin), OWNER_SCOPED (8),
  LIBRARY_ENTITIES (3, product_group/owner_email rule). Also query-shape guards (operators, $in≤200,
  regex≤200, limit≤5000) — direct reads lose these; acceptable for staff, note for review.

**Brett 2026-11-24:** (1) every staff member has an email; (2) the Time Clock runs on a shared
shop PC → that screen must never hold one person's Base44 session; it stays on the function path
(each punch authenticates the person, nothing persists). (3) Google sign-in ALLOWED — some staff
use personal Gmail, so AuthorizedEmail.email must equal the address they sign in with (sync must
match on email; mismatches → stay on gateway path + admin report). (4) Test account: Brett invites
a non-admin test user; credentials go in `C:/Users/BrettHeinlein/.ccs-test-user.json` (outside
every repo, never in chat).

**Open (ask Brett):** does every staff member have a real email inbox (invites + password reset)?
Are any devices shared by several staff (shop kiosk / time clock tablet)? Google sign-in allowed?

- Identity link: Base44 User ↔ AuthorizedEmail by email; `data.is_staff`, `data.staff_role`
  maintained server-side; deactivation/expiry mirrored.
- Sign-in UX: Base44 login replaces or follows EmailGate; decide which.
- Read path per table: user-scoped inside staffDataRead (keeps gateway checks) vs direct SDK.
- Writes: stay on service-role gateways unless P0 shows writes are also limited.
- Fallback: any table/user not migrated keeps today's service-role path.

### P2 — build on a Base44 branch
Per entity group: RLS + FLS in `base44/entities/*.jsonc` mirroring the denylists above;
gateway switch per group; regression tests that a non-admin, a customer user and an
unauthenticated caller get exactly today's visible rows/fields.

### P3 — staged rollout, busiest first
Estimator (Builder*, catalogs, AllInOneEstimate) → Time Clock → pipeline/work orders → rest.
Measure before/after with the q-func harness pattern. Invite staff before each switch.

### P4 — cleanup
Remove dead service-role read paths only after every group is migrated and verified.

## Probe closure findings (2026-12-23, read-only + doc evidence)

### Role mechanics — both pivotal questions RESOLVED (SDK type docs + Base44 docs)

1. **Role is not self-grantable.** `auth.updateMe` type docs: "Updating `role` requires
   editor access on the app." Regular users hold no editor access, so role-based gating is
   safe against self-grant. Also excluded from updateMe entirely: id/email/full_name/
   created_date/updated_date/created_by/collaborator_role.
2. **Custom User fields can be write-locked.** Same docs: "Field-level security `write`
   rules on custom User fields also apply to this method. If `data` includes a field the
   user isn't allowed to write, the call throws a permission error and no fields are
   updated." So even `data.is_staff` can be made unforgeable via FLS write rules — the
   fallback design does not depend on custom roles at all.
3. **Custom roles are a first-class platform feature.** Base44 docs ("Choosing your users'
   roles", quick-start guide): apps include Admin/User by default and you can "add custom
   user roles and specify exactly what each role can do" from the dashboard Settings.
   SDK `auth.inviteUser(email, role)` posts to `/apps/{appId}/users/invite-user` with NO
   client-side enum validation (the `users.inviteUser` runtime variant hard-codes
   user/admin — use the auth one). Role assignment per user: Dashboard -> App Users ->
   row -> Edit User. Whether a service-role FUNCTION can assign roles is still unprobed
   (needs the test account); if it cannot, worst case is a one-time manual dashboard step
   per staff member (~15 people) plus manual onboarding of new hires.
4. **auth_config of this app** (verified via API): username/password ON, Google login ON,
   Microsoft ON, Apple ON — Brett's Google-sign-in requirement needs no platform change.

### Entity posture inventory (all 276 entity files, scripts in .audit-work/rls-inventory2.mjs)

Four production patterns, zero entities without rules, zero parse failures except User
(platform-owned shape):
- **~150 per-entity sentinel** (`__<entity>_backend_only__` on all 4 ops): deny-everything
  to users; service role only. Evaluator accepts arbitrary role strings in conditions.
- **68x read `role:admin`** — already direct-readable by admin Base44 users today.
- **11x `$or[role:admin, data.user_email={{user.email}}]`** — time-clock owner pattern,
  already live. (FleetDashboardPreference is the same shape with a different owner field.)
- **6x read `role:admin+user`** — MarkupCategory, ProjectTemplate, QuickProductCategory,
  SalesFilter + 2 more: ALREADY open to any signed-in user. No rule change needed for the
  migration, but note the meaning of 'user' changes once staff are users (see design).
- Shared-module sentinels exist too (`timeclock_backend_only` across 10 entities,
  `filebridge` across 11, `fleet_server_only`, `training`) — proof a single role string
  can front many entities, exactly the shape a `staff` role takes.

### Gateway classification extraction (staffDataRead/entry.ts -> .audit-work/gateway-inventory.json)

- **Migration scope is 129 entities, NOT 276** — entities absent from the gateway are
  function-internal and stay service-role forever.
- 114 STAFF_READABLE (includes the 8 OWNER_SCOPED and 3 LIBRARY as subsets), 15
  ADMIN_READABLE, zero overlap staff/admin.
- OWNER_SCOPED (8, owner field `user_email` on all): TimeEntry, TimeClockAudit,
  TimeClockBreak, TimeClockCorrectionRequest, TimeClockLaborSegment, TimeClockWorkPause,
  TimeOffRequest, UserPTOBalance.
- LIBRARY (3): PartTemplate, QuickProduct, QuickProductCategory — product_group/owner rules.
- FIELD_DENYLIST: AuthorizedEmail secret fields (server-only); OWNER_FIELD_DENYLIST:
  AuthorizedEmail.hr_data (owner or admin); STAFF_FIELD_DENYLIST: TimeClockPayPeriod
  payroll-finalization fields (admin only).
- Posture cross-reference: 27 migration-scope entities already read `role:admin` in RLS
  (15 genuinely admin-only + ~12 that the gateway serves to all staff — these must WIDEN),
  9 already owner-shaped, 6 already open.

### Settled design decisions (probe-informed)

- **Staff marker = custom role `staff`.** Admins keep `admin`. Read rules use the proven
  `$or` template: staff-wide read = `$or[{user_condition:{role:'staff'}},
  {user_condition:{role:'admin'}}]`; admin-only = the existing `role:admin` (no change);
  owner-scoped = `$or[owner-match, role admin]` exactly as time-clock entities do today.
- **`data.is_staff` (+ `data.staff_id`, `data.access_ok`) as write-locked mirror fields** —
  defense in depth and sync metadata; FLS write sentinel-locked so updateMe cannot forge.
  Rules key on ROLE (not data) because role is the stronger guarantee.
- **Target rule per entity derives from GATEWAY posture, not current RLS** — current RLS
  is irrelevant except as a regression check. Matrix: gateway STAFF_READABLE -> staff+admin
  `$or`; ADMIN_READABLE -> admin (already correct on all 15); OWNER_SCOPED -> time-clock
  template; LIBRARY -> `$or[admin, owner_email=user, (product_group='global' AND staff)]`;
  FIELD/STAFF/OWNER denylists -> per-field FLS read rules with explicit admin condition
  (admins are NOT FLS-exempt — must be named).
- Writes stay on the service-role gateways (unchanged from the draft design).
- The 6 already-`admin+user` entities: leave read as-is in phase 1 (staff ARE users); note
  for review whether `user` should tighten to `staff` once roles exist — markup/catalog
  data is pricing-adjacent. Brett decision, low urgency (no non-staff users exist).

### Sync-mechanism probes (2026-12-23, exec-privileged, Brett's own user — additive scratch fields only)

- **Custom User data fields ARE writable** from a privileged/service context via
  `entities.User.update(id, {data: {...}})` — write accepted, readback confirmed,
  cleanup accepted. The identity-sync stamping mechanism is viable.
- **`data` writes REPLACE the whole object, not merge** — after writing field A then
  field B, only B survives. Sync MUST read-modify-write the full data object or it
  would wipe google_oauth tokens and anything else. Probe scripts:
  `.audit-work/readidentity/probe-userwrite.ts`, `probe-merge.ts`.
- **Parity harness built and validated** (`.audit-work/readidentity/parity-direct.ts`
  + `parity-compare.mjs`): direct capture inside `base44 exec` (no --privileged),
  gateway comparison with the same person's staff session. Pre-migration baseline
  (admin, 7 entities): PASS wherever rules already allow (Announcement, TimeEntry,
  MarkupCategory, SalesFilter, EmailGroup), FAIL exactly where sentinel-locked
  (AllInOneEstimate: gateway 20 rows vs direct 0 — confirming denied list reads
  return EMPTY silently, never an error).
- **created_by systematic diff discovered**: the gateway strips `created_by` on every
  row (it is the creator's email — shared/privateFields.ts "never goes to a browser");
  direct reads include it. In practice nearly all rows in this app are service-role
  created, so exposure is the service account address, but this is a deliberate
  privacy boundary and a Brett-decision item: accept, or probe whether FLS can lock
  the system field `created_by`. Harness treats it as a documented expected diff.
- **PRIVATE_FIELDS row-conditional visibility** (WorkOrder contact/billing fields,
  owner_email on SalesFilter/QuickProductCategory, research_dispatch_token): visible
  only to admin / row creator (`created_by_staff_id`) / owner_email match. Matrix
  does NOT yet encode these — the staff-id-vs-base44-user-id mapping
  (`data.created_by_staff_id` vs `{{user.data.staff_id}}` templating) is unprobed.
  OPEN design item before the WorkOrder/SalesFilter group migrates.

### Invite/role provisioning probes (2026-12-24 UTC)

- **Invite endpoint**: `POST /api/apps/<app>/users/invite-user` via `base44 api fetch`
  (owner-level CLI credentials) accepts `{user_email, role:'staff'}` with HTTP 200 —
  no role validation error. Either roles are freeform or custom roles validate
  against app-defined roles loosely; unresolved which. Response body is the app
  object, not an invite record.
- **The SDK path (`base44.auth.inviteUser` inside exec, user-scoped) 401s** —
  user sessions cannot invite; invites need owner/editor credentials. Sync design
  note: automated inviting from a function would need the same privileged path,
  unprobed — keep invites manual for now.
- Invited-but-unregistered users do NOT appear in `entities.User` (verified:
  fred56@gmail.com absent post-invite) — no API listing of pending invitations
  found (probed 5 candidate endpoints, all 404). Verification of invite delivery
  is the email itself.
- **User inventory discovery**: the app has THREE admin users — Brett plus
  `pilarb@base44.com` and `yevheniih@base44.com` (created 2026-01-08). Platform-side
  builder/support accounts, presumably — flagged to Brett for awareness; untouched.
- fred56@gmail.com invited as role `staff` 2026-12-24T13:10Z. Awaiting registration;
  once registered, inspect whether role 'staff' actually materialized on the user
  record — that settles custom-role assignability end to end.

### Custom roles RESOLVED end-to-end (2026-12-24 UTC) — invite-carried roles survive registration

- fred56@gmail.com registered via `auth.register` (direct API path, password-generated,
  stored only in the local creds json). The user materialized in entities.User
  IMMEDIATELY post-register, pre-OTP — with **role 'staff'**, inherited from the invite.
  Custom role assignment is PROVEN: invite with a custom role string -> registration
  honors it -> RLS conditions on that string evaluate (sentinel precedent proves the
  evaluator side). No dashboard role-creation step needed.
- Login REQUIRES OTP email verification ("Please verify your email before logging in",
  HTTP 400) — register alone is insufficient. No auth-config toggle exists for
  verification (pulled base44/auth/config.jsonc — no such key). The inbox step is
  irreducible by design; `resendOtp` exists so the code can be fresh on demand.

### TEST-ACCOUNT PROBE SUITE — ALL RESOLVED (2026-12-31, fred56@gmail.com, live evidence)

Every P2 entry-criterion probe is now answered with positive live evidence. Scripts in
`.audit-work/readidentity/probe-*.ts`; fred's working credential in
`C:/Users/BrettHeinlein/.ccs-test-user.json` (`base44_password` — reset-flow password
set by Brett 2026-12-31). Fred's resting posture: platform role `staff`, staff-row
linked (bootstrap VALID, token minted — verified same day).

1. **Role assignment: privileged contexts CAN assign arbitrary role strings.** Via
   `entities.User.update(id, {role})` from `--privileged` exec: `staff`/`user`/`admin`/
   `timeclock_backend_only` all accepted; both the `role` AND `_app_role` fields move
   together (platform syncs them). The identity-sync function's automation path is
   viable — no dashboard step needed for role management.
2. **KEYSTONE — custom roles positively match `user_condition`.** Fred carrying role
   `timeclock_backend_only` read 3 rows from `Notification` (pure-sentinel rule, no
   other arms) while control entity `MarkupCategory` correctly stayed at 0. Rules like
   `user_condition: {role:'staff'}` WILL work for direct reads. This validates the
   entire role-based migration design.
3. **`role:'user'` in rules is effectively DEAD — never matches.** A verified
   role-`user` user (fresh login, `role`/`_app_role` both `user`) read 0 rows on the
   six admin+user entities whose rules explicitly include `user_condition role:user`;
   the same account read rows immediately when flipped to `admin`. Platform treats
   plain-user as the absence of role. CONSEQUENCES: (a) the six "already-open"
   entities are effectively admin-only for direct reads TODAY — the tighten decisions
   are zero-regression either way; (b) migration rule shapes must NEVER rely on the
   user arm — a real custom role (`staff`) is mandatory for non-admin staff reads,
   exactly as designed; (c) `role:'user'` in any future rule is dead weight.
4. **Tokens evaluate role LIVE, not frozen at login.** Continuous-read loop on one
   token: rows appeared as `timeclock_backend_only`, vanished ~2s after the privileged
   flip to `staff` (t+8s rows=3, flip at ~t+10s, t+12s rows=0). CONSEQUENCES:
   deactivation-by-role-pull cuts direct access within seconds even for existing
   tokens (combined with server-side session checks, termination response is solid);
   onboarding role-sync needs no forced re-login.
5. **Fresh logins reflect current role immediately** (verified across 4 flips).
6. **Silent-empty denies confirmed repeatedly** — denied reads return `[]`, never
   errors. The parity harness remains mandatory as designed.
7. **NEW USER-RECORD ANATOMY** (privileged dump): rows carry `role`, `_app_role`
   (synced), `collaborator_role` (editor/owner layer, separate), `is_service`,
   `disabled`, `is_verified`. **Brett's `brett@cincisigns.com` platform account
   (Microsoft login, created 2026-12-29) exists with role `user`** — direct reads as
   that account currently match nothing; identity-sync MUST upgrade it (admin or
   staff) before any entity group he uses flips to direct. The gmail owner account
   stays the editor/owner layer.

## Reconciliation vs the parallel auth rework (2026-12-31)

The 5-day parallel build (Dec 24-29) shipped platform-only sign-in + company
infrastructure. Verified against the live tree after rebase; the migration design
survives almost intact, and several pieces of P2 were effectively built FOR us:

**What the parallel build already shipped (reuse, don't rebuild):**
- LoginGate walls all pages into platform sign-in — the masterplan's "transition
  login" concept is already live. Kiosk/time-clock exempt as designed.
- `verifySession` bootstrap: platform email -> AuthorizedEmail exact-match lookup ->
  deactivation/expiry check -> 30-day staff session token. Runs at every sign-in
  with service access — **the ideal lazy identity-sync hook**: a role-sync block
  here self-heals all drift, and because tokens evaluate role live, upgrades apply
  within seconds even mid-session.
- `companyAdminAction invite_staff`: creates staff row + CompanyMembership +
  platform invite. `UserCapacity` now uses `{{user.email}}` owner-templating —
  further proof the templating pattern works in production rules.

**What MUST change in it (the reconciliation delta):**
1. `invite_staff` calls `users.inviteUser(email, 'user')` — invites staff into the
   DEAD role. One-line fix: `'staff'`. Zero regression risk (direct reads aren't
   live yet; the user-arm never matched anyway). Validated end-to-end by fred's
   invite carrying `staff` through registration.
2. Platform-role mapping for identitySync: staff-row role `admin` -> platform
   `admin`; active non-admin staff -> platform `staff`; deactivated/no staff row ->
   platform `user` — the dead role is a FEATURE here: it is the zero-access resting
   state, no special null-role needed. (Caveat: `{{user.email}}`-templated
   owner-scoped rows don't depend on role — a deactivated user keeps reading their
   OWN time entries until token expiry. Low risk; tighten composite owner rules in
   P2 if Brett wants hard cutoff.)
3. CompanyMembership/company_role layer is ORTHOGONAL — governs company-admin
   actions, not data reads. Migration leaves it alone; single-company deployment
   means no tenant scoping in RLS rules.
4. `brett@cincisigns.com` (platform role user) must upgrade to `admin` before any
   entity group he uses goes direct — he is the bootstrap-anchored owner.

**Matrix regenerated against current rules (same script, fresh scan):**
- tighten-decision: 5 -> 0 — the parallel builders ALREADY removed the dead
  user-arm from MarkupCategory/ProjectTemplate/QuickProductCategory/SalesFilter/
  SourceCollectionQueue/UserCapacity. Brett's pending decision is moot; those
  entities joined the standard widening path.
- New totals: 82 rewrite-read, 24 widen, 15 no-change, 8 widen-to-admin-direct,
  20 FLS additions. 129/129 in-scope entities still present.
- New entity PermitOfficeEvent: sentinel-locked, function-internal, out of scope.

## Open questions
- Does `{{user.data.*}}` support everything the owner-scoped/time-clock rules need?
- Do function invocations themselves have a shared limit separate from entity_list?
- Portal/customer users: are any already Base44 app users today?
