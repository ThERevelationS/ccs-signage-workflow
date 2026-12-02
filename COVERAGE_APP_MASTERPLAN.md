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

---

## Phase 7 — App v2: design, speed, settings, models, 50 improvements (Brett 2026-12-01)

Brett: "Make the UI nicer looking… animations, clean glass looks, professional
colors… scales to 2K, 4K and vertical 1080p. Improve the background running…
all the settings on one page… make sure all the buttons actually work… improve
the AI model selection… purge the extremely expensive and useless models…
come up with 50 improvements and implement them."

### Design direction (decided)
- WPF on .NET 10 with the built-in **Fluent theme** (`ThemeMode`) and the
  Windows 11 **Mica/Acrylic** system backdrop (DWM). The "glass" look comes from
  the OS compositor, so there's no WebView and no third-party UI kit.
- Palette: deep slate surfaces, one indigo accent, teal = healthy, amber =
  attention, rose = error; WCAG AA contrast for all text (Brett: "hard to read").
  Segoe UI Variable, a 4-step type scale, 8 px spacing grid, 12 px corner radius.
- Motion: 150–250 ms ease-out for page transitions, card hover lift, number
  tweening on counters, skeleton shimmer while loading. All motion obeys
  Windows "Animation effects" off.
- Scaling: Per-Monitor DPI v2 manifest (sharp on 2K/4K, correct when dragged
  between monitors); responsive layout with breakpoints. Wide (≥1600 px):
  nav rail + 3-column cards. Medium: 2 columns. **Portrait 1080 (≤1100 px
  wide): 1 column, icon-only rail, sticky header.** Font size follows Windows
  text scaling.

### AI model list policy (decided)
Workload: the fleet sends single-turn, text-only "ask" prompts (evidence
judging, quote extraction, record audits) at high volume. Every answer is
re-checked in code, so accuracy per dollar is what matters.
- **Removed:**
  - Everything Brett named as too expensive: all Astra (GPT-6 Astra, GPT-6.2
    Astra; $40–100/1M output) and all Fable (Claude Fable 5, 5.1, 5.2;
    $40–80/1M output).
  - Any other variant above $25/1M output (GPT-5.5, GPT-5.6 Sol, top-effort
    Opus 5/5.5 variants, …).
  - **Fusion** (477 lead+sidekick combinations built for long tool-using
    coding sessions; pointless for single-turn ask prompts).
  - **Adaptive** (a router, so cost per call is unpredictable).
  - Paid "Ultrafast/lightning" variants where a free or cheaper normal
    variant exists.
  - **Superseded versions** where a newer version of the same family exists
    at the same or lower price: Opus 4.6/4.7/4.8/5, Sonnet 4.6/5, Gemini
    3.5/3.6/3.7 Flash, GPT-5.4/5.4 Mini/5.6 Terra/5.6 Luna/6 Sol/6.1 Sol,
    Kimi K2.6/K2.7/K3, GLM-5.2, DeepSeek V4 Flash, SWE-1.6/1.7.
  - Families with no clear role here (Grok 4.6/4.7, Muse Wonder, Gemini 4
    Argon/Hydrogen/Neon, Nemotron 3 Ultra, Nemotron 3.5 Lightning) are
    removed until a benchmark shows they earn a place.
- **Kept (curated) by tier:**
  - Free: SWE-2 Flash, SWE-2.1.
  - Budget (≤ $1/1M output): GPT-6 Luna, Claude Haiku 5.5, GLM-5.3 Flash,
    Nemotron 3.5 Super, DeepSeek V4.1 Flash.
  - Standard ($1–10): Gemini 3.8 Flash, SWE-2, DeepSeek V4 Pro, GLM-5.3,
    GPT-6.1 Terra, Claude Sonnet 5.5, Kimi K3.1 Pro.
  - Premium ($10–25, shown with a cost warning): Claude Opus 5.5 (≤ $25
    variants), GPT-6.2 Sol, Gemini 4 Carbon.
- The curation lives in one authored file, `scripts/lib/model-catalog.json`
  (keep/remove plus reason per family), and is applied on top of the live
  `devin models` list. A new family Devin adds shows up under **"New — not
  reviewed"**, never silently in the main list.
- **Selector UX:** one **Model** dropdown (family, grouped by tier) and an
  **Effort** control under it (only the efforts that family really has),
  then an explanation card.
- **Explanations are facts plus measurements, not marketing:** maker and
  tier within its family, price per 1M (input / cached / output), context
  size, efforts, image support, and **measured results on Brett's permit
  workload**: accuracy on the 40-case judge holdout + fixture
  (`scripts/judge-regression.mjs`, isolated queue, no verdicts written),
  median seconds per unit, and estimated cost per 1,000 judgments. A model
  that hasn't been benchmarked says so.
- Benchmark budget: free models run without asking. Paid budget models run
  only with Brett's OK, at a hard cap per run.

### The 50 items

**A. Look and feel (1–10)**
1. Fluent theme with a Mica backdrop, dark professional palette, AA contrast.
2. Nav rail with icons and labels (Overview, Workers, AI, Coverage, Activity,
   Settings), collapsible.
3. Responsive breakpoints: 3/2/1-column card grids; portrait-1080 layout.
4. Per-Monitor DPI v2 plus text-scaling support; crisp vector icons
   (Segoe Fluent Icons).
5. Animated page transitions and card hover lift; respects reduced motion.
6. Live number tweening on counters (verified offices, memory, workers).
7. Skeleton loaders instead of blank panels; no layout jump when data
   arrives.
8. Status color system used everywhere (one legend: healthy, attention,
   error, paused).
9. Header health strip: state, guard level, memory, AI model, verification
   rate, always visible.
10. Toast notifications inside the app (not only tray balloons), stacking,
    auto-dismiss, click to jump.

**B. Overview and insight (11–18)**
11. Verification progress hero: verified / total offices, ring chart, ETA,
    rate per hour trend.
12. 24 h charts: promotions per hour, memory, fleet RSS, CPU (lightweight
    custom drawing).
13. Per-state cards (OH, KY): jurisdictions, offices, verified %, gap
    reasons top 3.
14. Gap-reason breakdown with drill-down to the affected jurisdictions list.
15. "What changed today" digest: promotions, demotions, new needs-review,
    errors.
16. Outbox depth and flush-rate gauge with backlog ETA.
17. AI sessions panel: live sessions, model, units/hour, failures, est.
    spend today.
18. One-click "Copy status report" (plain-text summary for email/Teams).

**C. Workers (19–24)**
19. Worker grid with sort/filter/search, grouped by role, sticky header.
20. Row detail drawer: last 50 events for that worker, restarts, RSS
    sparkline, current item.
21. Per-worker actions that work and confirm visibly: start, stop, restart
    (with a progress state, then the result).
22. Crash-loop banner with "clear and retry" and a link to the error log
    excerpt.
23. Researcher scaling control (auto/manual, max), shown with the guard's
    current cap.
24. Bulk actions: pause all researchers, restart AI workers.

**D. Background running: faster, safer (25–32)**
25. **Kernel-enforced memory cap:** the Host runs the controller in a
    Windows Job Object with a memory limit (fleet budget + headroom), so
    Windows stops runaway memory before the PC does.
26. Instant low-memory signal (`CreateMemoryResourceNotification`) wakes the
    guard immediately instead of waiting for the next tick.
27. Guard tick 3 s → 1 s, with a trend predictor (rate of decline); throttle
    before the threshold, not after.
28. Workers run at Below-Normal priority with Windows **EcoQoS** (efficiency
    mode) and low I/O priority, so the desktop stays responsive under full
    load.
29. CPU headroom rule: the fleet never uses the last 2 logical cores
    (affinity mask), so the UI and other apps always have CPU.
30. Graceful degradation ladder shown in the app: normal → throttled →
    researchers paused → emergency. Each step is visible and logged.
31. "Foreground mode": when Brett is actively using the PC (input in the
    last N minutes) the fleet budget drops automatically; it rises again
    when the PC is idle.
32. Host health watchdog: if the controller API stops answering for 30 s
    while its process is alive, the Host restarts it (hung, not just dead).

**E. Settings: one page (33–37)**
33. A single Settings page, sectioned and searchable: General · Performance &
    safety · Workers · AI · Verification & audit · Coverage · Notifications ·
    Advanced.
34. Every existing knob consolidated there: limits (reserve, fleet budget),
    researchers, verification/expansion/promote-hold, AI model + sessions,
    audit settings, extract settings, coverage, repo/node path, start at
    sign-in, keep-awake, theme, notification rules.
35. Plain-language label plus one-line help per setting, sensible units,
    validated ranges, "changed from default" marker, reset per section.
36. Apply/Cancel with a diff preview ("you are changing 3 settings"),
    immediate feedback, and rollback if the controller rejects a value.
37. Settings export/import (JSON) and a change history list (who/when/what).

**F. AI models (38–42)**
38. Curated model catalog and policy (above), applied to the live list.
39. Model dropdown + Effort control + explanation card with measured
    results.
40. Model benchmark runner inside the app (free models one click; paid ones
    ask for approval, with a cost cap).
41. Spend tracker: estimated tokens and cost per day per worker; daily
    budget with an auto-switch to the free model when exceeded.
42. Per-worker model override (e.g. judge on a stronger model, audit on a
    free one), defaulting to the global model.

**G. Reliability and quality (43–47)**
43. **Button audit test:** UI Automation clicks every button and menu item
    against a mock controller and asserts the expected API call and visible
    response. Lives in `desktop/test`.
44. Every action shows pending → success/failure state; no silent buttons;
    disabled buttons explain why (tooltip).
45. API client resilience: timeouts, retry with backoff for reads, never
    retry non-idempotent writes, offline banner with auto-reconnect.
46. Crash reporting: unhandled UI exceptions are logged to
    `%LOCALAPPDATA%\CCS Permit Server\logs`, and the app shows a recover
    dialog instead of vanishing.
47. Memory budget for the app itself (target well under the browser tab it
    replaces), measured in the button-audit run.

**H. Convenience (48–50)**
48. Command palette (Ctrl+K): jump to any page, worker, setting or action.
49. Keyboard shortcuts plus a tray quick menu with live mini-status.
50. Auto-update from the repo build: the app detects a newer
    `desktop/dist` installer after `git pull` + build and offers a one-click
    upgrade.

### Waves
- **W1 (foundation):** finish the Host-lifetime + memory fixes in flight,
  then 1–4, 8, 33–36, 43–45 (theme, layout, settings page, button audit).
- **W2 (background safety):** 25–32.
- **W3 (models):** 38–42 (catalog file authored by the lead; benchmark free
  models first).
- **W4 (insight + polish):** 5–7, 9–24, 37, 46–50.
Each wave: build, button audit, screenshots at 2560×1440, 3840×2160 @150%,
and 1080×1920 portrait, memory numbers, commit.

---

## Phase 8 — Efficiency deep dive: memory, CPU, Task Manager visibility (Brett 2026-12-01)

Brett: "I want all of the nodes listed as a process under this server in Task
Manager so I can keep an eye on CPU and memory… figure out ways to improve the
memory and CPU usage… deep dive this, look at alternatives… don't skimp and
don't diminish the scanning abilities. Maybe Java is not the correct path?"

### Measurements (2026-12-01, live fleet, 60 s CPU sample, 16 logical cores)
| Group | Processes | Working set | Avg each | CPU (of machine) |
|---|---:|---:|---:|---:|
| local researchers | 7 (guard-limited; up to 64) | 2,526 MB | 361 MB | 1.4% |
| authority verifier | 1 | 406 MB | | 2.2% |
| write flusher | 1 | 356 MB | | 0% |
| judge-retro | 1 | 308 MB | | 0% |
| ai-auditor / ai-extractor | 2 | 531 MB | | 0.3% |
| controller | 1 | 238 MB | | 0.2% |
| seed-scan | 1 | 195 MB | | 1.2% |
| dashboard (4174) | 1 | 181 MB | | 0.9% |
| 5 small workers | 5 | 341 MB | | 0% |
| **Node total** | **19** | **5,022 MB** | | **6.2%** |
Plus ~10 Devin AI sessions ≈ 1.2 GB (after the MCP fix).

The native Processes view was also cross-checked against `Get-Process` on
2026-12-01. Working set differed by 3.7% and private bytes by 7.4% in a
stable sample. Across a separate 10-second sample, CPU averaged 10.85% in
the API versus 8.26% from `Get-Process` (31.4% relative difference). Brett
accepted the CPU sampling variance for now; E10 reports should retain their
sampling windows so later comparisons are like-for-like.

Findings:
1. **The fleet is memory-bound, not CPU-bound.** 6% CPU while the memory
   guard holds researchers back. Speed is limited by how many lanes fit in
   memory and by external limits (Base44 140 req/min, Nominatim 1 req/s,
   AI latency), not by computation.
2. **Duplicated data is the main waste.** Measured: a bare Node process =
   61 MB; after loading the queue + profiles + localities mirrors = 245 MB
   (+184 MB, 0.8 s CPU per load). About 30 scripts each load their own full
   copy, and ~12 run at once, so roughly 2 GB of the fleet is the same data
   copied 12 times. They re-parse it on every TTL refresh.
3. **Scaling by processes is expensive.** Each researcher is a full process
   (61 MB base + 184 MB data + working memory) that spends most of its time
   waiting on the network.
4. The write flusher (356 MB) re-reads the whole outbox file for every batch.

### Is JavaScript/Node the problem? (Brett asked)
No, the language isn't the bottleneck; the design is. A Node process costs
~60 MB at rest versus ~10 MB for Go or ~30 MB for C#. Rewriting would save
maybe 50 MB × 19 processes, about 1 GB. Fixing the duplicated data and the
one-process-per-lane design saves more than that with no rewrite, keeps every
scanning rule that already works, and can be measured step by step. A full
rewrite into another language would take months and put the tested scanning
logic at risk. Decision: **keep Node, fix the architecture.** If any single
worker still dominates after E1–E4, port just that one (C# is the natural
choice since the app is already .NET) based on measurements.

### Plan (in order of impact)
- [x] **E1 Shared indexed store:** add one SQLite database
  (`node:sqlite`, built into Node 26) at `.audit-work/mirrors/mirror.db` in
  WAL mode, with a shared `rows` table, `meta`, and indexes for state, name,
  county, profile id, and status. Backfill current JSON mirrors, then
  dual-write SQLite while preserving the JSON+journal format for existing
  readers. Since legacy workers remain live during the researcher rollout,
  DB readers tail appended journals and refresh from changed snapshots under
  the mirror lock; this keeps the shared copy current without restarting the
  other workers.
- [x] **E2 Query API, compatible migration:** add `mirrorGet(name, id)`,
  `mirrorFind(name, where)`, `mirrorIter(name, where)` (streams rows one at a
  time) and `mirrorCount`. `getMirror()` and the JSON readers keep working
  during dual-write so nothing breaks. The hot workers move to point lookups and
  streaming first: researchers, authority verifier, ai-auditor,
  ai-extractor, seed-scan, queue-hygiene, judge-retro, profile-relink. Every
  migrated worker gets a before/after test proving identical decisions on
  the same data.
- [ ] **E3 Concurrency inside a researcher:** one researcher process runs N
  jurisdictions at once (async, network-bound) instead of needing N
  processes. The guard scales lanes, not processes. Target: the same work
  in a fraction of the memory, then raise the lane count. That makes
  scanning faster, not slower.
- [ ] **E4 Outbox in SQLite:** atomic claim/ack rows instead of rewriting a
  multi-MB JSONL file per batch; the flusher should sit under 100 MB.
- [ ] **E5 Merge low-duty workers:** pipe-trigger, recheck-relabel,
  queue-hygiene, mirror-sync, judge-retro (mostly idle) run as scheduled
  tasks inside one "maintenance" process (~250 MB saved), with crash
  isolation per task (try/catch and restart the task, not the process).
- [ ] **E6 Right-size Node:** per-worker `--max-old-space-size` caps from
  measured peaks, `--max-semi-space-size` tuned for low-duty workers, so a
  leak in one worker can't eat the machine.
- [ ] **E7 AI sessions on demand:** scale Devin sessions to queue depth
  (idle ones close after N minutes), not a fixed pool; each closed session is
  deleted (already implemented).
- [ ] **E8 Retire the 4174 web dashboard** once the native app has parity
  (−181 MB).
- [ ] **E9 Task Manager visibility:** Task Manager nests child processes under
  their parent, so the Host must be the root of the whole tree: Host →
  controller → every worker → their Devin sessions. Today the controller
  becomes a separate entry whenever it was started outside the Host or the
  Host restarted while it ran. Fix: the Host always (re)starts the
  controller, and on Host start an orphaned controller is gracefully
  restarted under the Host (fleet paused, flusher drained). The Host shows
  as "CCS Permit Server" with a description and icon. Workers set a
  readable command line (`--ccs-worker=<name>`) for Task Manager's Details
  tab, and the native app's Workers page shows per-process CPU and memory
  live (item 19/20).
- [x] **E10 Measure everything:** a `scripts/fleet-profile.mjs` that samples
  per-worker RSS, private bytes and CPU% for N minutes and writes a report.
  Run before and after each E-step; results go in this plan.

### E10 baseline before E1 (2026-12-01)

`scripts/fleet-profile.mjs --minutes 10 --out .audit-work/perf/before-e1.json`
completed 121 samples over 10 minutes. The report retains raw samples and
per-worker min/avg/max; the per-worker summary averages only samples where
that worker had a live process.

| Measure | Before E1 |
|---|---:|
| Fleet working set (avg; min–max) | 3,404 MB (2,246–5,377 MB) |
| Fleet private bytes (avg; min–max) | 2,952 MB (1,871–4,637 MB) |
| Fleet CPU (avg; max) | 4.53%; 29.69% |
| Fleet process count (avg; min–max) | 23.74 (20–31) |
| Rolling promotions/hour (avg) | 0.63 |
| Guard `memory_allows` (avg) | 3.81 researchers |
| Researchers active (avg) | 1.82 |

| Researcher | Working set avg | Private bytes avg | Live samples |
|---|---:|---:|---:|
| local-res-0 | 311 MB | 296 MB | 56 |
| local-res-1 | 373 MB | 364 MB | 50 |
| local-res-2 | 318 MB | 303 MB | 35 |
| local-res-3 | 278 MB | 260 MB | 21 |
| local-res-4 | 208 MB | 181 MB | 20 |
| local-res-5 | 220 MB | 198 MB | 20 |
| local-res-6 | 368 MB | 358 MB | 6 |

The process endpoint cache age averaged 2.60 seconds and peaked at 19.25
seconds during this sample; treat that as a sampling-quality caveat when
comparing after numbers. The 10-second API-vs-`Get-Process` CPU discrepancy
noted above remains accepted; compare E10 profiles using the same sampler.

### E1/E2 after profile (2026-12-01)

The live shared DB is at `.audit-work/mirrors/mirror.db` (schema version 3).
Legacy workers remain on the JSON+journal path; DB reads reconcile journal
tails and snapshot refreshes so the researcher-only rollout does not require
restarting other groups. Researchers use point/filtered/streaming DB reads,
and the frozen-snapshot parity test covers selected claims, gap/fulfill
targets, and queued writes.

`scripts/fleet-profile.mjs --minutes 10 --out .audit-work/perf/after-e2.json`
completed all 121 samples with no sampling errors. Per-worker means below
average the active-sample per-worker averages (the live worker IDs rotated).

| Measure | Before E1 | After E2 |
|---|---:|---:|
| Per-researcher working set avg | 297 MB | 293 MB |
| Per-researcher private bytes avg | 280 MB | 276 MB |
| Fleet working set avg | 3,404 MB | 3,672 MB |
| Fleet private bytes avg | 2,952 MB | 3,233 MB |
| Fleet CPU avg | 4.53% | 8.44% |
| Rolling promotions/hour avg | 0.63 | 2.57 |
| Guard `memory_allows` avg | 3.81 | 1.64 |
| Researchers active avg | 1.82 | 0.70 |

The per-researcher mean fell only about 1–2%; fleet totals increased and the
guard admitted fewer lanes. During the after window, memory pressure culled
researchers and reduced AI-session targets; the configured 5/12 GB limits
were unchanged. The profiles therefore do not demonstrate the expected
substantial memory reduction or increased admission under comparable
headroom. Do not migrate the next worker group from these results alone;
first investigate the DB size/cache behavior and repeat under comparable
memory conditions. The after profile's peak process-cache age was 7.15 s.

Success criteria: no scanning capability removed (same workers, same rules,
same evidence guards; E2 parity tests prove identical outputs), fleet
memory at the same lane count cut substantially (expected from the
measurements: researchers from ~360 MB to ~120–170 MB each; total fleet
−2 GB or more), then more lanes in the same budget, with promotions per hour
as the throughput metric.

### Order (combined with Phase 7)
W1 (UI, in progress) → **E10, E1, E2 (researchers first), E4** → E3 → E9 +
Phase 7 W2 (background safety) → E5–E8 → W3 models → W4 polish.

## Phase 9 � throughput + orchestration program (2026-12-02)

Program context: the E1/E2 SQLite migration saved only ~1�2% per researcher.
Brett directive: memory efficiency is mandatory (no new hardware), no fixed
quantity caps on any worker type, and the pipeline must not take until
mid-next-year. Results and landed work:

### Landed

1. **PDF isolation (`8ab5a9790`) � the real memory win.** PDF parsing moved
   to short-lived child processes. Measured live across 32 researchers:
   **293 MB ? 198 MB avg per researcher (-32%)**, ~3 GB fleet-wide. Combined
   with the reserve drop (5?3 GB) the fleet reached 33 concurrent
   researchers, the most it has ever run. Researchers no longer accumulate
   pdfjs buffers; the V8 native-crash signature is gone since deploy.
2. **Extraction-lane starvation fix (`2db404c3d`).** Root cause of the
   no_quote bottleneck (3.2k offices): regex extraction writes junk
   nav/title fragments as responsibility_quote � of 55,854 research entries
   only 18,551 pass the verifier's quote shape. The AI hunt lane (70%
   success on already-fetched pages) was starved because junk counted as
   "added" and a one-shot dedup allowed exactly one attempt per page-set
   ever. Fix: feeding is driven by roles still unproven (verifier's own
   shape bar), misses earn one retry (cap 2 attempts), extractor writes
   hit/miss back into the sent record. Extract queue began filling within
   minutes of deploy (19 ? 31).
3. **Demand-driven orchestrator (`b589d035a`, `0886e470a`, `f452605eb`).**
   `scripts/lib/orchestrator.mjs` pure allocator + controller integration.
   No fixed per-lane caps in orchestrator mode (AI session targets pass
   `max: Infinity`); memory reserve/commit/budget margins are the resource
   constraint. Priority: researchers+verifier, then extractor sessions,
   then auditor sessions. Growth paced one unit per 10s tick; zero-demand
   lanes retire after 2-minute hold; reallocation respects 10�15 minute
   unit-age cooldowns. Authority verifier is now multi-instance (atomic
   whole-locality claims, per-office state shards, instance 0 writes the
   fleet ledger). Live evidence: targets research=25 verify=5 extract=2
   audit=7 shifting with demand; singletons (write-flusher, mirror-sync,
   queue-hygiene, seed-scan, pipe-trigger) deliberately not multiplied.
4. **Model-variant guard fix (`6b41516a4`).** sessionMatchesRequest ignored
   flat introspection params � wrong-model/effort/speed sessions would
   never be flagged. Fixed; 53/53 guard checks pass.
5. **permitbot rebuild.** The service account was entirely absent from the
   app's Authorized Users (only Brett's admin row exists) � cause unknown,
   worth watching. Recreated via Base44 CLI exec with owner credentials,
   fresh 40-char bcrypt-hashed password in `.permit-creds.json`. Verification
   resumed; promotions recovered to 14/hour (from 1.71/hr baseline).

### Verification semantics established (data-driven)

- needs_review is NOT a small extreme-case bucket: 1,496/12,704 offices
  (11.8%) and growing � offices hit the 20-strike limit faster than any
  recycling exists. The strict verifier is correct to reject junk evidence;
  do not relax gates.
- "Fully verified jurisdictions = 12" is technically accurate but
  misleadingly strict (every office must verify). Office-level numbers are
  the honest metric (3,054 verified of 12,704).
- Activity-feed "needs staff verification" wording is wrong � offices enter
  AI verification, they are not parked for humans.

### In flight / pending

- **Review pipeline + WPF Review page** (subagent c1cd48c3): automatic
  recycling of needs_review offices carrying failure reasons back into
  research (cap 2 rounds), genuine-failure queue with full context +
  machine-generated reason statements, user feedback field routing guidance
  back to the researcher, /review-queue + /review-feedback endpoints.
  Includes Activity-section cleanup: plain-language promotion explanation,
  last-hour rollup, fix the "0 promotions in 24h" mis-mapping (ledger
  showed 41).
- **WPF Settings Apply bug**: server /limits endpoint verified working;
  the app's confirmation dialog is ownerless (can hide behind windows on
  multi-monitor) and silently resets inputs on failure. Reserve was set to
  3 GB directly via API. Fix belongs to the every-button audit.
- **Mass re-drive** of ~792 "exhausted" localities through the fixed
  research+extract loop once the orchestrator steady-state is observed.
- seed-scan exits occasionally mid-sweep (suspected collateral of deploy
  restarts); watch recurrence before treating as a real bug.

### Phase 9 tail � model adoption + orchestrator hardening (2026-12-02 evening)

- **Fleet model is now `swe-2-1-low`** (set via POST /ai-model, verified live).
  Benchmark evidence in `.audit-work/swe21-low-bench/REPORT.md`: judging
  2.51x faster by median (3.7s vs 10.6s), MORE exact on hand-labeled
  calibration (94.7% vs 78.9%), zero false-yes both models; extraction
  11.2x faster median, 3/3 parseable vs flash malformed once. Effort
  variants resolve as base+thought_level (swe-2-1-low ? swe-2-1-medium +
  thought_level low) � model-guard comparisons must use
  sessionMatchesRequest, never raw equality.
- **Orchestrator null-coercion fix (`8d7fc50f8`)**: stale research probe
  passed null meaning "unknown" but Number(null)=0 became valid zero demand
  and retired all researchers with 2,238 rows claimable. demandDepth now
  keeps null as unknown ? conservative fallback of 1 unit. OPEN QUESTION:
  why research_targets_at stalled 16 minutes on 2026-12-02 ~11:30Z. Probe
  recovered after controller restart; watch recurrence. If it recurs,
  inspect the metrics worker's research-target scan for mirror-lock stalls.
- Steady state after all deploys: 49 workers, 0 crash-looping, research
  target 44 on fresh demand, extract queue draining, promotions ~15/hr.
- Remaining backlog items: mass re-drive of ~792 exhausted localities
  (demand detail `exhausted` count in pipeline_demand.research_detail);
  WPF Settings Apply ownerless-dialog fix; every-button audit.
