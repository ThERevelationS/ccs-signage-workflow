# Data Integrity Program — permitting repository

**Origin (2026-12-03, Brett):** "Something is majorly wrong with how the information
is being presented on the app. They all show the same information!" — the Mason
Township (Lawrence County) permit wizard showed six offices sharing one phone,
one website, and garbled names. Diagnosis showed the presentation layer was
faithful; the data itself was corrupt in four compounding ways.

## What was fixed (all deployed/verified 2026-12-03)

### Phase 1 — presentation (live, bundle index-us7OUGIY)
Unverified offices in the permit wizard collapse into a single expandable
reference row ("Unverified research — N possible offices found, none confirmed
yet") with no selection theater. Verified offices keep the full selection UI.
Queued-apply messaging is explicit when nothing is verified. Commit `1e2abe41d`
on origin/main.

### Phase 2 — data surgery (complete)
- **80/80 Ohio JurisdictionProfiles quarantined**: cross-county same-name
  contamination (township carrying a different-county same-name city site).
  `website_url`/`permitting_url` cleared, `office_research` nulled, tombstone
  appended to notes. Kentucky scan: zero (KY has no townships).
  List: `.audit-work/quarantine-list.json`.
- **199/199 PermitLocality records cleaned**: 788 contaminated office rows
  stripped (contact_website carried a quarantined wrong-city domain AND not
  staff_verified). 270 staff_verified rows preserved — human truth wins even
  though some of those verifications were probably made against contaminated
  evidence (see open item D-4). Result: `.audit-work/locality-cleanup-result.json`.
- Locality-level cross-check confirmed zero independent locality-layer
  contamination — offices were built from their own linked profiles, so the
  profile quarantine fixed the true source; remaining healing flows through
  the normal verify-and-promote channel.

### Phase 3 — prevention (commit `f915ef137`, deployed via controller restart)
Four discovery-layer contamination vectors fixed: county-aware identity
equivalence in T4, wikidata county disambiguation, county-scoped search-engine
queries, type-appropriate domain guesses.

## Open items

- [x] `D-1` **DONE 2026-12-04** Duplicate profile merge — executed across
  OH+KY: 1,060 duplicate name+type+county groups, 3,242 writes, zero failures.
  Post-run census (scripts/permitting-dedupe-verify.mjs, VERIFY PASS): every
  group has exactly one live canonical, 2,235 profile tombstones + 203 locality
  tombstones, zero orphans/cycles/multi-live survivors. Key implementation
  fact: JurisdictionProfile silently drops undeclared schema fields on write,
  so `duplicate_of` cannot stick on profiles — losers carry
  verification_status 'duplicate' + a notes `duplicate_of=<id>` marker
  instead (consumers already filter the status; PermitLocality keeps the real
  field). Canonicals union-filled empty fields only; nothing was deleted;
  staff_verified content never stripped. 159 canonicals needed reactivation
  from 'historical' (sweep-collapse artifact — the collapse could cascade-mark
  every copy in the mass-dupe clusters including the content-best row);
  scripts/permitting-dedupe-reactivate.mjs restored them to needs_verification.
  Create-time guards (scripts/lib/profile-create-guard.mjs, 10/10 unit tests)
  now wire the sweep, office-researcher and bulk-drafts create paths: a live
  variant-normalized point-read adopts existing rows or resolves tombstones to
  their canonical, so the 46x/42x mass-create race cannot recur.
  OPEN follow-ups: (1) Troy-Geauga was re-contaminated with troyohio.com data
  AFTER the quarantine — quarantine writes stick but the research-adoption
  prevention gap is still open; (2) D-5 wizard verification still needs a
  running pipeline.
- [x] `D-2` **DONE 2026-12-03** (commit `4ca5ed335`, deployed): site-identity
  verification implemented as `siteJurisdictionVerdict` in office-research.mjs
  — content must not contradict jurisdiction identity before adoption.
  confirmed/mismatch/unclear verdicts: own-county mention confirms; "City of X"
  branding contradicts a township outright; 2+ mentions of a different
  same-state county with zero of ours is a pattern. Unclear never blocks
  (small-town sites rarely name their county). Wired at both adoption points:
  discoverSite drops mismatched candidates so county fallback engages, and the
  T4 loop skips extraction on contradicting crawls with a visible rejection
  event. Manual website fields never second-guessed.
- [x] `D-3` **DONE 2026-12-03** (commit `06af2ac15`, deployed):
  `isConcatenatedOfficeName` in office-name-clean.mjs detects the fabrication
  shape (non-permitting division starter + later permitting anchor). Measured
  in production: 271/35,304 OH and 30/8,157 KY role rows are artifacts
  ("Cemetery Road Department" x38, "Park District Planning Commission" x26,
  "Pond Management Commercial Building Department" x19). Wired at both ends:
  regex extraction drops composites at source; authority verifier retires the
  stored rows as office_name_junk through the normal channel. Place names
  protected (Brook Park / Terrace Park / Parkman verified in 23-case test).
- [x] `D-4` **REPORT DELIVERED 2026-12-03**: `.audit-work/d4-report.json` —
  53 staff_verified offices in 26 localities were verified against wrong-city
  evidence (after excluding 64 owner-self rows where the locality IS the
  domain owner). Worst cluster: Monroe County villages (Miltonsburg x4,
  Beallsville x3, Graysville x2, Malaga Township x4) verified on
  monroeohio.gov — the City of Monroe in Butler County. CAVEATS for the human
  reviewer: county-domain rows (e.g. "Richland County Building Department"
  in Butler/Shiloh/Carey) may be legitimate county administration misattributed
  by the quarantine list's owner inference — check the locality's own county
  before stripping. FLAGS APPLIED 2026-12-03: all 27 localities patched live, 54 offices flipped
  staff_verified -> needs_recheck with recheck_reason naming the wrong-city
  domain and its true owner (verified live on Miltonsburg). 8 rows skipped by
  the never-clobber guard because they had already left staff_verified (the
  verifier fleet was actively working them). Nothing stripped — the verifier
  re-proves each office through the normal channel; false positives re-verify
  quickly against correct evidence. Result: .audit-work/d4-apply-result.json.
- [x] `D-5` **DONE 2026-12-03**: Mason Township end-to-end verified — locality
  `6ae9a6c357c142fb55fae448` has zero offices; wizard renders the honest empty
  state. Mason dedupe (first D-1 batch) applied: canonical township
  `6adf8aaa1131cac751a280e5`, canonical city `69a5f94f713bed72e9b1c9f4`, four
  unlinked losers marked duplicate_of.
- [ ] `D-5` Verify estimator wizard end-to-end on a Mason Township address in
  the live app once the pipeline re-researches (confirm honest empty state,
  queued-research messaging).

## Rules of engagement for the dedupe program

- Never delete profiles in pass one — `duplicate_of` markers only.
- Re-read every record live before writing (mirror lags); rate-limit pacing
  150ms+ between writes (the 140/min entity_update budget is shared with the fleet).
- staff_verified data is never stripped by automation.
