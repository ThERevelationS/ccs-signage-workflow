# Manual Locality Research — masterplan

**Direction from Brett (2026-12-08):** when an address search in the permit setup
wizard can't find the locality, a manual search must be built in, backed by the
fleet's research machinery. Architecture chosen: **cloud instant pass + fleet
deep-verify**.

## Current state (verified against the remote sandbox 2026-12-08)

- The wizard (`src/components/permitting/PermitSetupWizard.jsx`, ~1,800 lines)
  resolves addresses through `resolvePermittingAddressV3`.
- On a miss, it opens the locality picker pre-filled with `data.ai_locality_name`.
  If nothing matches, the picker shows a dead end: **"No jurisdictions match
  this search."** (line ~1351). That empty state is the hook point.
- `AIOfficeResearchDialog.jsx` exists but is a display component — the research
  trigger lives elsewhere (or was removed); verify its parent before reuse.
- Everything runs through `staffEntities`/session auth — new functions must read
  with `asServiceRole` (hard-won lesson in AGENTS.md).

## Design

### 1. Cloud instant pass — ALREADY EXISTS: `jurisdiction_research`

**Discovery (2026-12-08, remote sandbox):** the instant pass does not need building.
`base44/functions/jurisdiction_research/entry.ts` is live in production and takes
`{jurisdictionName, jurisdictionState, jurisdictionType, includeParentCounty}` — an
ARBITRARY place by name, no pre-existing locality row required. It runs InvokeLLM
with `add_context_from_internet: true`, returns `{success, data}` with structured
`office_research` (officeResearchResponseSchema), contact_info, documents,
authority_candidate, data_quality — sanitized. It returns research data only;
it does not write offices anywhere — consumption is the caller's job.
The wizard never invokes it today — the only missing pieces are the UI hook,
the consume/apply path, and the fleet queue.

Original plan for a new function (superseded, kept for the input contract notes):

Input: `{ place_name, county, state, address?, session_token }`.
- Authenticate like other session functions; read/write with `asServiceRole`.
- One `InvokeLLM` web-search pass: "find the permitting/zoning/building offices
  for <place>, <county>, <state> — names, roles, phones, official URLs,
  confidence". Structured JSON output. Reuse the fleet's research prompt
  patterns (`scripts/office-research.mjs` in the local repo) — condensed to a
  single pass, not the full multi-step crawl.
- **Queue the deep verify in the same call**: upsert a `PermitLocality` row
  (or reuse the seeding path the loc-seeder uses — investigate how
  `loc-seeder` created the original rows, since consistency matters) with
  `research_requested_at` / `research_request_reason: 'manual_search'` so the
  local fleet picks it up. If a locality row already exists (matched nothing
  only because it lacks offices), just flag it.
- Return the instant-pass results for display: office candidates with
  confidence + sources. Nothing is written as verified — the instant pass is
  advisory display data only.

### 2. Wizard UI hook (PermitSetupWizard.jsx) — exact anchor verified

Empty-state anchor: `PermitSetupWizard.jsx` line ~1351 — the plain dead-end div
"No jurisdictions match this search." inside the locality picker CommandList.
Resolution data available in scope: `resolution.ai_locality_name`, geocode
county/state. The wizard currently has NO invocation of jurisdiction_research
anywhere — this is a greenfield hook, not an extension.

OPEN DESIGN QUESTION for the implementer: how do research results become usable
offices in the permit plan? Investigate how the review/office-management UI
consumes jurisdiction_research output today (something must — check
PermitSetupReview.jsx, AIOfficeResearchDialog parentage, office picker flows)
and reuse that path rather than inventing a second one. Fallback: manual-office
mechanics already in the wizard (manualOffice ref, line ~576).

- In the locality picker empty state ("No jurisdictions match this search"),
  render a **"Research this place"** button using the resolved
  `ai_locality_name` + county/state from the geocode.
- Clicking calls `manualLocalityResearch`; show a loading state (~30-60s),
  then the candidate offices as selectable rows with source links and an
  explicit "unverified — confirm by phone" banner. Selecting one attaches it
  to the permit plan as a manual office (the wizard already has manual-office
  mechanics — `manualOffice` ref, line ~576) so no new downstream plumbing is
  needed.
- Also show "deep verification queued — results improve automatically"
  messaging so staff know the fleet is on it.

### 3. Fleet deep-verify watcher (local, `scripts/`)

- New worker in the permit-server topology: poll PermitLocality rows with
  `research_requested_at` set and no completed research since; feed them
  through the existing research pipeline exactly as if the expansion lanes
  had seeded them; clear the flag when done.
- Workers already idle-check via `waitWhilePaused` — follow the established
  worker-loop pattern (heartbeat file, claims, cooldowns).

### 4. Cost/scale notes

- Instant pass costs one InvokeLLM call per manual lookup — trivial at
  counter-use volume. No caching needed initially.
- The fleet deep-verify is the same cost profile as current research.

## Build order

1. `manualLocalityResearch` function (testable in isolation via `sandbox run`).
2. Wizard hook (smallest possible diff — empty-state block only).
3. Fleet watcher worker.
4. Verify end-to-end in the sandbox preview with a known-missing address
   (pick a real small OH township not in the data — check the call list for
   candidates). Do NOT publish; Brett publishes.

## Constraints / gotchas (from AGENTS.md)

- Never raw `base44.entities[...]` for gated entities — use `staffEntities`.
- Session functions must read with `asServiceRole`.
- Do not publish/deploy; sandbox edits only, then report.
- The production wizard is `resolvePermittingAddressV3` now (not V2).
- Batch entity reads cap at 100 silently.
