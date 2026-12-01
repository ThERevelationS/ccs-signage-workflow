# CCS Permit Server — Desktop App + North America Coverage Masterplan

Owner: Brett. Started 2026-12-01. Scope grant (Brett, 2026-12-01): the permit
server/fleet, its dashboard, the coverage page, and the permitting data model
and functions needed to cover new states and provinces.

Brett's decisions (2026-12-01):
- **App:** the permit-server dashboard becomes its own desktop app (no browser tab).
- **Coverage page:** a checkbox for every US state + DC and every Canadian
  province/territory (13). A checked area gets **full coverage**: the same
  county / city / village / township breakdown with offices that OH and KY
  have today. This deliberately overrides the old "no new jurisdictions
  until the current ones are verified" lock.
- **Where data lives:** selections and work live locally in the permit
  server; results upload to the Base44 app through the outbox, exactly as
  today.

Guardrails that don't change: free sources only in automation; never merge
same-name jurisdictions across country/state/county/type; retire
(`duplicate_of`/historical), never delete; every write goes outbox + CAS; the
memory guard protects the PC.

---

## Baseline (measured 2026-12-01 10:04 UTC, live `/status`)

| Metric | Value |
|---|---|
| Areas covered | OH (1,806 jurisdictions) + KY (553); 167 retired duplicates |
| Offices | 12,530 total · **3,055 staff_verified (24%)** · 6,584 needs_verification · 994 needs_recheck · 1,556 exists_unproven · 326 needs_review |
| Jurisdictions | 13 fully verified · 1,430 partly · 707 none · 209 no offices |
| Promotion rate | 98 / 24h (~4/h) → server ETA **~1,612 h** for the current backlog |
| Top gap reasons | no_quote 3,402 · unofficial_source 1,266 · no_research 821 · other 720 · no_role_match 535 |
| Identity | county_name on 2,333 / 2,359 live localities; jurisdiction_type on 2,346 |
| Outbox | 1,832 pending writes |

**Why this matters:** all of the US is roughly 39k counties, places and
townships, about 16× today's 2,359. At today's verification rate,
expansion multiplies the unverified backlog instead of covering it.
Phase 5 (verification throughput) runs alongside the expansion rather than
after it, and the rollout scheduler (Phase 4) reserves fleet capacity
for verification.

---

## Phase 0 — Server back up  ✅ DONE 2026-12-01

- [x] Fleet had been **stopped since 2026-11-30 20:07 UTC** (API stop). The
  controller (pid 19852) predated today's code, so it was restarted on
  current `main` (`eb6ab57c8`) → pid 44924, `/start`. 11 core workers plus
  the researcher ramp are running, the guard is at level 0, and 13.9 GB was
  available at start.
- [x] Dashboard (4174) was quarantined as `crash_looping` from Nov 30 OOM
  exits, and the quarantine survived the restart. Cleared via `/worker
  {name:dashboard, action:start}`; `/health` ok and 4174 returns 200.
- [ ] 0.1 Crash-loop quarantine from a memory-pressure episode shouldn't
  persist across a controller restart. Auto-clear on boot once margins are
  clean, and keep code-error crash loops quarantined.
- [ ] 0.2 The Windows memory probe flaps (typeperf stream
  degraded↔recovered every ~3 min in guard actions). Find the cause; the
  fallback works, but the noise hides real alerts.
- [ ] 0.3 A fleet that stays `stopped` more than 1 h while the controller
  is alive raises a tray/app alert. It sat stopped for ~14 h unnoticed.

## Phase 1 — Dashboard as a desktop app

Today `tools/permit-server-launcher/` (`Launcher.cs`, built with the
built-in .NET Framework `csc.exe`) starts the controller and keeps a tray
icon, but **Open dashboard** launches the default browser.

Design (decided): **Edge app-mode window, driven by the existing launcher.**
Edge (`msedge.exe`) and the WebView2 runtime (158.x) are both installed.
App mode needs no SDK download and gives a chromeless window with its own
taskbar entry. Embedding WebView2 inside the C# exe needs the WebView2 SDK
DLLs from NuGet, so it's the upgrade path, not the first build.

- [ ] 1.1 Launcher opens `msedge --app=http://localhost:4174
  --user-data-dir=%LOCALAPPDATA%\CCS Permit Server\window
  --window-size=1400,900`, a dedicated profile (no tabs, toolbar, or
  extensions). The window remembers its size and position.
- [ ] 1.2 Single instance: launching again, or clicking tray **Open**,
  focuses the existing window instead of opening a second one. Closing the
  window leaves the tray and server running.
- [ ] 1.3 App identity: embedded `.ico` for the exe and tray; the
  dashboard serves a web app manifest, favicon and `<title>`, so the window
  and taskbar show "CCS Permit Server" and the icon.
- [ ] 1.4 Shortcuts: Start Menu and Desktop shortcuts point at the exe.
  The existing `\CCS Permit Server` scheduled task (sign-in, background)
  stays.
- [ ] 1.5 Toasts from the tray: crash loop, memory emergency, fleet stopped
  more than 1 h (0.3), area stage complete (Phase 4).
- [ ] 1.6 Offline state: if the controller is down, the window shows a
  "Start server" button instead of a browser error page.
- Verify: rebuild via `tools/permit-server-launcher/build.ps1`, launch
  cold and warm, screenshot the window, test single instance, close to tray.

## Phase 2 — Coverage page (local, in the app)

- [ ] 2.1 `.audit-work/coverage.json`, with the controller as sole writer
  (same rule as `server-control.json`): `{ areas: { "US-OH": { enabled,
  priority, stage, stage_at, counts } } }`. Area list: 50 states + DC + 13
  provinces/territories (AB BC MB NB NL NS NT NU ON PE QC SK YT). The 13
  codes don't collide with US codes, but every row also stores `country`.
  US-OH and US-KY start enabled at stage `verifying`.
- [ ] 2.2 Controller API: `GET /coverage`; `POST /coverage {area, enabled}`,
  `{area, priority}`, and bulk select per region.
- [ ] 2.3 Dashboard "Coverage" tab: US grouped by Census region and Canada
  by province, with a checkbox, a stage chip (`queued → enumerating →
  identity → offices → researching → verifying → monitoring`), counts
  (jurisdictions · offices · verified %), ETA, region select-all, and a
  priority order.
- [ ] 2.4 Checking an area queues it. Phase 4's scheduler decides when it
  actually starts. Unchecking pauses its work; uploaded data stays in
  Base44 (retire, never delete).
- Verify: toggle areas, restart the controller, and check that state
  persists; screenshot the tab.

## Phase 3 — Generalize the fleet beyond OH/KY (prerequisite for any new area)

- [ ] 3.1 Coverage registry `scripts/lib/coverage.mjs`: area code →
  country, name, enumeration source, mirror names, statewide authorities.
  Replace hard-coded OH/KY: a grep finds OH/KY literals in ~167 script
  files (tests included), 6 backend function/shared files, and 12 permitting
  UI files. Audit each one.
- [ ] 3.2 Schema: add `country` (`US`/`CA`) to PermitLocality,
  JurisdictionProfile, SourceCollectionQueue and PermitLookupIndex. Fix
  the "OH or KY" field descriptions, and backfill `country:'US'` on
  existing rows through the outbox.
- [ ] 3.3 Mirrors per area (`profiles-<area>.json` plus `.slim`). Mirror
  sync covers enabled areas only, and memory-guard budgets scale per area.
- [ ] 3.4 Enumeration sources (free):
  - US: Census TIGERweb counties, incorporated places, and county
    subdivisions (townships/towns in the 20 strong-MCD states), plus
    consolidated city-counties and independent cities (VA, MD, MO, NV).
  - Canada: Statistics Canada census divisions and census subdivisions
    (2021 boundaries), mapped to each province's municipal types.
- [ ] 3.5 Type vocabulary: borough (PA/NJ/AK), town (New England/NY/WI),
  plantation (ME), parish (LA), independent city, consolidated
  city-county. Canada: regional municipality, rural municipality,
  municipal district, county (AB/NS), unorganized area. The identity key
  becomes `country|state|county|type|name`.
- [ ] 3.6 Address resolution: generalize `findLocalityByAddress` /
  `resolvePermittingAddress`, using the Census geocoder for the US and
  Nominatim plus point-in-polygon against StatCan census subdivisions for
  Canada. Regenerate the `main.ts` bundles (AGENTS.md caveat).
- [ ] 3.7 Statewide authorities per area: the state electrical/building
  program (OH BBS / KY DHBC equivalents), state DOT right-of-way, and
  state historic office. Seed list in the registry, with evidence rules
  unchanged.
- [ ] 3.8 Permitting UI and wizard: the state list and filters come from
  the registry; county/province labels; same-name disambiguation includes
  the country.
- Verify: every OH/KY suite and worker still passes on the registry
  (no behavior change for existing areas) before any new area is enabled.

## Phase 4 — Rollout scheduler + capacity

- [ ] 4.1 Areas advance one stage at a time behind gates: enumeration
  complete and identity clean (no unresolved same-name collisions) →
  offices seeded → research → verification → monitoring (the existing
  recheck loop watches for rule changes).
- [ ] 4.2 Concurrency: N areas active at once (start at 1). **Verification
  keeps a reserved share of fleet lanes (start at 50%)** so OH/KY keep
  progressing.
- [ ] 4.3 Write budget: bulk creates for profile/queue/locality rows,
  per-area write estimates shown before an area starts, and outbox pacing
  unchanged.
- [ ] 4.4 Replace the global expansion lock with per-area enablement from
  the coverage page (Brett's override). Verification mode semantics stay.
- [ ] 4.5 Pilot one neighboring state end to end before widening.
  **Proposed: Indiana** (township state like OH, so it tests the 3.4/3.5
  township path), with a written pilot report: counts, collisions, write
  cost, memory, and time per stage.

## Phase 5 — Verification throughput (runs alongside 3–4)

- [ ] 5.1 Target: lift promotions from ~4/h, attacking the largest gap
  reasons first: no_quote (3,402), unofficial_source (1,266) and
  no_research (821). Set a measured goal after a 24 h baseline on current
  code.
- [ ] 5.2 Per-area verification progress on the coverage page, using the
  same numbers as `verification_progress`.

## Phase 6 — Carry-over queue (from earlier sessions)

- [ ] 6.1 Live test of the setup wizard's locality/office flow (never run):
  same-name collisions, county pick, unverified offices, office deselect,
  electrical exclusion, edit-mode add/remove with a progress warning,
  multiple jurisdictions, pending apply, reload. Use Brett's 2026-11-30
  builder version of the popup.
- [ ] 6.2 `PERMITTING_UX_MASTERPLAN.md` P1–P4. The P2 job-card pass is in
  preview, not yet staff-validated or published.
- [ ] 6.3 Re-measure identical-looking locality groups (186 before the
  167 tombstones) and the 26 county-less live localities.
- [ ] 6.4 `PERMITTING_MASTERPLAN.md` W2.1 (OH BBS non-residential list) and
  W2.3 (KY DHBC roster): still blocked on verbatim-verifiable sources.
- Not in this plan (other modules, separate masterplans): the Estimator
  masterplans, FileBridge, SCALE real-world kiosk check, LOADING WS-5.

---

## Order of work

1. Phase 1 (app) and Phase 2 (coverage page shell) in parallel. Both are
   local-only and don't change the data model.
2. Phase 3 generalization, verified with no behavior change for OH/KY.
3. Phase 4 pilot (one state), then widen in Brett's priority order.
4. Phase 5 runs throughout; Phase 0 leftovers and Phase 6 slot in between.

## Open decisions for Brett

- Pilot state (proposed: Indiana).
- Include US territories (PR, GU, VI, AS, MP)? Default: no; DC yes.
- Verification share of fleet lanes during expansion (proposed: 50%).
