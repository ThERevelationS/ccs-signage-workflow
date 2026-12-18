# Post-quota verification batch

Consolidated live-verification harness for everything that shipped while the
Base44 monthly AI integration quota was exhausted (hit ~2026-12-15T10:55Z).
**Credits renew on the 23rd of each month (per Brett 2026-12-16) — do not run
before 2026-12-23.** The precheck fails fast after 1 cheap probe regardless,
so you never burn time on doomed browser runs.

Run everything:

```
node .audit-work/live-x5-full/post-quota/run-all.cjs
```

Prereqs: `.audit-work/session-token.txt` fresh (same as the other live
harnesses), playwright in `%APPDATA%/npm/node_modules`, ~2 GB free memory.
Expected total AI cost: roughly 11–13 `estimatorDesignAction` calls.

## What each step proves

| Step | Harness | AI calls | Proves |
|---|---|---|---|
| 0 | `precheck.mjs` | 1 | Quota is back. Aborts the batch otherwise. |
| 1 | `../chanprobe.mjs` | 2 | `mounting_substrate` + `installation_height_feet` + `raceway_length_feet` survive the server stripper in a real channel-letters `job_plan`. |
| 2 | `../x501mod.cjs chanpq ../desc-channel.txt` | 2 | Channel Letters end-to-end: approve → builder opens → apply banner → zero-write apply. |
| 3 | `../x501mod.cjs mntpq ../desc-maintenance.txt` | 2 | Maintenance end-to-end, same chain. |
| 4 | `v4-draft-recovery.cjs` | 2 | **intake_draft lifecycle** — deterministic interruption (writes aborted after the recovery marker lands), Resume Product Add completes, the apply banner IS present (the pre-fix failure), zero-write apply, and `intake_draft` consumed server-side after the first builder save. |
| 5 | `v5-answer-loop.cjs` | 2–4 | **adapter-question answer loop** — a description missing working height blocks the adapter; the blocking question renders as an answer input with the product-label prefix; answering + "Revise plan with answers" converges the draft to approvable. |
| 6 | `v6-x7-bagged.cjs` | 0 | **X7 bagged-concrete approval** — submit/review/preview round trip through the function API: preview catalog has `unit: "bag"`, `show_in_foundation: true`, no brick keys; negatives (brick without dims, unsupported rebar) still 400. Default mode is **zero catalog writes** — it withdraws its own request afterwards (the preview payload IS the create payload, and the write mechanics were already live-proven for hardware in X7-07). Pass `--approve-x7` to `run-all.cjs` (or `--approve` to v6 directly) to also complete the real approval and verify the created row server-side; that mode leaves the ZZ row for manual cleanup in Master Inventory. |

Steps 1–3 reuse the existing harnesses; their JSON lands next to them as
`x501-<tag>.json` / `chanprobe.json`. Steps 4–6 write `pq-v*.json` here.

## Reading the results

`run-all.cjs` prints one PASS/FAIL line per step plus a final count. Any FAIL
halts the batch (later steps are skipped) — fix forward, then re-run; the
harnesses are idempotent-tolerant; v6 uses a unique-per-run submission id and
withdraws its own request in default mode, so re-runs never collide.

## Offline pre-validation

`v6-dryrun.mjs` exercises v6's exact action sequence (submit, review, both preview
payloads, negatives, withdraw — part-linked AND standalone fallback) against the
real shared module with a fake entity store. It passes as of 2026-12-15, so any
live v6 failure points at deployment drift or envelope differences, not harness
logic. Re-run it after editing v6 or the shared module.

## If the quota is still out

`precheck.mjs` prints `NO-GO` and the batch stops. There is no partial credit
for re-running steps by hand — wait for the reset or the plan upgrade.

## Notes

- All ZZ synthetic data targets draft estimate EST-00017 (`6b1915b53b1155b450cda9d0`).
- v4's interruption is deterministic: the harness lets the
  `builder_blank_product_insert` marker write land, then aborts every
  subsequent write of that mutation — exactly the browser-dies-mid-write
  scenario, without racing browser close.
- v6 default mode never writes the catalog: verification is entirely through the
  read-only preview path plus its own withdrawn request. `--approve` mode creates
  exactly one ZZ FoundationInventory row and prints its id for manual deletion.
- x501mod polls for the apply banner with early-exit (2s ticks, 90s cap) instead of
  the fixed 30s wait — `bannerWaitSeconds` in the JSON records the actual time.
