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

- [ ] `D-1` **[BIG — own program]** Duplicate profile merge: 1,013 duplicate
  name+type+county groups covering 3,127 of 5,069 Ohio profiles (Mason Township
  Lawrence alone exists 3x; the City of Mason 3x counting the county-less row).
  Scan machinery: `.audit-work/contamination-scan.cjs` (dupe census section).
  Design notes: canonical selection should prefer fips_code presence, then
  staff_verified research, then manual fields, then oldest record; mark losers
  `duplicate_of` (bridge already filters those) rather than deleting — no
  reference migration needed for the first pass. Watch for the bridge identity
  gap: `normalizePermitJurisdictionName` does not strip trailing type words, so
  "Mason" township and "Mason Township" township are NOT caught as dupes by the
  bridge even though they are the same entity.
- [ ] `D-2` **Site-identity verification (deep defense)**: fetch candidate site,
  confirm jurisdiction/county mentions in content before adopting — protects
  all adoption channels uniformly regardless of discovery-layer bugs.
- [ ] `D-3` **Garbage office-name guard**: concatenated nav-text extractions
  ("Pond Management Commercial Building Department") pass the ROLE_VOCAB filter
  because they contain domain keywords. Tighten upstream extraction
  (office-name-clean.mjs) rather than the bridge filter.
- [ ] `D-4` **Re-check staff_verified offices on quarantined domains**: 270 rows
  were human-verified, but some verifications were probably made looking at
  wrong-city evidence. Design: flag for re-verification, do not strip.
- [ ] `D-5` Verify estimator wizard end-to-end on a Mason Township address in
  the live app once the pipeline re-researches (confirm honest empty state,
  queued-research messaging).

## Rules of engagement for the dedupe program

- Never delete profiles in pass one — `duplicate_of` markers only.
- Re-read every record live before writing (mirror lags); rate-limit pacing
  150ms+ between writes (the 140/min entity_update budget is shared with the fleet).
- staff_verified data is never stripped by automation.
