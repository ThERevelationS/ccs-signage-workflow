# CCS Permit Server — Desktop App + North America Coverage Masterplan

Owner: Brett. Started 2026-12-01. Scope grant (Brett, 2026-12-01): the permit
server/fleet, its dashboard, the coverage page, and the permitting data model
and functions needed to cover new states and provinces.

Brett's decisions (2026-12-01):
- **App:** a real installed native Windows app (no browser, no WebView) for the permit server.
- **Coverage page:** a checkbox for every US state + DC and every Canadian
  province/territory (13). A checked area gets **full coverage** (county /
  city / village / township breakdown with offices). **Default: OH + KY only;
  no others for now.** Scan efficiency comes first, starting with the AI
  model switch to SWE-2 Flash Medium.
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
- Leftovers moved to Phase 1 (1.3 alert, 1.7 quarantine, 1.8 probe).

## Phase 1 — Native desktop app (real install, no browser, no WebView)

Brett's call (2026-12-01): a real installed Windows app, not a browser tab
and not a WebView. Measured context: the browser tab costs ~0.15–0.4 GB.
The real memory pressure was elsewhere (see 1.0), so the app is about
reliability and a cleaner tool, not raw scan speed.

- [x] 1.0 Memory cleanup (2026-12-01): every fleet AI session (`devin acp`)
  loaded Brett's user MCP servers (~400–600 MB per session; 8 sessions ≈
  3.5 GB). `tools/mcp-fleet-guard.cmd` now wraps the 5 stdio servers in
  `%APPDATA%\Devin\mcp_config.json` (backup in
  `D:\devin-tmp\mcp_config.backup-*.json`). With `CCS_FLEET_ACP=1` they exit
  immediately; everywhere else they run normally. Measured: 1 child
  process per fleet session vs 19. The fleet side (setting the env) ships in 1.9.
- [x] 1.1 Stack: **.NET 10 (LTS, supported to 2028-11) WPF**, self-contained
  single-file publish (win-x64), so the installed app needs no runtime. Solution at
  `desktop/CcsPermitServer/`. Installed 2026-12-01: .NET SDK 10.0.404 (released
  2026-11-10; .NET 8 went out of support 2026-11-10) and Inno Setup 6.7.3
  (free for commercial use; WiX v6+ carries a maintenance-fee EULA for companies).
- [ ] 1.2 `CCS Permit Server.exe` (UI): main window plus tray icon (WinForms
  NotifyIcon via `UseWindowsForms`, no third-party packages). Talks to the
  controller API `127.0.0.1:4175` with HttpClient, polling every 3 s with
  incremental updates. Screens:
  Overview (state, Start/Pause/Resume/Stop, verification switch, memory
  and commit gauges with a 30-min sparkline, verification progress),
  Workers (live grid: status, pid, RSS, restarts, last event, start/stop),
  AI model (1.5), Coverage (Phase 2), Activity (event tail and errors).
- [ ] 1.3 `CCS Permit Server Host.exe` (headless supervisor, starts at
  sign-in): keeps `node scripts/permit-server.mjs` alive (restart with
  backoff, graceful stop via `/stop`), raises tray toasts (crash loop,
  memory emergency, fleet stopped > 1 h, AI model mismatch). Runs in Brett's
  user session because the fleet needs his Devin credentials and profile. A
  true Windows service (runs before sign-in) would need a service account
  with a password; with an Azure AD sign-in that's an open decision, not a
  default.
- [ ] 1.4 Installer: Inno Setup `CCS-Permit-Server-Setup.exe` → `C:\Program Files\CCS Permit Server\`,
  Start Menu and Desktop shortcuts, sign-in auto-start for the Host,
  Add/Remove Programs entry, repo path setting (default
  `D:\DevinProjects\ccs-signage-workflow-clean`). It replaces the old
  `tools/permit-server-launcher` tray exe and the `\CCS Permit Server`
  scheduled task; the installer removes both.
- [ ] 1.5 AI model selector screen: the full list from `devin models` (56
  families, every variant) with current cost per 1M tokens (input / cached /
  output, or Free), context size, search, grouped by family. Paid models
  need an explicit confirmation. Data comes from controller `GET /models`
  (built in 1.9).
- [ ] 1.6 Parity, then retire the 4174 web dashboard (stop the `dashboard`
  worker; saves its process + the browser tab).
- [ ] 1.7 Crash-loop quarantine from memory-pressure episodes clears on
  boot once margins are clean; code-error loops stay quarantined.
- [ ] 1.8 Memory probe flapping (typeperf degraded↔recovered every ~3 min)
  gets root-caused; the noise hides real alerts.
- [ ] 1.9 Controller + fleet groundwork (in progress 2026-12-01):
  `scripts/lib/devin-models.mjs` (parse + cache `devin models`), `GET
  /models`, `POST /ai-model` (exact ids only; paid needs `confirm_paid`),
  `ai_model` in server-control (default `swe-2-flash-medium`), sessions
  verify the resolved model from ACP `configOptions` and refuse mismatches,
  and the fleet acp env sets `CCS_FLEET_ACP=1`. The interim dashboard gets
  the model card + coverage tab until the native app replaces it.
- Verify: installer install/uninstall on this PC, cold boot → Host starts →
  controller up, kill the controller → Host restarts it, window/tray
  screenshots, memory of the UI process.

### AI model (2026-12-01)
- Brett: switch the fleet from SWE-2.1 to **SWE-2 Flash Medium**
  (`swe-2-flash-medium`, free) as the first efficiency step.
- Probed: `swe-2.1` resolved to `swe-2-1-medium` (free, what the fleet ran).
  **An unknown or misspelled model id silently resolves to `swe-2-high`
  (paid)**, and the old code's fallback was `swe` (also paid SWE-2). The
  selector only accepts exact ids, and every session checks the model it
  actually got.

## Phase 2 — Coverage page (local, in the app)

Brett (2026-12-01): checkboxes for every state and province, **default OH +
KY only, don't add any others for now**. Scan efficiency work comes first.

- [ ] 2.1 `scripts/lib/coverage-areas.mjs`: 50 states + DC (Census region)
  and 13 provinces/territories; no US territories.
  `.audit-work/coverage.json` is controller-owned; default enabled = US-OH,
  US-KY.
- [ ] 2.2 `GET /coverage`, `POST /coverage {area, enabled}`. OH/KY show live
  counts (jurisdictions, offices, verified). Any other area can be checked
  and saved, but shows `queued — not supported yet` and changes nothing in
  the fleet until Phase 3 lands.
- [ ] 2.3 Coverage screen in the native app (interim tab in the 4174
  dashboard first): grouped by region, region select-all, stage chips
  (`queued → enumerating → identity → offices → researching → verifying →
  monitoring`).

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

1. Phase 1.0/1.9 (memory cleanup, model switch + selector, coverage API): in progress.
2. Phase 1 native app + Host + MSI; Phase 2 coverage screen inside it.
3. Phase 5 efficiency work (faster scans) before any new area is enabled.
4. Phase 3 generalization, then Phase 4 pilot when Brett enables an area.
5. Phase 6 carry-over slots in between.

## Open decisions for Brett

- True Windows service (runs before sign-in) needs a service account with a password; the default is a sign-in Host in your session.
- Pilot state when expansion starts (proposed: Indiana).
- Verification share of fleet lanes during expansion (proposed: 50%).
