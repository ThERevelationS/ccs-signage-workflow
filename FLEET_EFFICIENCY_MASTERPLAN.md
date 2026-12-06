# Fleet Efficiency Masterplan

**Program goal (per Brett, 2026-12-03):** make the permitting fleet better, more efficient, burn fewer AI credits **while retaining quality outputs**, gain more throughput, and never crash the host machine. Even small improvements matter — they multiply across thousands of offices.

Scope: the local fleet pipeline (`scripts/permit-server.mjs`, `scripts/lib/devin-llm.mjs`, `scripts/lib/promote-judge.mjs`, `scripts/lib/needs-review-adjudication.mjs`, `scripts/permitting-ai-auditor.mjs`, `scripts/permitting-local-researcher.mjs`, `scripts/lib/controller-metrics-worker.mjs`) plus the desktop app's fleet surfaces. All work is local-first; nothing pushes without Brett's say.

---

## Incident postmortem — the silent judge-lane burn (2026-12-03)

**What happened:** the batch-hoisting restructure (`b406dd399`) rebuilt `judgeUnit`'s return object and dropped its `meta` field entirely — no `prompt_version`, no `roles`/`cand_hash`, no `office_id`. Every verdict produced after that deploy read as stale to the consumer (`meta.prompt_version !== JUDGE_PROMPT_VERSION`) and was discarded. The judge lane — the deepest backlog at ~10k offices — burned full batch cost for **zero recorded verdicts** for roughly a day. Verdict-starved offices stayed candidates and cycled back for re-feeding, compounding the burn.

**Why it hid:** batch-level metrics all looked healthy — batches succeeded (96%), outputs were produced, sizes were small. The waste was at the **consumption** layer, which had no instrumentation. Verification rate dropping 96/hr → 4/hr was visible on the dashboard but not attributed. Fixed in `bcc5ba823`; prevention items are E1-01/E1-09 below.

**Lesson that shapes this whole program:** measure credits-per-recorded-outcome, not credits-per-batch. A batch that produces a discarded output is pure waste no matter how efficient the prompt is.

---

## WS-E1 — Credit efficiency (burn less, retain quality)

### Done this campaign (deployed, verified — kept for the record)

- [x] Judge instruction hoisting — rulebook sent once per batch instead of per office; **5.3× smaller judge batches**, byte-exact prompt preservation proven by golden test (`scripts/test-batch-hoist.mjs`)
- [x] Adjudication instruction + schema hoisting — **2.1× smaller adjudication batches** on the highest-volume lane
- [x] Meta stripped from batch prompt transport — **8.8× smaller extraction batches** (meta rides the unit file, never the prompt)
- [x] Rate-limit backoff — batch failure rate **77% → 4%**; the hot-loop death spiral broken (`92a6769a1`)
- [x] Hopelessness cap — repeat-adjudication tail capped; evidence-based tightening 5 → 3 after measuring that 96% of resolutions land on attempt one and attempts 4-5 produced two resolutions ever (`491b30533`)
- [x] Schema dedup in legacy batch mode (~2%, zero-risk)
- [x] Lane-specific batch sizes — judge 20, adjudicate 16, extraction stays 10 (output-truncation risk); amortizes hoisted instructions further (`fea250a5f`)
- [x] **Judge meta restored** — the incident fix (`bcc5ba823`)
- [x] Debunked: session-history accumulation (batch durations flat by ordinal: 32s/14s/28s/20s — no growth, no fix needed)
- [x] Debunked: output-side rejection waste (100% valid outputs at measurement time)
- [x] Model runs `swe-2-1-low` per Brett's config — confirmed live in session events (`thought_level low`, zero mismatches)

### Open items

- [x] `E1-01` **[DONE]** Regression test for the unit-meta contract: `scripts/test-unit-meta-contract.mjs` pins every consumer-read field for judge + adjudication lanes including the file-queue round trip
- [x] `E1-02` **[DONE]** Post-fix verdict recovery confirmed in production: verification passes pacing **428/hr** in the drain window (4.5× the pre-incident 96/hr baseline as the backed-up judge queue clears), judge verdicts consumed 228/hr, stale discards zero. Steady state will settle lower than the drain burst — watch the new consumption tiles.
- [x] `E1-03` **[DONE ? live in production]** **[HIGH — observability]** Consumption-side instrumentation: first-class events + dashboard tiles for verdicts written/hr, extraction accepts/hr, stale discards/hr, credits-per-verified-office. The incident proved batch health is not outcome health. Effort: small-medium. This is the highest-value observability gap in the system.
- [x] `E1-04` **[DONE 2026-12-03 — commit f515afd95: feedExtractUnit restructured into instructions+data form; checkbox lagged the commit]** Extraction instruction hoisting: measured fixed framing is only ~4% prefix/suffix of extraction prompts, but the middle hunt guidance is also fixed text interleaved with variable content. Requires restructuring `feedExtractUnit` into instructions+data form. Estimated 4-8% of extraction-lane input. Risk: medium — prompt shape changes; the answer validator is the safety net (rejection spikes would be visible). Do after E1-03 lands so the effect is measurable.
- [x] `E1-05` **[DONE ? measured: full batches confirmed, no tuning needed]** **[MED]** Batch fill measurement: batch-start events now carry input sizes. Measure actual fill per lane (are judge batches reaching 20?) and tune sizes with data. Shallow queues mean partial batches; if fill is low the amortization win is smaller than designed.
- [x] `E1-06` **[DONE — noise half]** Adjudication context trimming: `contact` + `verified_at` removed from slimOffice — each appeared exactly once in the entire module, nothing read them. Hash is computed from raw inputs so nothing re-opens. Deploys on next controller restart. The role-overlap sibling filtering idea remains unevaluated — real quality risk, needs careful analysis, not a blind cut.
- [x] `E1-07` **[DONE - measured-closed: 36 boots/hr post-backoff vs 155/hr during chaos]** Session churn: ~155 boots/hr were observed pre-backoff against a 15-min design rotation. Each boot pays harness init. Measure post-backoff churn and per-boot cost; if sessions still die early, find what kills them.
- [ ] `E1-08 **[RESOLVED 2026-12-04 — no degradation] 24h low-thought readout: 595 verdicts, mix no 45%/yes 20%/unclear 35% vs all-time 43/25/32 — the yes-rate dip is hard-tail composition, not reasoning failure. YES verdicts cite correct evidence chains; NO verdicts correctly refuse wrong-scope evidence; ZERO inconsistent re-judgments across all 595. Low thought verdict quality: CONFIRMED SAFE.**` **[MED]** Low-thought quality monitoring: fleet runs `swe-2-1-low` (Brett's choice, confirmed live). Watch invalid-output rates, verdict-mix shifts, and extraction null-rates versus the medium era. If quality degrades measurably, report to Brett with data — the revert is one config key (`ai_model` in server-control.json).
- [x] `E1-09` **[DONE ? judge exonerated]** Unclear-rate analysis: sampled live unclear verdicts; the reasoning is sound strict-evidence judgment ("contact us to find out" language genuinely does not prove authority). One borderline class exists (form-submission directives, where deeper reasoning might infer administration) ? small share, and it is the thought-level sensitivity test case for E1-08. Root cause of the unclear share is weak upstream evidence, which elevates E1-10 to the highest-leverage remaining credit item.
- [x] `E1-10` **[MEASURED + FIRST TIGHTENING 2026-12-04]** Measurement over 44,405 quoted role entries: 25,212 pass the current validator; of those 827 (3.3%) are name+title fragments — split 691 person+title attestations ("Scott Burkey Zoning Inspector" — terse but truthful existence evidence, a verification-standards question for Brett, NOT tightened unilaterally), 45 wrong-entity-adjacent, **91 nav-chrome junk** ("Visit Website Building Department" — chrome verbs capitalized like person names slip the title-only strip). Tightening shipped: nav-chrome vocabulary added to TITLE_WORDS + extraction-side score penalty for chrome-led quotes. Impact exactly surgical: 68/25,212 entries flip to rejected, every one a "Visit/View/Resources X" fragment, zero real-prose collateral. test-evidence-extraction 10/10, test-strict-evidence 42/42. Brett resolved (2026-12-04): person+title stays valid evidence — it must never fail offices — AND the person named is contact data the product wants. Mined into office `contact_person` (greenfield: 0/14,216 offices had it) by scripts/permitting-contact-person-mine.mjs — first-name-anchored extraction, fill-only-empty, live re-read before write, idempotent/re-runnable after fleet sessions.
- [x] `E1-11` **[DONE 2026-12-03 — commit 75e77a5e9: credit burn-rate derivation shipped]** Credit burn-rate estimate: derive approximate credits/hour from batch input sizes × thought-level output multipliers; surface as a dashboard tile (E4-05) so Brett sees the meter without leaving the app.

## SESSION HANDOFF 2026-12-05 — extraction-quality session STARTED, fleet PAUSED by Brett

**Fleet state: PAUSED (Brett's decision after zero-yield overnight). Credits stopped.** Restart only after extraction-quality fixes ship.

### Overnight post-fix readout (the honest picture)
The three pipeline fixes (seed-template rename path, write-boundary role sanitation, judge-lane resurrection) are live and verified working — but fixing the pipeline exposed the true constraint: after the small promotable-with-existing-evidence class drained, verify passes gap ~100% of scans (no_quote dominates) because the research corpus lacks quotable responsibility evidence. Research completions yield 0.06 new evidence items each; 43% find nothing (E2-03). 2,177 offices hopeless-capped. **The binding constraint is extraction content quality — exactly as E2-03/E2-04 predicted.**

### Extraction-quality entry points (mapped this session, work NOT started)
- `quoteShapeScore` exists in scripts/lib/evidence-shape.mjs but **the extraction paths never use it for selection** — selection is score-blind, confirming E2-04's hypothesis.
- TWO extraction paths: `scripts/permitting-ai-extractor.mjs` (LLM lane, loc-* units) and `scripts/permitting-local-researcher.mjs` (crawler). `permitting-office-researcher.mjs` is only a 280-line orchestration shell — no quote logic there.
- Measured failure modes to fix (E2-04): quote_off_topic 3,190 (nav titles/fee clauses/meeting times captured instead of responsibility prose) · quote_empty 2,357 · 32% of entries have NO provider name (20,489/64,491) — entries can't supply rename targets.
- Fix directions: (1) use quoteShapeScore for best-pick selection among candidate blocks, not first-hit; (2) extraction prompt/schema must require institutional provider names; (3) re-research quote_empty entries with better windowing.

### Reliability gaps found today (unfixed)
- **No staleness watchdog**: the auditor hung 'busy' 151 minutes and nothing noticed — heartbeats monitor liveness of writes, not progress. Highest-value reliability item: auto-restart or dashboard alert for workers stuck busy beyond threshold.
- Judge duplicate-burn: parallel sessions process the same office, loser output discarded ("no verdicts" events) — wasted devin credits.
- Cass Township OH has TWO live locality rows, neither tombstoned — dedupe survivor or post-guard re-creation; investigate which create path allowed it.
- Troy-Geauga wrong-jurisdiction exposure still open — electrical_permit evidence passes gates with wrong-city data; needs targeted cleanup (Brett approval) or systemic adoption-time identity binding.
- devin-llm-archive directory is EMPTY since Nov 7 despite archiveUnit() calls — archive writes silently failing; session archaeology impossible. Debug when convenient.

### Validation state
- Cass Township Building Department staff_verified end-to-end (junk roles healed on write).
- Judge lane proven sound via live probe — well-formed verdicts, real reasoning.
- Strict-passable ceiling measured: 2,568/8,429 unverified OH offices have gate-passing evidence in the CURRENT corpus — these will promote when the fleet runs, no new research needed. Consider: a verify-only fleet run (research lanes off) could drain this cheaply before pausing again.

### Extraction follow-up 2026-12-06 — local code only, fleet still paused
- The crawler already called `quoteShapeScore`, but keyword/provider hits outranked shape except for a small penalty. It now ranks named responsibility passages ahead of weak matches, keeps supported directory attestations, and does not write filename-derived quotes or synthetic `X offices` providers. PDF text remains eligible. The model receives ranked page windows and must name an office/body/title in the verbatim passage. The consumer validates these requirements and selects the strongest valid quote per role/provider. Existing evidence is retained; already queued units retain their old prompt but go through the new guard when consumed.
- Offline replay: `node scripts/replay-extraction-quality.mjs 413982978`. Same 125 pending locality units / 829 saved pages / 712 requested roles, joined to current mirrors. Of the historical off-topic snippets in the diagnosis, 3/4 yielded a crawler pick before, 0/4 after. On full pages, 374/712 crawler picks classified off-topic before vs. 0 after; 15 roles yield named responsibility after, and 9 pass the existing strict gate against at least one requested office. The old picks passed that gate for 24 roles, including meeting notices and navigation text; this is a precision/coverage tradeoff, not a demonstrated yield increase. The replay recovered no strict picks on the 172 off-topic-only or two empty-only mirror roles. The newer profile snapshot had 21,069/67,602 unnamed entries (31.2%); no historical rows were changed.
- The revised AI windows expose 16/22 sampled named, strict-gate-passing passages vs. 12/22 at the same 12k unit cap. That is passage availability, not a paid model test. Actual supplied text increased from 762,861 to 930,663 characters across the replay because the old window merger underfilled budgets. Measure credits per usable evidence and actual verification yield in a bounded pilot before broad resumption.
- Watchdog: controller status and the browser dashboard flag workers that have reported `busy` without a fresh work heartbeat for 30 minutes. Alerts identify the worker and item, ignore obsolete worker PIDs, and do not kill or restart anything.
- Follow-ups: the current locality mirror shows one Cass Township in Muskingum County and one in Richland County, both created Nov 3; these are distinct identities, not a safe merge. The Troy village profile with Geauga parentage still lists `troyohio.gov`; adoption-time identity binding remains open. No records were edited.

### Judge follow-up — local code only, fleet still paused
- Startup recovery ran on transport import, so a producer or diagnostic process could rename a live claim back to the queue while an ACP session still owned it. Now only the fleet consumers recover their respective queues on startup. The existing judge feeder already checks queued, claimed, and answered files. The two-process mock proves a producer import no longer requeues a live unit and the consumer still recovers a genuinely orphaned claim.
- Historical ledgers had 32 office/role pairs where multiple evidence versions were pending at once. A reply identifies a role but not the evidence hash: putting both versions in one prompt made the second verdict unrecordable. The feeder now sends one version per role per unit and leaves unused versions eligible for later; the consumer rejects ambiguous and unknown roles, deduplicates repeated replies, and retains the output on a verdict write failure.
- `ai_judge_answered` now requires a recorded verdict. Duplicate, invalid, and empty replies appear under `ai_judge_result_skipped` instead. The 10-second feeder also honors global and guard pauses. Archive appends previously failed silently because `appendFileSync` was not imported; the mock now verifies each output and the batch summary reach the archive.
- Saved ledgers showed no pending judge candidates or queued judge files at inspection time. No live ACP calls were made; duplicate-credit savings and archive write-through on the running fleet still need verification after approval.

### Source identity follow-up — local code only, fleet still paused
- The OH mirror listed the same `troyohio.gov` site for Troy (city, Miami County) and Troy (village, Geauga County). The old identity check only distinguished city branding from townships and could return `confirmed` on an incidental mention of the expected county before checking the entity type. Neither a `.gov` domain nor a verbatim quote proves the page belongs to the intended locality.
- Local discovery and crawler adoption now reject contradictory same-name city/village/township branding; identity-bound crawls also drop off-site redirects from their internal HTML frontier. Manual URLs still bypass the broader county heuristic, but not contradictory page branding. County and regional referrals remain separate from local identity checks. The verifier uses its existing HTML re-fetch to reject contradictory page branding before submitting a judge candidate or promoting a role.
- Offline replay using mirror identities and a `City of Troy` fixture blocks the Geauga village and does not block the Miami city. A public read of the live `.gov` page returned HTTP 403 from this environment, so the guard was not tested on live page content. Missing/ambiguous HTML branding and unbound PDFs are not resolved by this check, and existing approved records and URLs were not changed.

### Extraction pilot readiness — local code only
- All 125 queued locality units still used the legacy prompt. New units and legacy units now share the same prompt builder; the transport refreshes legacy units in memory after claiming them, without rewriting their queue files. Proof expectations and outcome IDs survive, and full source text stays local for validation.
- Offline replay refreshed all 125 units (829 pages, 118 proof-targeted). Actual queued page text grows from 578,748 to 930,663 characters; the largest refreshed unit contains 11,980 characters of page text, under the 12,000 cap. This is an input-size comparison, not a measured credit or yield result. No paid calls or fleet restart were performed.

### Approved paired extraction pilot — 2026-12-06
- Ran exactly two isolated `swe-2-1-low` batches on the same five saved units (Rumley Township, Mendon, Lewis Township, Fox Chase, Mortons Gap). No operational queue, record, or fleet-state changes. Reproduce cohort selection without paid calls via `node scripts/pilot-extraction-quality.mjs`.
- Legacy prompt: 24 answers, none accepted (22 missing quote, 2 provider absent from quote), 26,236 tokens. Current prompt: one answer, none accepted (Mendon quote over the 400-character limit), 28,277 tokens. The current prompt suppressed weak replies but used 7.8% more total tokens; no credit charges were reported and neither arm yielded usable evidence. This sample does not support resuming extraction broadly.
- The live wrapper failed to parse the current reply even though the saved ACP session contained well-formed JSON. Re-scored that saved reply offline. The wrapper now accepts only final-answer chunks, not thought or tool updates; the extraction prompt version now states the existing 400-character cap. Neither change was re-tested with paid calls.

### Compact prompt follow-up — offline only
- Mendon's reply was verbatim but combined a duty assigned to the Zoning Inspector with a nearby roster entry for the Zoning Compliance Officer. The short inspection sentence passed the extraction guard and strict evidence check for one requested Mendon office when paired with its actual named title. The roster excerpt did not. The prompt now explicitly distinguishes these cases; no validator was relaxed and no contacts or evidence were written.
- `node scripts/replay-extraction-quality.mjs 413982978 8000`: on 125 saved units and 829 pages, ranked page text fell from 930,663 to 703,848 characters (-24.4%). The same 16 of 22 sampled strict-pass passages stayed visible and no unit went empty. A 6,000 cap lost two of those passages; the 9,000 cap retained them but used more text. Adopted 8,000. Passage retention is a proxy on this cohort, not measured model yield or billed credits.

## WS-E2 — Throughput (more verified offices per hour)

- [ ] `E2-01` **[HIGH]** Verification-rate recovery check post meta-fix (paired with E1-02 — same measurement, throughput lens). Baseline before incident: ~96/hr. During incident: 4/hr.
- [~] `E2-02` **[MEASURED-HEALTHY ? parked unless symptoms appear]** **[HIGH]** Lane starvation analysis: judge verdicts are latency-critical but share ACP sessions with multi-minute adjudication prompts. `adjudicationReservedSessions` exists — measure whether judge units wait behind adjudication batches in practice. If starved, consider a dedicated judge session or stricter lane prioritization at claim time.
- [x] `E2-03` **[MEASURED 2026-12-04]** (scripts/permitting-funnel-analysis.mjs, report .audit-work/e2-03-funnel.json, ~30h window): targets 790/hr → completions 780/hr (98.7%) — but **42.9% of completions find NO evidence and only 0.06 NEW evidence items per completion**: the research lane mostly re-treads exhausted ground. Pages crawled 12,969/hr incl. 6,581 permit PDFs/hr for roles-covered of just 28.6%. Extraction yield 46.6% of expected batch outputs (devin rate-limited 40.5/hr). Judge mix: 1.3 yes/hr vs 79.8 no/hr. Verify scans 185k offices/hr to produce **8 promotions/hr (0.004% of scans)** — scan volume was never the bottleneck. **The throughput bottleneck is evidence yield per research attempt, compounding E2-04's diagnosis: extraction selection/provider-naming quality is the multiplier for the entire pipeline.**
- [x] `E2-04` **[DIAGNOSED 2026-12-04]** `no_quote` evidence diagnosis (scripts/permitting-noquote-diagnosis.mjs + -deepdive.mjs; reports in .audit-work/e2-04-noquote-*.json). 7,103 offices / 8,484 role-examinations decompose: quote_off_topic 3,190 (nav titles, fee clauses, meeting times captured instead of responsibility prose) · quote_empty 2,357 · shape-passes-but-strict-blocked 1,781 · title-only 717 · inert 439. **Answer: NOT primarily thin/js pages** — most offices carry quote text; extraction captures the WRONG text (windows/selection, not absence). Strict-gate breakdown of shape-passing quotes: office_name_absent_from_evidence 1,777, role_keyword_missing 1,306, strict official-source 1,028. Structural root cause: 61% of no_quote offices carry generic/stub names; the rename path exists by design but 32% of all research entries have NO provider name at all (20,489/64,491) and only 48% name institutions — entries can't supply a provider to rename to. **Fix directions in priority order: (1) extraction must capture institutional provider names + select responsibility prose over boilerplate (quoteShapeScore exists — verify it's used for best-pick, not first-hit); (2) extend isGenericOfficeName to role-title-only names so more offices take the rename path; (3) re-research the 2,357 quote_empty entries with better windowing.** **FIX DIRECTION (2) SHIPPED 2026-12-04 — commit "verification: seed-template office names take the rename path":** measured over offices blocked solely by `office_name_absent_from_evidence` — 65% were false blocks from seeded template guesses ("Ross Township Zoning Commission") trapped in token-binding. `isSeedTemplateOfficeName()` in office-name-clean classifies office RECORDS widely (commission/department/board/officer/committee suffixes, pure role-token names like "Planning & Zoning") while providerSolid stays narrow — asymmetric by design so the rename path doesn't eat itself (template-shaped providers like "Christian County Planning Commission" remain solid rename targets). Live-mirror impact: 385/400 previously blocked offices pass all strict gates; residue mostly correct rejections (wrong-county providers, concatenated composites). All 5 verifier shards restarted same-day — fix is live in production.
- [x] `E2-05` **[DONE 2026-12-04]** Orchestrator demand-driven scaling: no hard caps, fills bottleneck lanes, respects the memory budget. The strip on Overview now shows live-vs-target per lane — close the loop so targets respond to backlog depth automatically.
- [ ] `E2-07` **[NEW - feasibility assessed]** Multi-machine federation: shard by hash(office) across machines feeding the same Base44 cloud. Injection point is clean (queueCandidate chokepoint). Real ceiling is the shared Devin account rate limit, not machines - validate headroom before building or two fleets pay double credits for the same throughput. (per Brett 2026-12-03)
- [x] `E2-06` **[DONE 2026-12-04]** ETA honesty: the 609h rough ETA assumes current rates hold. Make ETA reflect backlog composition (judge-ready vs research-blocked vs hopeless-capped) so it means something.

## WS-E3 — Stability (never crash the host)

- [x] `E3-01` **[DONE - measured-healthy: fleet 12/24 GB, sessions ~125 MB each under new batch sizes]** Memory-guard validation under the new batch sizes: bigger batches mean bigger prompt buffers per session. Confirm fleet RSS per session hasn't grown meaningfully and the guard's cull math still tracks reality. Fleet is at 9.7/24 GB as of the incident window — healthy, but the batch-size change postdates that reading.
- [ ] `E3-02` **[MED — carried]** PDF pipeline memory deep-dive: measure, find leaks/cleanup misses, fix.
- [ ] `E3-03` **[MED — carried]** Memory-reserve Apply silent-failure UX: ownerless dialog, input reset — the apply path must confirm or error visibly.
- [x] `E3-04` **[DONE - measured: ~125 MB/session, 20-cap = 2.5 GB worst case]** Per-session RSS measurement: each ACP session carries node/electron overhead. Measure real per-session cost and right-size `AI_SESSION_MAX` against the 24 GB budget with data rather than estimates.
- [x] `E3-05` **[DONE 2026-12-04]** Events-path confusion cleanup: `.live-events.jsonl` lives at repo root but a same-named file exists in `.audit-work` (empty) — cost diagnostic time during the incident. Either consolidate or document; also confirm the 20 MB rotation engages.

## WS-E4 — App & dashboard

- [x] `E4-01` **[DONE ? throughput line carries verdicts/adjudicated/stale]** **[HIGH]** Consumption metrics tiles (E1-03's UI half): verdicts written, extraction accepts, stale discards, credits-per-verified estimate on Overview. If this had existed, the incident would have been a same-hour catch.
- [ ] `E4-02` **[MED — carried]** Failed-review pipeline + app page: reason statements + user feedback field routing back to the researcher.
- [ ] `E4-03` **[MED — carried]** Activity section cleanup: plain-language explanations (what promotions are), last-hour rollup.
- [x] `E4-04` **[VERIFIED+FIXED 2026-12-04]** Plumbing was wired end-to-end: metrics worker snapshots `all_verified` count minutely into `.audit-work/jurisdiction-verified-history.json` (positive-steps-only, rolling 1h window, >5min span guard), `/status` forwards `jurisdiction_completions` — but the dashboard never consumed the field. The 0-rate was also genuinely correct in the stopped-fleet window (count static at 8). Dashboard now shows the measured completion pace under the jurisdictions bar with an explanation when the rate is zero.
- [x] `E4-05` **[DONE 2026-12-03 — shipped with E1-11 in 75e77a5e9]** Credit-burn estimate tile (E1-11's UI half).

## WS-E5 — Quality retention guardrails

- [x] `E5-01` **[FIRST PASS 2026-12-04]** (scripts/permitting-verdict-digest.mjs → .audit-work/verdict-digest.md): renders the last N promotions with exact evidence (office, role, quote, source URL) for spot-check. First-pass quality screen over 300 recent promotions / 320 role-verdicts: **294 strong (91.9%), 20 weak (6.3%), 6 no-evidence**. Weak class = title/nav fragments passing as quotes ("Dominic Fritz Zoning Inspector", "Zoning Commission Zoning Administrator", "Fire Departments Roads Department") — name-mentions that pass ROLE_FUNC fallback without stating responsibility. Feeds the E2-04 evidence-quality thread: the shape validator needs a title-only-fragment rejection. Follow-up: wire digest generation into the verifier pass cadence so it refreshes while the fleet runs.
- [ ] `E5-02` **[MED]** Byte-exactness harness extension: the golden-test approach that protected the prompt restructure extended to cover meta contract (companion to E1-01).
- [x] `E5-03` **[FIRST PASS 2026-12-04]** (scripts/permitting-adjudication-audit.mjs → .audit-work/e5-03-adjudication-audit.json): 60-verdict sample of covered_elsewhere, citations re-checked against the 44,405-quote research corpus. **44 verbatim-grounded, zero hallucinated quotes found.** The non-verbatim residue decomposes into: ~30 template-generated structural facts ("X County has a county jurisdiction profile at url" — real, but verifiable against profile existence, not the quote corpus), 5 structural narrations (regional-provider coverage facts — KIPDA/OKI/Barren River ADD genuinely serve those counties), malformed-JSON citations 39/10,881 corpus-wide (0.4%). Verdict quality itself looks sound; the audit-trail gap is that the citation format mixes verbatim quotes with structural facts in one field, so machine-verification must classify first. Follow-up if wanted: split the adjudicator's citation format into verbatim_quotes vs structural_facts.

---

## Execution ordering (ROI-first)

1. **E1-01 + E5-02** — regression prevention for the bug class that cost a day of judge-lane burn. Small effort, huge insurance.
2. **E1-02/E2-01** — free measurement; confirms the fleet is actually healthy again before building on it.
3. **E1-03 + E4-01** — consumption observability; the gap that let the incident hide.
4. **E2-02** — lane starvation; throughput ceiling if real.
5. **E1-04** — extraction hoisting; largest surviving concrete credit item, done after observability so its effect is measurable.
6. Everything else by size and risk as capacity allows.

## Rules of engagement

- **Quality is not negotiable.** No change that degrades verdict quality for savings. The verification pipeline's entire value is that it never says yes without proof.
- **Measure before and after** every change; the events stream + consumption metrics are the scoreboard.
- **Zero-risk noise removal** (dead fields, duplicated text) needs no quality review. **Judgment-input changes** (evidence trimming, context filtering) need explicit quality-risk evaluation documented in the commit.
- Fleet restarts deploy backend changes via the Host `--restart`; verify `state=running` after every deploy.
- All commits local unless Brett says push.
