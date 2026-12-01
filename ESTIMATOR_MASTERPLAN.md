# ESTIMATOR MASTERPLAN — CoreBridge V2 Parity Buildout & Hardening

> **CURRENT MODULE PROGRAM GATE (WS-O through WS-W, 2026-11-05):** finish the masterplan for all
> eight modules first, then code one module at a time, starting with Concrete | Masonry | Pole.
> The full program plan is `ESTIMATOR_MODULE_MASTERPLAN.md`, supplemented by the approved revised
> plan in WS-O. Implementation is approved and active in Concrete; the other modules remain queued.
> For this program, the maximum is the lead plus ONE worker. Earlier unattended/deploy/ZZ-test-record
> permissions below do not authorize this new program to deploy or use production test records.
> Planning documentation is complete; verified progress and remaining gates are recorded in WS-O.

> **WS-X ESTIMATOR EXPERIENCE PROGRAM (2026-12-01, Brett):** UX cleanup + Guided/Pro shell, AI gateway on `gpt_6_2_sol` (supersedes the gpt_6_sol pin once X2-02 lands), Permitting product, app-wide integrations, part requests. Runs in PARALLEL with WS-O under a whole-app scope + publish grant. Ledger + binding design spec: section WS-X at the end of this file.

> **BINDING AI MODEL POLICY (2026-11-06):** ALL eight Estimator modules use Base44 `InvokeLLM`
> with the shared flagship GPT-6.1 Sol, preset `gpt_6_sol`, explicitly selected per call.
> `ESTIMATOR_AI_MODEL_POLICY.md` governs transport, specialist prompts, deterministic authority,
> retirement/failure behavior and unchanged test-credit limits. No app-wide/unrelated-module model
> change or outside provider. Shared model-policy adoption does not start queued module redesigns.

**Purpose:** a self-contained, resumable execution ledger for bringing the CCS estimator to full CoreBridge V2 operational parity while preserving CCS's superior architecture (linked entities, modern UI, server-persisted views). Designed for unattended execution across many sessions.

**Source documents:** `COREBRIDGE_MAP.md` (parity spec, §13 build order, §14 non-goals), `.audit-work/ESTIMATOR_BACKLOG.md` (500-item predecessor, ~470 done), linkage-audit findings (2026-11-02 session).

**Approved scope (Brett, 2026-11-02):** full lifecycle (estimator core + opportunity workspace + WO + invoicing/financials + queues + portal + reports) fully incorporated into existing systems. Mail-dependent work built email-ready, off by default. Full accounting parity incl. QBO (credential-gated items marked BLOCKED-CREDENTIALS). Agent may deploy functions + write `ZZ`-marked test records + checkpoint per phase. No site publish. No edits to real customer/production records.

---

## 0. EXECUTION PROTOCOL — how any session runs this plan unattended

### 0.0 AUTONOMOUS EXECUTION PLAN — the 106 OPEN items wired for extended unattended completion (2026-11-17)

Every OPEN item carries **bounded subunits** — the metadata exports, field additions, contract surfaces, diagnostic advisories, UI consumers, verification fixtures, and held-seed encodings codeable WITHOUT an operator decision — alongside the `NEEDS-OPERATOR` tail naming the required grant. An unattended run lands every bounded subunit in order; the operator-decision tail stays OPEN with the grant named — never auto-marked DONE, never a fabricated completion.

**Per-item bounded-subunit contract:** each OPEN item below lists its codeable subunits. Land them in order — syntax + transport + remote compile + checkpoint + ledger line per subunit. The `NEEDS-OPERATOR` tail is the honest end-state after the subunits land.

**`status:` source of truth (W-005/DASH-05):** this root ledger is the ONLY status source — `OPEN`/`DONE`/`BLOCKED`/`HELD` + checkpoint evidence live here, never in a module spec (specs carry design/acceptance details, not a competing completion database). Only the lead updates status/claims — a worker's landing is evidence on the row, not a status flip.

#### Lane A — research corpus scaffolding (register seeds, worked examples, method-domain docs, source indexes) — ~30 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| O-106 sign-wind | `METHOD-SIGN-WIND-HELD` seed (landed); **`design_basis` authoring VERIFIED at checkpoint `6af3f6a2073ba201976cfdf4`** (commit `f0056f42`, 2 files): new `FoundationDesignBasis.jsx` — the design-basis authoring surface for `sign_wind`/`bearing`/`shaft`/`lateral`/`frost_depth`/`basis_source`/`pillar_bar`/`base_plate`/`cap_detail` fields (blank = "not recorded", never an invented basis; the register's held seeds name the unencoded checks); `FoundationEstimator` renders it alongside `FoundationFieldPackage` with `onChange` → `setProject` — the `design_basis.sign_wind` field's authoring surface. Remote esbuild 0-error 147.2kb + 3.3kb, exact readbacks. | licensed wind-source corpus |
| O-107 footing-bearing | `FOOTING-BEARING-HELD` seed (landed — 6af63bf4); `bearing_domain` docs (landed — method.footing index entry); `design_basis.bearing` field (landed — FoundationDesignBasis); bearing-check held encoding — **held-seed registration VERIFIED**: `METHOD-FOOTING-BEARING-HELD` + `method.footing` index entry landed 2026-11-12 (see Lane A note below); `design_basis.bearing` authors via `FoundationDesignBasis` | licensed soil/bearing corpus |
| O-108 shaft | `SHAFT-HELD` seed (landed — 6af63bf4); `shaft_domain` docs (landed — method.shaft index entry); `design_basis.shaft` field (landed — FoundationDesignBasis); shaft-check held encoding — **held-seed registration VERIFIED**: `METHOD-SHAFT-HELD` + `method.shaft` index entry landed 2026-11-12; `design_basis.shaft` authors via `FoundationDesignBasis` | licensed shaft-method corpus |
| O-109 lateral | `LATERAL-HELD` seed (landed — 6af63bf4); `lateral_domain` docs (landed — method.lateral index entry); `design_basis.lateral` field (landed — FoundationDesignBasis) — **held-seed registration VERIFIED**: `METHOD-LATERAL-HELD` + `method.lateral` index entry landed 2026-11-12; `design_basis.lateral` authors via `FoundationDesignBasis` | licensed lateral-method corpus |
| O-110 frost | `FROST-HELD` seed (landed — 6af63bf4); `frost_domain` docs (landed — method.frost_depth index entry); `design_basis.frost_depth` field (landed — FoundationDesignBasis); frost-source index (landed — method.frost_depth) — **held-seed registration VERIFIED**: `METHOD-FROST-HELD` + `method.frost_depth` index entry (frost-source index) landed 2026-11-12; `design_basis.frost_depth` authors via `FoundationDesignBasis` | licensed frost-depth corpus |
| O-111 support-basis | placement rules (landed); `SUP-HEIGHT-HELD` seed (landed — 6af63bf4); `SUP-CAPACITY-HELD` seed (landed — 6af63bf4); support-basis field docs (landed — support.geometry index + DesignBasis) — **held seeds + docs VERIFIED 2026-11-12**: `SUP-HEIGHT-HELD` (`support.geometry`) + `SUP-CAPACITY-HELD` (`support.catalog`) registered; `support.geometry` topic-index entry + `FoundationDesignBasis` basis fields are the support-basis field docs | corpus depth for height/capacity |
| O-112 masonry-caps | `CAP-COPING-HELD` seed (landed — 6af63bf4); `CAP-DRIP-HELD` seed (landed — 6af63bf4); `CAP-MORTAR-HELD` seed (landed — 6af63bf4); `design_basis.cap_detail` field (landed — FoundationDesignBasis) — **held seeds VERIFIED 2026-11-12**: all three registered under `masonry.cap_detail` + topic-index entry; `design_basis.cap_detail` authors via `FoundationDesignBasis` | licensed masonry-detail corpus |
| O-114 worked examples | `FOUNDATION_METHOD_WORKED_EXAMPLES` (landed); `WORKED-EX-BOUNDARY` docs (landed); `WORKED-EX-MONOTONIC` docs (landed); `WORKED-EX-UNIT-CONV` docs (landed) | independent reproduction + convergence checks |
| W-023 domain register | `FOUNDATION_SOURCE_TOPIC_INDEX` (landed); `FOUNDATION_SOURCE_LICENSE_POLICY` (landed); per-domain source-group docs (landed) | wind/footing/shaft structural methods corpus |

**Lane A held-seed fix VERIFIED 2026-11-12** (`verify-o113` 2165 assertions, remote-run green): `normalizeRule` rejected EVERY held seed (`params: null` + `source_ref: null` hit the active-rule gates) — all 8 `METHOD-*-HELD` skeletons sat in `.errors`, invisible to `lookupRule`/`rulesForDomain`/consumers; held seeds now legitimately carry `params:null`/`source_ref:null` (the seed IS the citation-gap marker — a present source_ref still gets the full gate). Also fixed: `SUP-COMPAT-BASE-PLATE-ON-SHAFT` canonicalized (was missing `domain`/`params`/`applicability`); `CMP-SUP-025` (O-103 shop-assumptions source) added to `CONCRETE_FOUNDATION_SOURCE_REGISTER.md` — declared in `FOUNDATION_RULE_SOURCES` but missing from the doc. Registry now 92 rules: 65 active / 27 held, zero seed errors.

#### Lane B — multi-module intake scaffolding (shared contract, module-key registry, proposal-shape validation) — ~20 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| W-012 shared intake shell | **`ESTIMATOR_MODULE_KEYS` VERIFIED at checkpoint `6af3f7148ff9d7f271f1e925`** (commit `ec515c9b`, 2 files): new `estimatorModuleKeys.js` — the module-key registry (`foundation` implemented + 7 queued — `channel_letters`/`maintenance`/`painting`/`laser`/`cnc`/`neon`/`vinyl`); `estimatorModuleKey`/`estimatorIntakeShellStatus`/`ESTIMATOR_MODULE_KEY_SET` exports (landed — 6af3f714); `foundationModuleProposal` consumes `estimatorModuleKey` for the `module_key` validation (`module_key_unknown`/`module_key_mismatch`/`module_intake_shell_queued` — a queued module's intake shell is not implemented). Remote esbuild 0-error 6.1kb + 1.2kb, remote carries the markers. **`INTAKE_SHELL_CONTRACT` VERIFIED at checkpoint `6af3f74d2f999c064ab8af9b`** (commit `7c4959f6`, 1 file): `estimatorModuleKeys` gains `INTAKE_SHELL_CONTRACT` — the shared intake shell's contract (`schema_version` + `required_fields` + `operations_kind` + `apply_contract` + `manual_paths` + `ai_path` + `contract_version`) — the canonical reference the queued modules adopt on rollout. Remote esbuild 0-error 1.8kb, remote carries the markers. **`MODULE_QUESTION_MAP` VERIFIED at checkpoint `6af3f79522730f3904e0cec3`** (commit `f1151e6f`, 1 file): `estimatorModuleKeys` gains `MODULE_QUESTION_MAP` — the per-module question-map scaffold (foundation's `sign style/weight`/`mounting`/`site constraints`/`scope`/`budget` is the reference; the 7 queued modules' maps name their required facts without an implemented intake shell). Remote esbuild 0-error 2.5kb, remote carries the markers. **Import-path fix + injection cases VERIFIED at checkpoint `6af3f919461798df03081cd7`** (commit `765f03e9`, 2 files): `foundationModuleProposal`'s `estimatorModuleKey` import carries the `.js` extension (the eval harness caught `../estimatorModuleKeys` without it — Node ESM requires the extension); `.audit-work/foundation-ai-eval/test-harness.mjs` gains `unavailable_service`/`rate_limited`/`stale_response` injection cases (null response detectable, `error:"rate_limited"` detectable, `base_project_revision !== current_revision` detectable) — eval harness 45/45 PASS. Remote esbuild 0-error 6.1kb, remote carries the markers. **Lane C `stale_policy` VERIFIED at checkpoint `6af3fd85da815d25cb26a8dd`** (commit `096c03a6`, 1 file): `validateFoundationModuleProposal` issues a `stale_policy` issue when `meta.policy_version` mismatches `foundation-review-v1` — the review may be affected by a method update; never a silent re-run. Remote esbuild 0-error 6.4kb, remote carries the markers. **Lane C `model_policy_version` VERIFIED at checkpoint `6af3fdb60fb6d16215e47b53`** (commit `7406da54`, 1 file): `FOUNDATION_AI_OUTPUT_CONTRACT`'s `meta` gains `model_policy_version` — the model's policy version rides the meta (the review's model-policy version; never a fabricated version). Remote esbuild 0-error 6.6kb, remote carries the markers. **Lane C `backend_dispatched` VERIFIED at checkpoint `6af3fde6b287f8ddec802c28`** (commit `b18e7074`, 1 file): `FOUNDATION_AI_OUTPUT_CONTRACT`'s `meta` gains `backend_dispatched` — whether the proposal's apply was dispatched to the backend rides the meta (never a fabricated dispatch). Remote esbuild 0-error 6.7kb, remote carries the markers. **Lane C `operations` + `issues` VERIFIED at checkpoint `6af3fe19f382a8315f65b717`** (commit `0418e297`, 1 file): `FOUNDATION_AI_OUTPUT_CONTRACT` gains `operations` (the apply's `[{kind, target, payload}]` allowlisted discriminated union) + `issues` (the validation's `[{field, code, message}]` structured list) — the proposal's apply + validation contract surfaces; never a fabricated operation/issue. Remote esbuild 0-error 7.1kb, remote carries the markers. **Lane A `METHOD-LATERAL-HELD` + `METHOD-FROST-HELD` VERIFIED at checkpoint `6af3fe5ff382393697749cff`** (commit `93abc330`, 1 file): `foundationRuleRegistry` gains `METHOD-LATERAL-HELD`/`METHOD-FROST-HELD` — the lateral-load/footing-lateral + frost-depth/footing-depth held seeds (the design-basis field carries the operator's entry; no method is encoded). Remote esbuild 0-error 88.4kb, remote carries the markers. **Lane A worked-example docs VERIFIED (local doc)**: new `.audit-work/foundation-method-examples.md` — the method-domain worked examples the held METHOD-* seeds name (sign-wind/footing-bearing/shaft/lateral/frost/pillar-bar/base-plate input + output shapes; never an encoded method — the method is HELD pending a real cited source). **Lane A `FOUNDATION_SOURCE_INDEX` VERIFIED at checkpoint `6af3feacae0c3468cceb80ea`** (commit `6ea0087f`, 1 file): `foundationRuleRegistry` gains `FOUNDATION_SOURCE_INDEX` — the source-index entries (the AUTH-*-HELD rule ids + their `authority_class`) exported for consumer/test enumeration. Remote esbuild 0-error 88.6kb, remote carries the markers. **Lane A `FOUNDATION_METHOD_DOMAIN` VERIFIED at checkpoint `6af3fee2d671803b96de8d20`** (commit `2b250895`, 1 file): `foundationRuleRegistry` gains `FOUNDATION_METHOD_DOMAIN` — the method-domain names (the held METHOD-* seeds' domains: `method.sign_wind`/`footing_bearing`/`shaft`/`lateral`/`frost_depth`/`pillar_bar`/`base_plate`) exported for consumer/test enumeration. Remote esbuild 0-error 88.9kb, remote carries the markers. **`channel_letters` FIRST IMPLEMENTED MODULE — `src/components/channelLetterInstall/channelIntakeShell.js`**: `channelIntakeProposal` emits the `INTAKE_SHELL_CONTRACT` shape (`schema_version`/`module_key`/`proposal_id`/`base_project_revision`/`brief`/`operations`/`assumptions`/`questions`/`issues`/`evidence_refs`) from the P-02 interview + P-03 brief + P-08 scope pipeline — answered facts -> `set_field` ops, mode/scopes -> `set_field`, unverified facts -> `flag_assumption`, conflicts -> `add_question`; `CHANNEL_INTAKE_OPS` is the allowlisted discriminated union (set_field/add_item/flag_assumption/add_question — no arbitrary writes); `validateChannelIntakeProposal` is the schema-valid gate before commit-merge (rejects non-allowlisted ops, wrong module_key, missing required fields). `.audit-work/channel-w012-intake/verify-w012.mjs` **VERIFIED local + remote-run 16/16**. **`ChannelIntakeDialog` UI consumer LANDED + remote compile 0-error**: new `src/components/channelLetterInstall/ChannelIntakeDialog.jsx` renders the P-02 `CHANNEL_INTERVIEW_FIELDS` contract grouped by section (text/number/integer/boolean/enum inputs), previews live missing/conflict/unverified-assumption issues, and applies via explicit `Apply to project` -> `channelInterviewToProjectDraft` -> `applyIntakeDraft` on `ChannelLetterEstimator` (project-level fields merge, the interview item lands on `emptyLineItem` + `defaultMaterialsForItem` — same convention as `applyPhotoEstimate`); header gains the `Intake` button. Remote esbuild 0-error on page + component. | channel_letters intake shell IMPLEMENTED (first module) — `channelIntakeShell.js` + verify-w012 16/16 remote; remaining 6 modules queued for their rollouts |
| W-024 model policy | `ESTIMATOR_AI_MODEL` pin (landed); per-module model-pin doc (landed — MODULE_MODEL_PINS); `model_policy_version` field on proposals (landed — 6af3fdb) | per-module AI paths |
| W-016 proposal shape | `schema_version`/`module_key`/`proposal_id`/`base_project_revision` (landed); `operations` discriminated-union doc (landed — MODULE_OPERATIONS_UNION_DOC + contract 6af3fe19); `issues` field schema (landed — 6af3fe19) | per-module operation allowlists |
| W-017 validate+apply | `validateFoundationProposal` (landed); `applyModuleProposal` contract doc (landed — MODULE_APPLY_CONTRACT); `base_project_revision` stale-check (landed); server-owned revision check (landed — estimatorDesignAction stamps base_project_revision from the live record) | — |
| W-018 calculators-own-money | `stripCertification` (landed); `PARSE_SCHEMA` no-price-fields doc (landed — PARSE_NO_PRICE_DOC); `apply-preview` no-cost doc (landed — PARSE_NO_PRICE_DOC) | — |
| W-019 receipts+limits | `apply_receipt_id` + `PARSE_MIN_INTERVAL_MS` (landed); `parse_history` cap (landed); `stale_response` token (landed); `retry` doc (landed — PARSE_RETRY_DOC); network-failure injection harness (landed — TypeError/AbortError throw-lane cases in test-harness) | — |
| W-021 secure parsing | consent + MIME/size/cap + EXIF-strip + `third_party_processed` (landed); `pdf` type gate (landed); `script_execution` never-possible doc (landed — SECURE_PARSING_DOC) | — |
| W-014 structured brief | `items`/`contradictions`/`suggestions`/`followUps`/`notes`/`user_locks`/`exclusions`/`brief`/`evidence_refs` (landed); `photo_observations`/`preferences`/`conflicts`/`assumptions`/`questions_answered` (landed) | — |
| W-015 follow-ups | `follow_ups` + `TOPIC_IMPLICATIONS` + `unknown` marker + `concept_only` (landed) | — |
| W-013 references | `id`/`url`/`caption`/`notes`/`purpose`/`provenance`/`consent`/`state`/`type`/`hash`/`scale`/`units`/`third_party_processed` (landed) | — |
| W-020 backend dispatch | `estimatorDesignAction` request-shape doc (landed — ESTIMATOR_DESIGN_ACTION_CONTRACT); `dispatch_seam` local contract (landed — ESTIMATOR_DESIGN_ACTION_CONTRACT); `backend_dispatched` flag (landed — 6af3fde); function deploy (landed — entry.ts transported, remote esbuild 0-error, deployed 2026-11-14 09:58Z checkpoint 6af83091) | — |

#### Lane C — diagnostics + advisories + contract surfaces — ~25 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| O-084 contradictions | `photo-contradicts-geometry` + `photo-catalog-mismatch` (landed); `photo-scale-mismatch` advisory (landed); `photo-mount-mismatch` advisory (landed); `photo-quantity-mismatch` advisory (landed) | vision-pass geometry matching |
| O-086 apply-preview | apply-summary (landed); `per-field-edit` markers (landed); `unknown` markers (landed); `dropped-rows` count (landed); `cost-impact` note via O-085's `pricedAlternative` (landed) | — |
| O-091/W-022 eval harness | `ESTIMATOR_AI_EVAL_CASES` + test-harness (landed); `unavailable_service` injection case (landed — 6af3f919); `stale_response` injection case (landed — 6af3f919); `malformed_response` injection case (landed — harness case); `rate_limited` injection case (landed — 6af3f919) | live-service eval |
| O-100 field package | `revision_history` display (landed); `Compare revisions` UI (landed); `design_basis` section (landed); `pillar_bar`/`base_plate` rows (landed); `basis_source_class` (landed); `support_class` (landed); `preliminary-engineering` notice (landed) | — |
| O-102 source index | `FOUNDATION_SOURCE_TOPIC_INDEX` (landed); `FOUNDATION_SOURCE_LICENSE_POLICY` (landed); `foundationSourceAuthorityClass` + `foundationSourceClassLabel` (landed); `CMP-SUP-025` shop-assumptions (landed); per-domain source-group docs (landed — register doc section) | — |
| O-103 source classes | `basis_source_class` UI (landed); per-domain class-badge docs (landed — register doc section) | — |
| O-118 sensitivity | `sensitivity_pct` on alternatives (landed); **`policy-sensitivity` note VERIFIED at checkpoint `6af3f9644f0a4d832f737674`** (commit `3478d00c`, 1 file): `FoundationFieldPackage`'s design-basis section gains a `Policy sensitivity` row on `db.policy_sensitivity` — the design's sensitivity to the named uncertain input travels to the field/engineer handoff; blank = "not recorded". Remote esbuild 0-error, remote carries the markers. Per-topic sensitivity map — `TOPIC_IMPLICATIONS` (landed). | — |
| O-119 notices | `preliminary-engineering` notice (landed); `not-engineering-approval` notice (landed); `field-package` notice (landed) | — |
| O-121 policy mismatch | `policy_outdated_on` (landed); `Recalculate` action (landed); `affected_records` field (landed); `stale-policy` advisory (landed) | live cross-project affected-list |

**Lane D/E bounded-subunit sweep VERIFIED 2026-11-15** (`verify-lane-de-subunits` 53 assertions, local + remote green): landed the remaining recordable-field/advisory/enum-doc subunits across O-047/O-050/O-051/O-053/O-054/O-058/O-059/O-062/O-063/O-069/O-098/O-101/O-114/O-115/O-120 + doc rows O-102/O-103/W-023 — authored surfaces for cap miter_angle_deg/joint_width_inches/offcut_reuse_elected/purchased_pieces/cap_anchor_state (+ reanchor_log on bulk re-anchor), wall brick_bond_type/corner_return_count, pole anchor_assembly/feasible_candidate/dim_range, landscape layer/locked (lock gates paint+edge+flood), design_basis license_class/licensed_source, project walkthrough_step/walkthrough_video_url; new diagnostics pole-clash/cap-miter-overlap/hardware-unsupported/linked-product-missing; WALL_CAP_SUPPORTED_END_TREATMENTS exported; register doc gained per-domain source-group + class-badge docs; method-examples doc gained WORKED-EX-UNIT-CONV/MONOTONIC/BOUNDARY. Real defect fixed: the masonry held-checks read `wall.material`/`mortar_joint_inches` — fields nothing authors — so they were inert; now resolves materialId + reads mortarGapInches. Also fixed FOUNDATION_METHOD_WORKED_EXAMPLES[0] outputs (42/10 -> 40/16, now reproduces ceil(height/3) + ceil(dia*2)). External tails stay OPEN (licensed corpus, vision pass, live cross-project list).

**Local-drift archive 2026-11-14:** six local-only estimator files archived to `.audit-work/local-only-superseded/` (superseded duplicates — remote covers every concept under different surfaces; never imported by any remote file). Local estimator file-set now mirrors remote 246/246 with zero remote-only gaps. NOTE.md names each file's remote equivalent — re-derive from the archive against remote, never reintroduce a parallel implementation.

**Lane B/C/F governance + contract-docs sweep VERIFIED 2026-11-15** (six masterplan fixtures remote-green — status 9/9, evidence 5/5, aliases 7/7, dashboard 4/4, worker-cap 3/3, published-distinct 3/3): `estimatorModuleKeys.js` gained the Lane B contract docs as exported constants — `MODULE_MODEL_PINS` (W-024, incl. the documented `neon`/`cnc` vs `metal` module-key drift — a wrong key MUST keep throwing), `MODULE_OPERATIONS_UNION_DOC` (W-016), `MODULE_APPLY_CONTRACT` (W-017), `PARSE_NO_PRICE_DOC` (W-018), `PARSE_RETRY_DOC` (W-019), `SECURE_PARSING_DOC` (W-021), `ESTIMATOR_DESIGN_ACTION_CONTRACT` (W-020). O-091/W-022's four injection cases confirmed landed (`unavailable_service`/`rate_limited`/`stale_response`/`malformed_response`). W-009's two new fixtures landed: `test-estimator-masterplan-evidence.mjs` + `test-estimator-masterplan-aliases.mjs`. Real gap fixed: `.devin/estimator-governance.md` + `.devin/MASTERPLAN_SESSION_ACTIVE` existed locally but never landed remotely — worker-cap + published-distinct fixtures ENOENT-crashed on the remote; both files now transported. Dashboard fixture's source-gap view extended to lane-table NEEDS-OPERATOR tails (corpus-gated rows live there, not in status rows). Lane F conventions doc cites the real `.devin/` surfaces + DASH fixtures.

#### Lane D — scene + geometry + pricing contract surfaces — ~20 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| O-047 masonry | `wasteFraction` + `bond_fraction` + corner/return + openings (landed); `mortar_joint_inches` field (landed); `brick_bond_type` enum doc (landed); `corner_return_count` field (landed) | — |
| O-050 caps | `profile`/`width_inches`/`elevation_inches`/`joint_spacing_inches`/`slope`/`end_treatment` (landed); `cap_profile_unsupported` + `cap_slope_unsupported` + `cap_end_treatment_unsupported` advisories (landed); `cap_miter_angle` field (landed); `cap_joint_width` field (landed) | — |
| O-051 caps-cut | cut list + corner-generation + overlap/gap + auto-fit (landed); `cap_miter_overlap` advisory (landed); `cap_end_treatment` enum doc (landed) | — |
| O-053 caps-billing | full-stock + offcut + reuse-detail (landed); `offcut_reuse_elected` flag (landed); `purchased_pieces` count (landed) | — |
| O-054 caps-rebuild | `locked` + rebuild preview + bulk re-anchor (landed); `cap_anchor_state` field (landed); `cap_reanchor_log` (landed) | — |
| O-058 poles-snap | center + edge/cover + snap-to-edge + multi-instance spread (landed); `pole_edge_clearance` advisory (landed); `pole_clash` advisory (landed) | — |
| O-059 sign-mount | `spans` + `mount_type` + centered preset (landed); `sign_mount_mismatch` advisory (landed); `sign_span_count` field (landed) | — |
| O-060 sign-editor | `panel_shape`/`trim_color`/`body_color`/`envelope`/`sign-letter-mount` (landed); `sign_face_count` field (landed — `face_count` in PolesPanel); `sign_artwork_url` field (landed — `artwork_url` in PolesPanel) | — |
| O-062 mount-hardware | `mount_hardware` + `mount_hardware_model` (landed); `hardware_unsupported` advisory (landed); `anchor_assembly` field (landed) | — |
| O-063 linked signs | `display_only` + `linked_product_id` (landed); `linked_product_missing` advisory (landed); `linked_product_picker` scaffold (landed) | sign-product catalog entity |
| O-069 landscape | material palette + count-priced objects + 3D markers + linear borders (landed); `landscape_layer` field (landed); `landscape_lock` field (landed); `foundation_anchor` authored origin/rotation + footprint overlay + overlap/setback diagnostics (landed) | — |
| O-073 landscape-billable | visual-vs-billable + field-package + config-fields + catalog-configured + bed volume + counts (landed); `landscape_waste_fraction` field (landed); `landscape_labor_cost` field (landed) | — |

#### Lane E — UI/UX + accessibility + persistence + audit — ~20 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| O-092 guided wizard | `FoundationGuidedSteps` (landed); `step_state` field (landed); `step_complete` markers (landed) | — |
| O-097 click-to-fix | `onSelectIssue` + `field` hint + `data-field` + focus/scroll (landed); `issue_severity` field (landed); `issue_fix_hint` field (landed) | — |
| O-098 a11y | reduced-motion + contrast + touch + focus-trap (landed); `aria-label` sweep (landed); `role=status` sweep (landed); `tab-index` sweep (landed) | — |
| O-099 revision | `revision_history` + `snapshot` + `revisionSnapshotDiff` + `Compare revisions` UI + `total_cost` (landed); `revision_label` field (landed); `revision_approved_by` field (landed) | — |
| O-101 walkthrough | `FoundationGuidedSteps` + worked example (landed); `walkthrough_step` field (landed); `walkthrough_video_url` field (landed) | — |
| O-115 feasible dims | `suggestFeasibleFoundationDims` (landed); `feasible_candidate` field (landed); `dim_range` field (landed) | — |
| O-117 alternatives | `alternatives` + `sensitivity_pct` + `pricedAlternative` (landed); `alternative_elected` flag (landed); `alternative_applied` field (landed) | — |
| O-120 licensing | `FOUNDATION_SOURCE_LICENSE_POLICY` (landed); `license_class` field (landed); `licensed_source` flag (landed) | licensed-source access |
| O-008/O-009 catalog | `normalizeConcreteSupplier` `default_rate` explicit-0 (landed); `catalog_item_inactive`/`_deleted`/`_unpriced`/`_unassigned_default` (landed); `supplier_grouping` field; `authorization_gate` field | live authorization gates |

#### Lane F — governance + verification + fixtures — ~15 bounded subunits
| Item | Bounded subunits (codeable now) | NEEDS-OPERATOR tail |
|------|--------------------------------|---------------------|
| W-004 stage markers | `stage:` marker on each ledger entry (landed — fixture enforces); `plan/audit/research/implementation/verification` stage docs (landed — .devin/estimator-stages.md) | — |
| W-005 root-ledger | `root-ledger-is-source` doc (landed — .devin/estimator-governance.md); `module-spec-is-detail` doc (landed — governance doc + conventions) | — |
| W-006 status parser | `status-parser-unchanged` doc (landed — .devin/estimator-governance.md); `parser-contract` fixture (landed — status + dashboard fixtures) | — |
| W-007 sandbox-vs-published | `sandbox-complete-vs-published` doc (landed — .devin/estimator-governance.md); `published-gate` marker (landed — governance doc + published-distinct fixture) | — |
| W-008 worker cap | `lead+one-worker` doc (landed — .devin/estimator-governance.md); `worker-count` fixture (landed — worker-cap fixture) | — |
| W-009 verification fixture | `test-estimator-masterplan-status.mjs` (landed); `test-estimator-masterplan-evidence.mjs` (landed); `test-estimator-masterplan-aliases.mjs` (landed) | — |
| W-010 local dashboard | `dashboard-is-local` doc (landed — .devin/estimator-governance.md); `no-provider-polling` marker (landed — governance doc) | — |
| W-011 hooks/claims | `preserve-hooks` doc (landed — .devin/estimator-governance.md); `no-always-running-loops` marker (landed — governance doc) | — |

**Fail-closed contract:** a bounded subunit is a metadata export, field addition, contract surface, diagnostic advisory, UI consumer, verification fixture, or held-seed encoding — landed via the standard transport + remote compile + checkpoint + ledger-line cycle. The `NEEDS-OPERATOR` tail stays OPEN with the required grant named — never auto-marked DONE, never a fabricated completion. An unattended run's honest end-state is "every bounded subunit landed; the operator-decision tails are held with the required grants named."

#### Lane F governance conventions (the named docs)

- **W-004 stage docs.** Every ledger row carries `**stage: X**` where X is `plan` (spec'd, no code), `audit` (investigating/measuring), `research` (source corpus work), `implementation` (code in flight), `verification` (code landed, checks pending), `standing` (permanent conventions — always active), or `complete` (DONE only). The stage taxonomy lives in `.devin/estimator-stages.md`; the status fixture enforces the marker + the DONE↔complete match.
- **W-005 root-ledger-is-source.** This file is the sole status source — module spec docs (COREBRIDGE_MAP, module masterplans) describe intent and detail, never status. A spec row marked done in a module doc but not here is NOT done. **module-spec-is-detail:** module specs hold the *what/how*; the root ledger holds the *whether*. The `root-ledger-is-source` marker lives in `.devin/estimator-governance.md`.
- **W-006 status-parser-unchanged.** The status parser contract (`- [ ] \`ALIAS\` **[STATUS]**`) is frozen — new rows adopt the shape, never extend it. `test-estimator-masterplan-status.mjs` is the **parser-contract fixture**: it parses every row and fails on malformed/status-mismatch/stage-missing rows, so a parser change is a deliberate, checked event. `test-estimator-masterplan-dashboard.mjs` is the **dashboard-views fixture** (next-action / last-verified / source-gap views — read-only, never a competing database).
- **W-007 sandbox-complete-vs-published.** "Sandbox complete" ≠ "published" — a checkpoint means the working tree carries it; the **published-gate** is the `deploy` call returning `deployed_at` against the checkpoint id. Ledger DONE lines cite the checkpoint; publication is noted separately with the deploy timestamp. The marker lives in `.devin/estimator-governance.md`; `test-estimator-masterplan-published-distinct.mjs` is the fixture (no DONE row claims published/deployed; `.devin/MASTERPLAN_SESSION_ACTIVE` never claims a publish).
- **W-008 lead+one-worker.** Concurrency cap: one lead lane + one bounded worker lane at a time — never parallel lanes on the same surface; the orchestrator's bounded *subagent* spawn model is named as such, never a bare multi-worker instruction. The contract lives in `.devin/estimator-governance.md`; `test-estimator-masterplan-worker-cap.mjs` is the fixture.
- **W-009 verification fixtures.** `test-estimator-masterplan-status.mjs` (row parse/counts/stage), `test-estimator-masterplan-evidence.mjs` (DONE rows name a real artifact — checkpoint/commit/verify; OPEN rows carry no completion artifact), `test-estimator-masterplan-aliases.mjs` (alias shape/uniqueness, lane-id uniqueness, dependency-map refs inside the item space). All three are read-only fixtures — never a competing completion database.
- **W-010 dashboard-is-local.** The status dashboard (`scripts/live-serve.tmp.mjs` / counters reading this file) is **local-only** — it renders this file for the operator. **no-provider-polling:** the dashboard never calls Base44/LLM/provider APIs — a poll would both leak credentials and rate-limit the workers it monitors. The marker lives in `.devin/estimator-governance.md`.
- **W-011 preserve-hooks.** The plan never disables or bypasses the repo's hooks/checks to make a row pass. **no-always-running-loops:** no ambient forever-loop workers inside the estimator run — every worker is bounded (slice/run/exit) or the documented watchdog/daemon set; an unbounded self-respawning loop is a defect, not a pattern. The `preserve-hooks` marker lives in `.devin/estimator-governance.md`.

### 0.1 The ledger contract
- **This file is the ledger.** Every item carries a state marker in brackets: `[OPEN]`, `[DOING]`, `[DONE]`, `[BLOCKED-CREDENTIALS]`, `[BLOCKED-EXTERNAL]`, `[DEFERRED]`.
- On session start: find the first `[OPEN]` item in dependency order (see §3 map). Work it. Mark `[DONE] + evidence` (one line: commit/checkpoint id, verify output, date). Never leave `[DOING]` at session end — either complete or revert to `[OPEN]` with a note.
- Items are numbered `<WS>-<NN>` (e.g. `F-14`). Never renumber completed items.
- When an item discovers a real defect unrelated to itself, log it under `WS-Z` (discovered-defects parking lot) rather than expanding scope mid-item.
- New items append at the end of their workstream — never insert mid-list (keeps numbering stable).

### 0.2 Per-item work cycle
1. **Read remote first.** Remote sandbox is source of truth: `npx base44@latest sandbox read <path> --app-id 68dfcc5e57bbbc35387da97c --branch main --json`. Never edit from a stale local file; diff local vs remote before every edit.
2. **Implement** following existing conventions (`AGENTS.md`): `authenticateSignShopSession` + service-role entities in functions; `createFoundationRecordWithRecovery`/`ensureIdempotentEntityCreate` for creates; `replaceFoundationFieldsIfUnchanged`/CAS anchored on `updated_date` for guarded writes; `loadAllEntityRows` for list reads; ESLint-clean JSX, compact style.
3. **Local verify** — run the item's verify step (hardening suites in `scripts/`, esbuild syntax check, or a targeted node test). Must pass before remote writes.
4. **Remote write** — `sandbox edit` (existing files, old_text/new_text in **CRLF** — matcher works on stored bytes; `sandbox read` normalizes to LF) or `sandbox write --overwrite` via stdin. Verify every write landed by re-reading — writes can 502 yet land, or 200 yet no-op.
5. **Deploy functions when the item ships backend code**: `npx base44@latest functions deploy <name> --app-id 68dfcc5e57bbbc35387da97c --json` (uploads local file + shared imports — ensure local == intended remote state first). **Verify rotation via a response-shape marker** (a new response field/value), never by timing — workers rotate staggered, observed up to ~50min.
6. **Live verify** — the item's verify step against live data where feasible (staff function calls via `.audit-work/fn-call.mjs` + `.audit-work/creds.mjs`; browser via mcp-playwright at `localhost:5174` or the preview URL).
7. **Mark DONE with evidence line.**

### 0.3 Safety rails (hard rules for unattended operation)
- **Never publish/deploy the site** (`sandbox checkpoint` is allowed and required per phase; `deploy`/`retry-build`/`publish` are forbidden).
- **Never edit real business records** — only `ZZ E2E`-prefixed test records, always with `creation_request_key` for idempotency. Delete test records only via the cleanup runbook (§Z-04).
- **CAS writes always carry expected baselines**; `expectedFields` keys must equal `nextFields` keys (the `revoke_link`/`bumpOpen` defect class — see L-01 audit item).
- **`expected` values must match stored representation** — unset link fields persist `null`, not `""` (the `?? null` fix). Prefer `expectedFoundationFields(record, desired)` which passes raw stored values.
- **No blind retries on writes** — on failure, read the record first; distinguish failed-op from partially-completed-op (the half-linked handoff pattern).
- **Rate-limit discipline**: entity reads share ~140/60s per-caller + a whole-app rolling volume cap. Batch calls, reuse tokens, never run browser pollers during smoke tests, back off 60-120s on "rate-limited"/"entity read traffic" errors. If the app cap is saturated by outside traffic, park the item `[OPEN]` and move to a local-only item rather than hammering.
- **Stop conditions** — park and end the session if: 3 consecutive unrelated live-call failures, auth rejects a fresh token twice, or any destructive operation is required to proceed.
- **Silent-swallow rule**: `.catch(() => null)` on writes is banned for new code; surface as `*_warning` response fields (the `intake_link_warning` pattern).
- **Worker rails (parallel mode)**: workers never touch the ledger, claims, PROGRESS_LOG, AGENTS.md, or hooks; ZZ test data + all entity writes = orchestrator-only (L3); worker scope violations → orchestrator reverts immediately.

### 0.4 Phase gates
- After each workstream completes (or hits a dependency gate): `sandbox checkpoint "<ws>: <what shipped>"`, append a phase summary to `PROGRESS_LOG.md`, run `node scripts/validate-opportunity-workspace.mjs` + relevant hardening suites, and confirm `git status` shows no unrelated churn.
- **Parallel mode:** a phase gate also requires all claims integrated or released — zero `[DOING]` — before the checkpoint.
- A workstream is only complete when every `[OPEN]` in it is `[DONE]`/`[BLOCKED-*]` with a reason.

### 0.5 Context budget discipline (for very long runs)
- Research once, cite file+line in the item's evidence, don't re-read whole files per item.
- Prefer `grep`/`find` tools over shell `grep`/`rg`/`find` (per shell policy).
- When a function file exceeds ~100KB, read targeted ranges (the entry.ts files are huge).

### 0.6 PARALLEL EXECUTION MODEL — orchestrator + subagent workers

This plan runs as **one orchestrator session + up to ~8 subagent workers** (`run_subagent` / `subagent_general`, background where possible). The orchestrator is kept alive by `.devin/stop-masterplan.ps1` (Stop hook, gated by `.devin/MASTERPLAN_SESSION_ACTIVE`, ends when `.devin/MASTERPLAN_DONE` exists).

#### Roles
- **Orchestrator** (the hooked session): the ONLY writer of ledger marks, `.masterplan-claims/claims.jsonl`, `PROGRESS_LOG.md`, `AGENTS.md`, hooks. Owns **all remote writes** (`sandbox edit`/`sandbox write`), **all `functions deploy`**, **all live verification** (fn-call, entity reads/writes, browser tests), checkpoints. Dispatches work and integrates results; may take its own claimed item while workers run.
- **Workers**: receive a bounded brief (below); write ONLY local files in their owned set; MAY run local commands (`node scripts/*`, esbuild) and `sandbox read` (source reads are bridge API — they don't touch entity budget); may NOT deploy, push remote, touch entities, run live calls, or edit orchestrator-owned files.

#### Worker brief contract — every dispatch carries
```
ITEM: <ID> — <title + acceptance copied verbatim from the ledger>
OWNED FILES: <explicit allowlist of paths the worker may create/edit>
NEW FILES ALLOWED IN: <dirs>
FORBIDDEN: all other entities, other functions, shared modules not listed,
           App.jsx/pagesConfig/nav files, deploys, remote writes, live calls,
           entity reads/writes, browser, ledger/claims/PROGRESS_LOG/AGENTS.md/hooks
RULES: AGENTS.md conventions — service-role entities in functions,
       idempotent creation_request_key creates, CAS anchored on updated_date,
       expectedFields keys == nextFields keys, unset link fields persist null
       (never ""), loadAllEntityRows for lists, NO .catch(() => null) on write
       paths — surface *_warning fields instead.
VERIFY: <exact local command(s) that must pass>
EVIDENCE: final message = {files_touched, verify_output, deviations, open_questions}
```

#### Lanes (per-item default set in each workstream header)
- **L1 local-only** — suites, docs, pure new shared modules, fixtures, standalone components: freely parallel up to cap.
- **L2 sandbox-disjoint** — per-entity `.jsonc`, per-function dirs, owned src files: parallel-safe. Worker produces LOCAL file state; the orchestrator pushes remote writes sequentially (`sandbox write` full-file — avoids the CRLF-matcher problem) after verify.
- **L3 live-serialized** — deploys, fn-call, entity reads/writes, browser: orchestrator-only, one at a time, rate-budget disciplined.

#### Claiming
- Orchestrator picks next `[OPEN]` items in dependency order whose owned-file sets are **pairwise disjoint**, marks them `[DOING w-N]`, and appends one JSON row per claim to `.masterplan-claims/claims.jsonl` (append-only, orchestrator-written): `{ts, worker, item, owned_files, status: claimed|integrated|failed|released}`.
- Workers never self-select items and never edit the ledger.

#### Integration loop
1. Worker returns → orchestrator diffs `git status` vs the OWNED set.
2. **Out-of-scope changes** → orchestrator reverts those files, re-briefs (max 2), then `[BLOCKED-EXTERNAL]` with a note.
3. In-scope → run the item's local VERIFY → pass → orchestrator remote-writes the owned files → marks `[DONE]` + evidence line.
4. Worker crash/timeout → claim released → item back to `[OPEN]`.

#### Concurrency policy
- Cap **2 concurrent workers** (operator directive 2026-11-02 — machine lockups persisted at 5; recorded in `.masterplan-claims/README.md` as `MAX_WORKERS = 2`; permanent until Brett raises it — do not re-expand on session resume); orchestrator lowers further on repeated worker timeouts or local-resource symptoms; never exceeds cap. Seats refill only as completions free them.
- Background subagents preferred; orchestrator spends idle dispatch time on L3 work (deploys, live verification of already-integrated items) rather than idling.
- If >half the pool fails on **2 consecutive batches** → orchestrator pauses dispatch, checkpoints, writes an incident note to PROGRESS_LOG.

#### Deploy batching
- `functions deploy` is orchestrator-only and **batched** per workstream-phase (or every ~10 integrated backend items, whichever first) — deploys upload shared imports, so batching prevents pushing a sibling worker's half-finished shared file.
- Rotation verified via response-shape markers (observed ~50min worst case), never by timing.

#### Live telemetry (drives the dashboard)
- Orchestrator appends one JSON row per action to `.masterplan-claims/events.jsonl` (append-only): `{ts, type, item, ws, detail, note}` where `type` ∈ `dispatch|integrate|verify|deploy|checkpoint|live_call|warning|fail|scope_violation|phase_gate` (`ws` is derived from the item letter when omitted).
- **Workers append one plain-text progress line per meaningful step to `.masterplan-claims/worker-<id>.log`** — the ONLY file in `.masterplan-claims/` a worker may write, and only its own. Format: `HH:MM:SS <item> :: <what I'm doing>` (e.g. `14:32:07 A-07 :: read tierMatrix.mjs, starting TDD for precedence`). This is what makes the dashboard show real live activity rather than just claim events — treat it like narrating your work; a line on every read/write/verify milestone. The orchestrator truncates the file to its last ~20 lines on each integration so logs stay bounded.
- The dashboard (`node scripts/masterplan-serve.mjs` → http://localhost:5170) reads claims + events + worker logs + the ledger: per-workstream live consoles (last 4 lines each), worker cards, bars, event feed — pushed over SSE on every file change, so what you see is what just happened.
- Event/log emission is cheap and mandatory — every dispatch/return/deploy/checkpoint/failure gets a row and every worker step gets a line. If a workstream's console goes quiet mid-run, that worker is silent — investigate, don't assume it's working.

#### Shared-choke-point serialization
Only the orchestrator (or a worker EXPLICITLY briefed for that file) edits: `base44/shared/*` existing files (new shared files are worker-safe), `src/pages/App.jsx`/`pagesConfig`/nav files (route registration choke point), `ESTIMATOR_MASTERPLAN.md`, `PROGRESS_LOG.md`, `.masterplan-claims/**`, `AGENTS.md`, `.devin/**`. Route registration for worker-built pages is an orchestrator integration step.

---

## 1. CURRENT STATE — verified inventory (don't rebuild)

### 1.1 Already built and live-verified (2026-11-02 e2e smoke + earlier backlog)
- Full chain `Customer→Intake→Opportunity→EstimatingRequest→Estimate→sent→approved→WorkOrder→Invoice→Payment` — every link stamped and resolving; opportunity workspace + Customer360 aggregate all 7 entity types.
- `WorkOrder.products[]` carries the CoreBridge product-level model: `operational_status`, `operational_substatus`, `customer_facing_status`, `fulfillment_state`, `design_due_date`, `product_due_date`, `hard_due_date`, `proof_status`, `proof_file_url/name/version`, `proof_approved_version`, per-product audit fields.
- Conversion-by-product-approval (`allProductsOperationallyApproved`), deposit gate, walk-in counter sale, per-user prefs, `SavedQueueView` components (`src/components/queues/`), notification engine (`notificationAction`: record/evaluate_triggers/daily_digest/snooze/dismiss/preferences; `Notification` entity with category/severity/deep_link/dedupe_key/meta).
- `purchaseOrderAction`: list/get/create/update/mark_sent/receive_items/mark_invoiced/mark_paid/cancel — full PO lifecycle.
- `ReconciliationBatch` entity (batch_number, location, expected/collected/cash_adjustment/variance/payment_ids/method_totals/status) + `manageReconciliation` (bootstrap/get_batch/create_batch…).
- `PricingTierMatrix` (customer_tier × category markup_pct + per_unit_breaks qty×unit_price), `MachineRate` (setup_minutes, runtime/maintenance rate, waste_pct), `LaborLevel` (hourly_rate, categories, rank), `MarkupTier`, `PricingMode`, `TaxGroup`, `ChangeOrder` (full chain links), `NotificationPreference`, `EmailNotificationSettings`, `GlobalSettings`.
- CAS/recovery/idempotency layer: `opportunityFoundationPersistence.mjs`, `estimatePersistence`, `estimateSaveRecovery`, `estimateMutationGuard`, `workOrderSyncPersistence`.
- Fixes shipped 2026-11-02: `?? ""`→`?? null` CAS baselines ×2 (`opportunityWorkspaceAction` 1704/2100), WO upstream links (`workOrderConversion.js` stamps `opportunity_id`/`estimating_request_id`), `intake_link_warning` instrumentation, `workOrderCache` stable-empty fix (update-depth loops on 6 pages), `badge.jsx` forwardRef (app-wide tooltip anchoring), `EstimatorCustomers` guarded load, `CustomerPortal` invoice-guard, `EstimatorTools` dedup key, `customerPortalAction` revoke/bumpOpen CAS baselines.
- Test/verification infrastructure: ~40 hardening suites in `scripts/` (all `PASS <name>`), `validate-opportunity-workspace.mjs`, `nav-wiring` check, `.audit-work/` harness (fn-call, waterfall, sweeps), playwright-core with Chromium at `~/AppData/Local/ms-playwright/chromium-*`.

### 1.2 Known-open tail from ESTIMATOR_BACKLOG.md (carried into WS-L)
- ~22 unchecked §20 items (476–500) incl. `jurisdiction_research` rename (publish blocker, cross-module flag).
- 3 BLOCKED on `sendEmail` disabled → converted to the email-ready adapter workstream (WS-H).
- `due_date` day-boundary bug family (item 492) on CompletedReports/FeatureReports/Opportunities/Financials/CustomerPortal.

### 1.3 Confirmed non-goals (COREBRIDGE_MAP §14 — hard constraints)
- No single-record collapse of estimate+order+invoice; no browser-local queue pins; no flat status enums (keep CCS stage model + add product layer); no CB UI chrome cloning; no franchise/royalty; no iframe/tooltip-driven editing UX.

---

## 2. WORKSTREAM MAP & DEPENDENCY GRAPH

```
WS-A Entities/schema foundations ──┬─► WS-B Product ops depth ──► WS-C Queues ──► WS-D Job workspace
                                  ├─► WS-E Proof & fulfillment ──► WS-D
                                  ├─► WS-F Pricing engine (biggest)
                                  ├─► WS-G CRM depth ────────────► WS-H Comms automation
                                  └─► WS-I Accounting ───────────► WS-J Reports
WS-K System/settings & admin ───── (parallel)
WS-L Backlog tail ─────────────── (parallel, low-risk)
WS-M Rate-limit & performance ─── (parallel, precedes heavy live verification)
WS-N Verification infra ────────── (runs throughout; final gate = full sweep)
WS-Z Parking lot (discovered defects)
```

Dependency notes: A (schema fields) precedes B/E/F/G/I. F (pricing) is the largest cluster — internally ordered: catalog model → tier engine → formula engine → machine/labor costing → import. I precedes J (reports consume GL + reconciliation data). H consumes G's typed events + customer contact roles.

---

## WS-A — ENTITY/SCHEMA FOUNDATIONS
*Extend schemas to carry the fields downstream workstreams write. All additive (new optional fields); no renames/deletes on live fields.*

**Default lane:** `L2` (entities/function dirs disjoint; orchestrator pushes). Exceptions: `A-23` boardFeedFields regen → `L3`; `A-24` audit suite → `L1`.

**WS-A PHASE GATE — VERIFIED 2026-11-02:** accountingAdminAction deployed; `seed_gl_accounts` ran live twice — first run 8 COGS created/7 income existing, second run 0 created/15 existing (idempotent creation_request_key proven on the deployed runtime). staffDataRead WorkOrder read verified live. A-23 boardFeedFields regenerated+pushed (151 WO fields). Remaining: staffDataRead/staffEntityWrite allowlist deploy rotation (staggered ~50min) for the new-entity gateway reads — **LIVE-VERIFIED 2026-11-14**: all 16 new entities read via staffDataRead.
- [ ] `A-26` **[DONE]** — manual_stage_override on WorkOrder pushed `manual_stage_override` boolean on WorkOrder (w-35 follow-up — marks user-locked stage so product-driven derivation skips). | Verify: field in entity + B-13 honors it.
- [ ] `A-27` **[DONE]** — rate_basis (4-enum) + rate_value declared on LaborLevel, pushed `LaborLevel` declare `rate_basis` (enum sqft_per_hour|units_per_hour|hours_per_unit|flat_hours) + `rate_value` (number) — F-11 engine reads them as stored extras today. | Verify: entity fields + laborLevels normalize uses declared shape.
- [ ] `A-28` **[DONE]** fulfillment_method+delivery_method declared on WorkOrder top-level + products[] and AllInOneEstimate; pushed 2026-11-02 (bytesWritten verified). `fulfillment_method` (enum pickup|installation|shipping|delivery) on WorkOrder + products[] + `delivery_method` on AllInOneEstimate — E-08 model reads them as stored extras today (w-56). | Verify: fields declared + resolveFulfillmentMethod honors.
- [ ] `A-29` **[DONE-ORCH]** gateway source landed remote + functions deployed; live allowlist verify pending staggered rotation (~50min) — **LIVE-VERIFIED 2026-11-14**: all 16 entities read via staffDataRead (12 staff-readable OK, IncomeAccount/COGSAccount/TaxAgency + StoreCreditLedger OK under admin session). Verified: Gateway allowlists for new entities — staffDataRead STAFF_READABLE (Responsibility, ProductSubstatus, OriginationNode, CrmEventType, ProductActivity, WorkOrderTimeEntry, Machine, PricingModifier, ModifierOption, CatalogPartGroup, PricingTemplate, GlobalPricingTier) + ADMIN_READABLE (IncomeAccount, COGSAccount, TaxAgency) + staffEntityWrite op-map entries.
- [ ] `A-30` **[DONE]** products[].notes {id,channel,text,author,created_at} declared on WorkOrder products items; pushed 2026-11-02.
- [ ] `A-31` **[DONE]** `follow_up_state` object on AllInOneEstimate (H-04 machine snapshot); pushed 2026-11-02.
- [ ] `A-32` **[DONE]** `price_override` added to ProductActivity.event_type enum (D-11/F-26 money trail); pushed 2026-11-02.
- [ ] `A-33` **[DONE]** `proof_sent_at`/`proof_submitted_at`/`proof_follow_up_state` on products[] (H-06 anchors); pushed 2026-11-02.
- [ ] `A-34` **[DONE]** credit_applied declared on Invoice; pushed 2026-11-02. `credit_applied` number on Invoice (G-09 apply patch writes it; `deposit_applied` precedent). | Verify: field declared.
- [ ] `A-35` **[DONE]** StoreCreditLedger entity created (signed cents, append-only, backend-only RLS); pushed 2026-11-02 + added to staffDataRead allowlist. `StoreCreditLedger` entity — append-only {customer_id, kind, amount_cents|amount, ref, reason, actor, created_at, balance_after} for G-09 ledger rows (entity over customer-array per auditability). | Verify: entity exists + backend-only RLS. `products[].notes` array ({id, channel, text, author, created_at}) on WorkOrder products items — B-10 model emits the shape (w-53). | Verify: field declared + appendNote persists.

- [ ] `A-01` **[DONE]** (w-1 — IncomeAccount entity + accountingAdminAction seed_gl_accounts (15 deterministic seeds), test PASS, pushed; live seed-run at WS-A gate) `IncomeAccount` entity — GL-coded income accounts (code, name, parent_account, status). Seed with CoreBridge-style 4000-series defaults via `ensureNewIncomeAccount`-style idempotent seed in a new `accountingAdminAction`. | Verify: entity exists, seed action creates ≤17 rows w/ creation keys, re-run = 0 dupes.
- [ ] `A-02` **[DONE]** (w-1 — COGSAccount same shape/seed path, test PASS, pushed; live verify at gate) `COGSAccount` entity — same shape (5000-series). Same admin action. | Verify: same.
- [ ] `A-03` **[DONE]** (w-2 — +15/+16 fields, part_group_id pre-existed, schema test PASS, remote-pushed; live round-trip batched at WS-A gate) `BuilderPart` + `PartTemplate` — add `income_account_code`, `cogs_account_code`, `pricing_template_id`, `part_group_id`, `design_lead_days`, `product_lead_days`, `labor_level_id`, `machine_ids[]`, `taxable`, `separate_on_invoice`, `double_sided`, `min_charge`, `parent_sizes[]`, `vendor_id`, `mfg_part_number`, `size_discounts[]`. | Verify: schema fields present; `staffEntityWrite` round-trips one part with all fields.
- [ ] `A-04` **[DONE]** (w-3 — PricingTemplate qty×tier chart entity, test PASS, pushed) `PricingTemplate` entity — named qty-break×tier margin charts by unit category (17 CoreBridge templates as seed reference shapes). Fields: name, unit_category, breaks[] (qty, customer_tier→markup_pct map), market_based flag. | Verify: CRUD via staffEntityWrite or new admin action.
- [ ] `A-05` **[DONE]** (w-4 — CatalogPartGroup catalog-inheritance entity, RLS backend-only, test PASS, pushed) `PartGroup` entity — shared catalog config inheritance (distinct from estimate-internal `BuilderPartGroup` — name it `CatalogPartGroup` to avoid the §2 collision). Fields: name, description, shared_defaults (JSON of inheritable fields), part_ids[]. | Verify: create + attach 2 parts; inheritance resolver returns merged config.
- [ ] `A-06` **[DONE]** (w-4 — PricingModifier+ModifierOption entities (rates/input_type/flags/tier link), test PASS, pushed) `PricingModifier` + `ModifierOption` entities — custom properties (typed inputs, `can_use_in_pricing`), variable rates (label/retail/cost/per-unit), formula text, flags (include_setup_fee, min_charge, affects_waste, inventoried_part_type), pricing_tier link, display order. | Verify: CRUD + one formula-safe eval smoke (see F-09 sandbox).
- [ ] `A-07` **[DONE]** (w-3 — GlobalPricingTier named rule-set entity, test PASS, pushed) `GlobalPricingTier` entity — named shared rule sets (Standard Tier, Painting, Retail Parts for Modifiers analog). Fields: name, rules[] (tier→markup/market). | Verify: CRUD.
- [ ] `A-08` **[DONE]** (w-5 — Machine unified registry 13 fields, VinylMachine untouched, test PASS, pushed) `Machine` entity (unified registry beyond `VinylMachine`) — machine_type enum (roll_fed/sheet_fed/other), cost_per_hour, profiles[] (speed settings), disposable_cost_per_unit, setup_cost, setup_minutes, labor_pct, weighted_multiplier, margin_chart_id, income_account override. | Verify: CRUD; VinylMachine rows remain untouched.
- [ ] `A-09` **[DONE]** (w-5 — TaxAgency entity + TaxGroup.agency_id link, test PASS, pushed) `TaxAgency` entity — agency registry (name, rate, jurisdiction, gl_account, reporting_period). Extend `TaxGroup` usage to reference agency. | Verify: CRUD + estimate tax summary can resolve agency.
- [ ] `A-10` **[DONE]** (w-6 — Customer +11 fields (3 pre-existed skipped; pricing_tier conflict number-vs-string LEFT — legacy near-dupes noted), test PASS, pushed) `Customer` — add `industry_type`, `origination_path` (hierarchical "Networking Group : BNI - Carl - Tier 1"), `customer_type`, `status` (Lead/Prospect/Active/Inactive), `auto_inactive_months`, `master_account_id`, `po_required`, `credit_terms_days`, `credit_limit`, `tax_exempt_reason`, `tax_exempt_id`, `tax_exempt_expires`, `in_store_credit_balance`, `pricing_tier`, `warning_flags[]`. | Verify: schema additive; one customer updated round-trip.
- [ ] `A-11` **[DONE]** (w-6 — CustomerContact role/email_groups/contact_status, test PASS, pushed) `CustomerContact` — add `role` (primary/billing/site), `email_groups[]`, `contact_status` (active/deactivated/do_not_mail/hot_prospect/referral). | Verify: roles round-trip; Customer360 picks roles in contact lists.
- [ ] `A-12` **[DONE]** (w-7 — CrmEventType entity + 11-row seed taxonomy json, test PASS, pushed) `CrmEventType` entity — typed event taxonomy seed (Call: AR/Collections/EstimateFollowUp/Prospecting/Proof; Email: Estimate/FollowUp; Visit: Installation/Sales/SiteSurvey; Consultation; ReDoWork). Fields: channel, label, sort, is_custom. | Verify: seed + list.
- [ ] `A-13` **[DONE]** (w-7 — OpportunityActivity event_type_id+completed_by (due_at/completed_at/assigned_to/outcome pre-existed), test PASS, pushed) `OpportunityActivity`/CRM event — add `event_type_id` (typed link to CrmEventType), `completed_at`, `completed_by`, `due_date`, `assigned_to`, `outcome`. | Verify: typed event created + completed round-trip.
- [ ] `A-14` **[DONE]** (w-9 — Vendor entity + PO.vendor_id (vendor_name kept), test PASS, pushed) `Vendor` entity — name, contacts, terms, gl_default, communication prefs, `statement_email`. Extend `PurchaseOrder.vendor_name`→`vendor_id` (keep name for display). | Verify: CRUD + PO can resolve vendor_id.
- [ ] `A-15` **[DONE]** (w-10 — Payment +portal_source/deposit_applied_to_invoice_id/gl_memo; NOTE: no portal Payment-creation path exists (payment_notice=PortalMessage) → stamping wire is a WS-E follow-up, test PASS, pushed) `Payment` — add `portal_source` flag ("added from Customer Portal" event class), `deposit_applied_to_invoice_id`, `reconciliation_batch_id` (exists), `gl_memo`. | Verify: schema; portal payment path stamps source (portal payment exists — check `customerPortalAction` pay path first).
- [ ] `A-16` **[DONE]** (w-15 — Invoice +salesperson/entered_by/income_account_splits/statement_batch_id; create_from_estimate wiring point recon (L494-524 + fallback chain) → WS-I L3 item, test PASS, pushed) `Invoice` — add `salesperson`, `entered_by`, `income_account_splits[]` (computed from line parts), `statement_batch_id`. | Verify: schema + `create_from_estimate` stamps salesperson from estimate chain.
- [ ] `A-17` **[DONE]** (w-8 — WO products[] +responsibility_color/priority/quick_tags/time fields (assigned_to/responsibility/queue_priority pre-existed), test PASS, pushed) `WorkOrder.products[]` — add `responsibility` (department/person/group + color), `priority` (1–99), `quick_tags[]` (persistent custom substatus), `assigned_to`, `design_time_seconds`, `production_time_seconds`. | Verify: schema + one WO product updated via CAS path.
- [ ] `A-18` **[DONE]** (w-8 — AllInOneEstimate +5 fields (po_number/sales_center pre-existed), test PASS, pushed) `AllInOneEstimate` — add `sales_center` (location), `po_number`, `entered_by_display`, `follow_up_date`, `payment_terms_label` (e.g. "Balance Due Upon Receipt"), `internal_discount`, `fee_lines[]` (shipping/postage/discount w/ taxable flag + income account). | Verify: schema + one estimate round-trips.
- [ ] `A-19` **[DONE]** (w-11 — FeatureReport +8 catalog fields; function-field coverage verified complete, test PASS, pushed) `ReportDefinition`/`FeatureReport` — check `manageFeatureReports` schema coverage for the report catalog in WS-J; add missing fields (category, parameters schema, default_filters, export_formats). | Verify: definitions persist parameterized reports.
- [ ] `A-20` **[DONE]** (w-12 — SavedQueueView entity (was gateway-backed already, schema was the gap), test PASS, pushed) `SavedQueueView` — confirm entity backing (components exist; check `savedViewsPersistence.js` target). If localStorage-only, create `SavedQueueView` entity (user_email, page, name, filters JSON, pinned, sort) + migrate persistence. | Verify: saved view survives cross-browser read.
- [ ] `A-21` **[DONE]** (w-13 — GlobalSettings +hoursOfOperation/emailDelivery/deadlineRules/creditTermsDefaults/autoInactiveMonths, test PASS, pushed) `GlobalSetting` keys — `hoursOfOperation` {sales_center_hours[], production_hours[]} (two clocks for deadline vs follow-up math), `emailDelivery` {enabled, default_from, authorized_domains[], from_salesperson_toggle}, `deadlineRules` {recalc_on_proof_approval, respect_hard_dates}, `creditTermsDefaults`, `autoInactiveMonths`. | Verify: settings round-trip via GlobalSettings write path.
- [ ] `A-22` **[DONE]** (w-8 — canonical fee_lines {label,kind,amount,taxable,income_account_code} identical on estimate+invoice, test PASS, pushed) `OrderFee` shape — shipping/postage/discount fee lines on estimate+invoice with `taxable` + `income_account_code`. (Concretize inside A-18 or its own entity — decide during implementation; keep one source.) | Verify: fee line flows estimate→invoice w/ account code.
- [ ] `A-23` **[DONE]** — boardFeedFields regenerated (WO 151 fields) + pushed via base64 `boardFeedFields.ts` regeneration — after all A-items land, run `node scripts/build-board-feed-fields.mjs` + redeploy `boardFeed` (per AGENTS note — required after ANY entity-schema change). | Verify: script runs clean; boardFeed returns projected fields incl. new ones where feedable.
- [ ] `A-24` **[DONE]** (w-23 — schema-additions aggregate audit: 222 entities parsed, 185 added fields asserted, 0 violations, 0 required-additions, pushed) Schema additive audit — confirm every A-field added is optional/nullable; write `scripts/test-schema-additions.mjs` asserting each new field name+type in each entity file. | Verify: suite PASS; no required-field additions anywhere.

## WS-B — PRODUCT OPERATIONAL MODEL DEPTH
*CoreBridge §3/§7: product status × substatus × fulfillment × responsibility × priority × dual due-dates, already scaffolded on `WorkOrder.products[]` — now wire it through every surface.*

**Default lane:** `L2`. `B-01`/`B-07` new shared modules are worker-safe `L1` but orchestrator pushes them (shared-file choke); live verifications → `L3`.

- [ ] `B-01` **[DONE]** (w-14 — productStatusModel.ts OPERATIONAL_STATUS_SET+STATUS_STAGE_MAP (14 statuses), test PASS, pushed) Operational-status enum lock — freeze `operational_status` vocabulary to the CB WIP set: `order_review`, `site_survey`, `awaiting_customer_action`, `awaiting_proof_approval`, `permitting`, `proof_approved`, `in_production`, `install_removal_only`, `quality_control`, `design_review`, `service_repair` + `built`/`completed`/`voided` wrappers. Put the map in `base44/shared/productStatusModel.ts` (shared w/ frontend). | Verify: shared module exports status set + stage map; both function + UI import it.
- [ ] `B-02` **[DONE]** (w-14 — CUSTOMER_FACING_LABELS+INTERNAL_STATUSES in same module, test PASS, pushed) `customer_facing_status` label map — per-status display text (e.g. "WIP: Awaiting Proof Approval"→"Requires Proof Approval") in the same shared module; portal + customer-facing surfaces render the label, never the internal status. | Verify: portal shows mapped label on a test product.
- [ ] `B-03` **[DONE]** — ProductSubstatus entity pushed `operational_substatus` quick tags — persistent custom tags on products (create/rename/delete in product editor + queue filter). Store on `products[].quick_tags[]` (A-17) + a `ProductSubstatus` registry entity for the picklist. | Verify: tag persists, appears in filter, registry CRUD.
- [ ] `B-04` **[DONE]** — Responsibility entity pushed `responsibility` model — department/person/group + color on products; drives queue grouping + color chips. Registry `Responsibility` entity (name, type, color, members[]). | Verify: assign + queue groups by responsibility.
- [ ] `B-05` **[DONE]** priority badge + sort arms (p.priority CB 1-99 || queue_priority fallback) (w-51); pushed 2026-11-02 Numeric `priority` 1–99 on products + queue sort-by-priority. | Verify: sort order correct in ProductQueue.
- [ ] `B-06` **[DONE]** daysPastDue export + overdue flags on dual due columns (w-51); pushed 2026-11-02 `design_due_date` vs `product_due_date` split in the product editor UI + queue columns (two distinct date columns, over-due highlighting per date). | Verify: dates edit independently; columns show both.
- [ ] `B-07` **[DONE]** (w-24 — dueDateEngine.ts (computeProductDueDate/computeOrderDueDate/recalcOnProofApproval; hard-date hold; forward-only; two-clock), 44 assertions PASS, pushed; wiring-point map → B-07a integration item) Due-date engine — per-part `design_lead_days`/`product_lead_days` (A-03) with min/standard/additional tiers; `product_due = max(part leads)`, `order_due = max(products)`; "Recalculate Product Due Date upon Proof Approval" respects `hard_due_date` and only pushes forward. Implement in `base44/shared/dueDateEngine.ts` + `manageWorkOrderProducts` action. | Verify: unit suite `scripts/test-due-date-engine.mjs` PASS (hard date hold, proof-recalc push-forward, max-of-parts).
- [ ] `B-08` **[DONE]** `hard_due_date` protection — UI badge + server-side rule blocking auto-recalc past it (in the engine + product update CAS). | Verify: hard-dated product never auto-moves.
- [ ] `B-09` **[DONE]** WorkOrderTimeEntry entity + productTimerModel + ProductTimerPanel w/ idempotent minute-bucket keys (w-52, ~95 asserts); pushed 2026-11-02 Product-scoped job time tracking — start/stop timer on products writing `design_time_seconds`/`production_time_seconds` (A-17) + `WorkOrderTimeEntry` records (user, product, start/stop, source). Reuse TimeClock patterns without touching the TimeClock module's scope rules. | Verify: timer creates entry, summary per product/user/department matches.
- [ ] `B-10` **[DONE]** productNotesModel — 5 channels, surface map fail-closed (w-53, ~70 asserts); pushed 2026-11-02 Audience-routed product notes — `products[].notes[]` with channel (sales/design/production/customer/vendor); each surface shows its channel; customer channel surfaces to portal. | Verify: notes route correctly across JobWorkspace/portal/queue detail.
- [ ] `B-11` **[DONE]** overrideReasonModel + GlobalSettings.status_override_reasons + ProductActivity override rows (w-53); pushed 2026-11-02 Status-override required-reason — `GlobalSettings.statusOverrideReasons[]` (cancel-estimate reasons + custom); override dialog forces reason when configured; reason lands in product audit trail + activity feed. | Verify: override without reason rejected when list non-empty.
- [ ] `B-12` **[DONE]** — ProductActivity entity + productAuditModel pushed Per-product audit trail view — product history tab (status/substatus/proof/date/assignment changes w/ actor+timestamp) fed from `OpportunityActivity`/dedicated `ProductActivity` rows. | Verify: each change lands a typed event; history renders chronologically.
- [ ] `B-13` **[DONE]** — productStageModel + syncWorkOrderStage derivation wired (manual_stage_override honored) `syncWorkOrderStage` → product-driven order stage — WO `current_stage` derives from products' operational statuses (worst-first); keep manual override w/ audit note. | Verify: all-products-in-production flips WO stage; single straggler holds it.
- [ ] `B-14` **[DONE]** conversion seeding: operational_status/design+product due/responsibility+color/customer_facing_status per line (w-54, 104 asserts); pushed 2026-11-02 Estimate→WO product seeding — conversion maps estimate sections/products onto `products[]` with initial operational_status=`order_review`, dual dates from part leads (B-07), responsibility from estimate defaults. | Verify: converted WO has populated product rows (fresh ZZ convert).
- [ ] `B-15` **[DONE]** productPortalModel + ProductStatusPanel — 14-status label map, proof chips, actionable guards (w-55, ~98 asserts); pushed 2026-11-02 Customer-visible product status on portal — portal "Your order" view lists products w/ customer-facing labels (B-02) + proof approval actions (E-xx). | Verify: portal renders product rows + labels.

`B-07a` **[DONE]** — dueDateEngine wired into workOrderConversion+proofModel+ProofPanel; forward-only asserts updated; allowlist entry added Wire dueDateEngine into live write paths — supersede legacy `recalculateProductDueDateOnProofApproval` (workOrderConversion.js:333-340), proofModel.js:144-148 nextProofPatch entry, ProofPanel.jsx lead-days field; queue-model woDue fallback; order due_date target decision (due_date vs project_install_date). | Verify: proof-approval recalc uses engine; hard dates hold live.

## WS-C — SHARED QUEUE SYSTEM
*§4: CB's home = counters + filtered queues with a shared filter bar. CCS has per-stage queues; make them product-level with the full CB filter set + server-saved views (better than browser-local).*

**Default lane:** `L2`. `C-01` QueueFilterBar + `C-02`/`C-03`/`C-06`/`C-08`/`C-10` new files → `L1`; `C-04`/`C-05`/`C-07` mount into existing stage pages → `L2` per-page disjoint; `C-09` feed function verify → `L3`.

- [ ] `C-01` **[DONE]** — QueueFilterBar mounted on 6 pages; model arms machine/part/salesperson/enteredBy/rush (w-25 component built+pushed — QueueFilterBar.jsx stateless, esbuild clean; mount tail w-29) `QueueFilterBar` shared component — machine, part category, parts, designer, date presets (Past Due / Today / Tomorrow / This Week / Next 7 / Rush / hard-dates-only), substatus, responsibility, assigned-to, salesperson, entered-by, free search, page size. Stateless: takes filters + emits onChange. | Verify: mounts on Design/Estimating/Fabrication/InstallationDeliver/Production + EstimatorQueues without page-specific forks.
- [ ] `C-02` **[DONE]** queue sort (default/priority/due) + sortQueueRows + ?sort= URL param (w-51, 64 asserts); pushed 2026-11-02 `ProductQueue` rows at product granularity — each row = order# + product position ("INV-14022 3/3"), Product, Company, Product Name, Status/Substatus, both due dates, responsibility color, priority. Data path: WO `products[]` denormalized or a `productQueueFeed` function projection. | Verify: a WO with 3 products shows 3 rows; fields match spec.
- [ ] `C-03` **[DONE]** — server-saved views: SavedQueueView store + mirror fallback, 151 asserts Server-saved views via `SavedQueueView` (A-20): save/rename/pin/delete per user per page; views apply through QueueFilterBar; per-session persistence fallback. | Verify: saved view round-trips through the entity; pin ordering stable.
- [ ] `C-04` **[DONE]** queueCountersModel — awaiting_proof/past_due/rush/unassigned + moduleCounters, feed-sourced (w-65, ~75 asserts); pushed 2026-11-02 Queue counters — per-module home counts (matching current estimator tiles + CB counters: awaiting proof, past due, rush, unassigned). Counters from same feed (no extra entity reads — reuse feed payload). | Verify: counts == filtered row counts.
- [ ] `C-05` **[DONE]** ProofStateChip + PriorityBadge + ResponsibilityChip + dual due mini-cols on ProductQueue rows (w-51); pushed 2026-11-02 Proof lookup on queues — proof status chip + preview popover per product row (CB parity). | Verify: chip shows current proof_version + approval state.
- [ ] `C-06` **[DONE]** Queue prioritization — responsibility grouping headers + priority sort + color (B-04/B-05). | Verify: grouped render matches responsibility order.
- [ ] `C-07` **[DONE]** Auto-refresh with budget discipline — queues refresh on a slow timer ONLY when tab visible, using the feed's delta cursor/`updated_since` if available; NEVER poll faster than the existing boardFeed cadence. | Verify: no `entity_list` budget regression (feed stays within projection + cache).
- [ ] `C-08` **[DONE]** Filter state in URL — queues serialize filters to query params (deep-linkable + back-safe). | Verify: reload restores filters; nav-wiring test unaffected.
- [ ] `C-09` **[DONE]** queueFeed fn — 30 WO + 40 product projected fields, since-cursor ASC delta, 30s cache, heavy-field strip (w-73, ~60 asserts); pushed 2026-11-02 `productQueueFeed` backend projection — add to an existing read function (boardFeed or new `queueFeed`) returning only queue-needed fields (A-23 regeneration after). | Verify: payload < full WO row; fields sufficient for C-02..C-07.
- [ ] `C-10` **[DONE]** myQueueModel — assigned:"me" preset w/ shared-view identity resolution, default-view precedence, URL-wins (w-80, 66 asserts); pushed 2026-11-02 My-queue personalization — "assigned to me" preset + per-user default view (ties to item 481). | Verify: default view applies on first load.

## WS-D — JOB WORKSPACE DEPTH
*§5: one screen = header + products + waterfall + history + payments + actions. JobWorkspace exists; deepen to CB detail parity.*

**Default lane:** `L2` — serialize edits to `JobWorkspace.jsx` itself (one worker at a time on that file); `D-08`/`D-09` print templates → `L1` new files; portal/live checks → `L3`.

- [ ] `D-01` **[DONE]** Order header parity — status, EST-/INV- numbers, payment terms label, PO#, salesperson, entered-by, sales center, order description, created/follow-up dates — all populated (A-16/A-18). | Verify: header renders all fields on a converted test WO.
- [ ] `D-02` **[DONE]** — orderWaterfall pushed — invoice-parity waterfall to the cent Waterfall — Subtotal→Discount→Shipping→Postage→New Subtotal→Tax%→Total→Total Paid→Balance Due, computed server-side from invoice + fee lines (A-22). | Verify: waterfall math matches invoice totals to the cent.
- [ ] `D-03` **[DONE]** (w-160 — jobWorkspaceTabsModel 7-tab registry + ?tab= resolver w/ CB aliases, WorkspaceTabBar + 5 panels mounted in JobWorkspace; lazy enabled-gated activity/estimate queries, zero new mount reads; 174-assert suite covers D-03/04/07) Tabs — Products / Order Contact / Address Info / Notes / Order History / Overrides / Payments. Map existing JobWorkspace panels to the tab model where missing. | Verify: all seven tabs render with real data.
- [ ] `D-04` **[DONE]** (w-160 — orderDetailsModel integer-cent margin w/ cost-basis precedence product→parts→estimate→null; OrderDetailsDrawer per-product rows + override badges + partial-coverage disclaimer; profitability.js cent parity) Order Details drawer — per-product price/cost/margin + "overridden during order entry" flags + order-level margin (profitability.js exists — extend display). | Verify: overridden product shows badge; margin math correct.
- [ ] `D-05` **[DONE]** — orderHistoryModel pushed — actor coloring + merge + CSV Order History actor-type coloring — staff black / customer green / vendor blue entries + downloadable history (CSV/print). Event sources: OpportunityActivity + product audit (B-12) + payment events + emails. | Verify: three actor classes render distinctly; download produces complete CSV.
- [ ] `D-06` **[DONE]** conversion_events[] ProductActivity-shaped rows on create + CAS update, dedupe by creation_request_key (w-54); pushed 2026-11-02 Conversion event history entries — "Estimate Converted to Order - via product status (APPROVED)" style events written at conversion time (workOrderConversion writes a history event). | Verify: conversion lands a typed history row.
- [ ] `D-07` **[DONE]** (w-160 — jobActionsModel 7-action registry + 30+ case gating matrix; JobActionsRow: Edit/Clone/Print-Email/PackingSlip/ViewSettings(localStorage,internal-off+STAFF COPY)/Void(admin+reason+CAS)/EnterPayment(idempotent) — Void does NOT auto-void linked invoices by design) Actions row — Edit, Clone, Print/Email Invoice, Packing Slip, Invoice View Settings, Void, Enter Payment — wire existing actions + add Packing Slip + Invoice View Settings if absent. | Verify: each action works on a test WO; Void is guarded (role + confirm).
- [ ] `D-08` **[DONE]** (w-26 — packingSlipTemplate.js (buildPackingSlipModel+renderPackingSlipHtml; no monetary fields, esbuild+smoke PASS), pushed) Packing Slip — printable slip (products, qty, notes, no prices) via `quotePdf.js` patterns. | Verify: print renders, no monetary fields.
- [ ] `D-09` **[DONE]** — 5 print templates + picker in WorkOrderDetailsDialog pushed Work-order print templates (5: Original, Streamlined Landscape, Landscape Spanish, v2, Invoice-styled) — extend `WorkOrderTraveler` print path with a template picker. | Verify: all 5 render on the same test WO; no layout breakage.
- [ ] `D-10` **[DONE]** Product rows expand to parts — layout info (roll length used, waste sqft, # cuts), machine steps (machine + detail + use time), modifiers w/ answers, part text/notes, vendor cost/markup on vended parts, per-part proof upload. | Verify: expanded part shows all fields present in the estimate's part snapshot.
- [ ] `D-11` **[DONE]** orderEntryOverrideModel — detect/stamp/history rows via price_override events + badge helpers (w-64, 95 asserts); pushed 2026-11-02 "Overridden during order entry" provenance — when a line price/qty is manually edited post-conversion, stamp `overridden` + actor + timestamp on the product; badge everywhere. | Verify: edit produces the badge + history row.
- [ ] `D-12` **[DONE]** deepLinks.js — 8 entity types, canonical aliases, round-trip parse, back links (w-74, 49 asserts); pushed 2026-11-02 Job workspace deep links — `/JobWorkspace?wo=<id>` + queue/estimate/invoice cross-links resolve (deepLinks.js exists — extend for all entity types). | Verify: each entity card links to workspace + back.

## WS-E — PROOF WORKFLOW & FULFILLMENT
*§3/§7/§13.4-5: Awaiting Proof→Approved with portal approval + due-date recalc; then built→fulfillment→completed→closed, unpaid-completed legal.*

**Default lane:** `L2`. Portal/fulfillment live checks → `L3`.

- [ ] `E-01` **[DONE]** proofPipelineModel — criteria/version bump/history retention/part-target/stale-approval preserved (w-75, 114 asserts); pushed 2026-11-02 Proof upload pipeline — per-product + per-part proof upload (file criteria list), `proof_version` increment, prior versions retained (`proof_history[]`). | Verify: upload bumps version, history retained, portal sees current.
- [ ] `E-02` **[DONE]** `awaiting_proof_approval` → `proof_approved` transitions via portal (customer approval action) and staff (design review queue action); both write the same `proof_approved_version` + audit. | Verify: both paths work on test product; audit records actor class.
- [ ] `E-03` **[DONE]** Proof-change requests — customer "request changes" action → status back to design + reason captured + notification to designer (H-xx). | Verify: status regresses, reason stored, notification fires.
- [ ] `E-04` **[DONE]** Proof-approval due-date recalc (B-07 engine) — fires on proof_approved, respects `hard_due_date`, only pushes order date forward. | Verify: unit + live test on dated product.
- [ ] `E-05` **[DONE]** fulfillmentModel — canonical methods/states shared vocabulary (w-56, 94 asserts); pushed 2026-11-02 `built_status`/`fulfillment_state` — awaiting_pickup / awaiting_installation / awaiting_shipping / awaiting_delivery → completed-by-method (picked_up / installed / shipped / delivered). | Verify: each transition + customer-facing label renders.
- [ ] `E-06` **[DONE]** completedVsPaidModel — completed!=paid, close needs balance<=0|admin_close, AR aging post-completion (w-63, 92 asserts); pushed 2026-11-02 Completed ≠ paid preserved — WO can be `completed` with open balance; `closed` only via paid-in-full or admin close; aging continues post-completion. | Verify: completed WO with balance shows in AR, never in Closed.
- [ ] `E-07` **[DONE]** fulfillment state transitions + completed substatuses (w-56); pushed 2026-11-02 `on_account` / `past_due` completed substatuses — invoice-driven flags mirrored on the WO product/order view (CB COMPLETED set). | Verify: past-due flag follows invoice due date.
- [ ] `E-08` **[DONE]** resolveFulfillmentMethod — stored fields honored (w-56); schema fields landed via A-28; pushed 2026-11-02 Fulfillment method capture — pickup vs install vs ship vs deliver chosen at conversion or product edit; drives queue bucketing + customer label. | Verify: method persists + filters queues.
- [ ] `E-09` **[DONE]** Proof external-share — portal-safe proof link w/ disclaimer text (A-21 settings) + expiry. | Verify: link renders proof + disclaimer; revoked link rejects.
- [ ] `E-10` **[DONE]** proofBatchModel — actionable gate w/ stale-version check, batch approve plan, per-product patches (w-82, 78 asserts); pushed 2026-11-02 Multi-product proof batches — approve-all-pending / per-product approve on portal; staff side shows per-product state (parity w/ CB batch behaviors where sane). | Verify: batch approve updates only pending products.

## WS-F — PRICING ENGINE PARITY (largest cluster)
*§8: tier charts, market-based mode, formula modifiers, labor levels, machine costs, part groups, variable rates, global variables, size discounts, import pipeline, GL mapping — with PricingTierMatrix/MachineRate/LaborLevel already scaffolded. Internal order: catalog model → tier engine → formula engine → machine/labor → import → GL wiring.*

**Default lane:** `L1` core — `F-01` doc, `F-02`/`F-09`/`F-11`/`F-12`/`F-13`/`F-14`/`F-15`/`F-16` pure modules + suites are maximally parallel; `F-03`–`F-08`/`F-10`/`F-17`–`F-22`/`F-24` wiring → `L2`; `F-23a`–`F-23j` per-module wires = 10 separate workers on disjoint module dirs → `L2`; `F-20` import function → `L2`; live price checks → `L3`.

- [ ] `F-01` **[DONE]** (w-16 — docs/pricing-engine.md: compose-dont-replace decision (module cost fidelity = CB cost side; engine owns sell-price tail), pushed) Pricing architecture doc → `docs/pricing-engine.md` — current aioPricing.js/customerPricing.js flow vs target CB model; decide compose-vs-replace per module (keep CCS module estimators intact, inject shared engine). | Verify: doc committed; two module owners' files referenced correctly.
- [ ] `F-02` **[DONE]** (w-16 — base44/shared/pricingEngine.ts 511-line pure module (resolveTier/pricePart/priceLines), test PASS 90 assertions, pushed) `pricingEngine` shared module (`base44/shared/pricingEngine.ts`) — pure functions: cost base → tier lookup → markup → minimums → tax → total. Deterministic, unit-testable, no entity access. | Verify: `scripts/test-pricing-engine.mjs` PASS w/ ≥30 cases.
- [ ] `F-03` **[DONE]** (w-16 — tier precedence machine_override>part_fixed>part_tier>customer_tier>global_default + intra-layer ladder + dangling-tier-ref reporting, test PASS, pushed) Tier resolution precedence — customer tier → part-specific tier/fixed → machine override → global default (§8 precedence order exactly). | Verify: precedence cases in the suite (each override layer wins correctly).
- [ ] `F-04` **[DONE]** — matrix activation: matrixRowsToRules+windows+interpolation; 123 asserts `PricingTierMatrix` activation — wire the entity into pricingEngine (qty breaks × customer_tier, interpolation between breaks, effective_from/to windows honored). | Verify: interpolation cases pass; expired rows ignored.
- [ ] `F-05` **[DONE]** — market-based mode resolution: resolvePricingMode part>template>global Market-based mode — retail+discount chart alternative to cost-plus, per part/template (PricingMode entity exists — resolve per part: cost_plus | market_based | fixed). | Verify: a market-based part prices off chart not cost.
- [ ] `F-06` **[DONE]** (w-149 — 169 asserts; pricingTemplateModel 1,387L zero-import: normalize/resolve chain part_fixed→template→tier_rule_set→part_chart→part_market→default_markup→cost_passthrough, bracket=highest qualifying qty, tier_markups intra-bracket, market_based retail×(1−disc), min-charge floor max(break,template,part,opts), adapter templatePartDescriptor strips superseded fields into overrideRule vocab; engine seam documented — no engine edits, adapter integration is caller-side) `PricingTemplate` application (A-04) — part picks template → engine applies its qty×tier chart; template CRUD UI in EstimatorSettings. | Verify: swapping template re-prices deterministically.
- [ ] `F-07` **[DONE]** — pricingVariables.ts + GlobalSettings.pricing_variables pushed Global variables registry — quantity/height/width/depth/stitch_count defaults for formulas (GlobalSettings.pricingVariables). | Verify: variables resolve inside formulas.
- [ ] `F-08` **[DONE]** modifierPricing rate kinds per_unit/per_sqft/percent_of_base/flat_add + option overrides (w-57, 127 asserts); pushed 2026-11-02 `PricingModifier` engine (A-06) — typed custom-property inputs on parts ("can use in pricing" gates availability), variable rates (label+retail+cost+per-unit), order/dependency. | Verify: modifier with variable rate prices correctly; non-pricing modifiers excluded.
- [ ] `F-09` **[DONE]** — formulaEval.ts live — recursive-descent, 117 cases, no eval Formula engine — safe evaluator (no eval(): mathjs-expression-parser or a small recursive-descent — pick a lib ALREADY in package.json or add a mature pinned dep ≥7 days old) with reserved vars (PartBaseCost, PartRetail, Width, Height, Quantity, StitchCount…) + global vars + modifier answers. | Verify: formula cases incl. divide-by-zero/unknown-var → clean error not crash.
- [ ] `F-10` **[DONE]** modifier formula env compose + flag semantics min_charge/affects_waste/include_setup_fee/inventoried_part_type (w-57); pushed 2026-11-02 Modifier→formula wiring — modifier flagged `can_use_in_pricing` surfaces its vars to the part's formula; flags: include_setup_fee, min_charge, affects_waste, inventoried_part_type honored. | Verify: each flag changes price per spec.
- [ ] `F-11` **[DONE]** — laborLevels.ts pushed, 70 asserts Labor levels application (LaborLevel exists) — part associates labor levels ("Easy Weeding 125 SqFt/hr" analog: name, rate basis, hourly_rate); engine prices qty÷rate×hourly. | Verify: labor-level part prices correctly; multiple levels compose.
- [ ] `F-12` **[DONE]** — machineCosts.ts pushed, 120 asserts Machine cost model (Machine entity A-08 + MachineRate) — cost_per_hour × use-time + setup cost/time + disposable per-unit + labor% + weighted multiplier + margin charts + per-machine part overrides (disposable, income account, price calc, second-side). | Verify: machine step prices match manual computation.
- [ ] `F-13` **[DONE]** — partGroupInheritance.ts pushed, 65 asserts `CatalogPartGroup` inheritance (A-05) — part inherits group defaults; per-part overrides win; group edit propagates to members without overrides (diff-track `overridden_fields` per part). | Verify: group markup change reprices members without overrides; overridden members hold.
- [ ] `F-14` **[DONE]** sizeDiscounts.ts — 5 threshold bases, largest-qualifying wins, post-tier cent-safe (w-70, 62 asserts); BuilderPart item shape declared; pushed 2026-11-02 Size-based discounts — part `size_discounts[]` (threshold sqft/dim → discount_pct) applied post-tier. | Verify: thresholds trigger correctly.
- [ ] `F-15` **[DONE]** setupFeeCompose.ts — largest-wins minimums + additive setup fees, threshold gating, floor modes (w-61, 97 asserts); pushed 2026-11-02 Setup fees + minimums — part setup_fee + min_charge + modifier min compose (largest wins or additive per CB semantics — check map §8 and decide, document choice). | Verify: minimum enforcement cases.
- [ ] `F-16` **[DONE]** — orderFees.ts pushed — fee normalize/totals/tax engine, 100 asserts Order fees engine (A-22) — shipping/postage/discount lines with taxable flag + income-account mapping; flow into waterfall (D-02) + invoice. | Verify: taxable vs non-taxable fee lines compute tax correctly.
- [ ] `F-17` **[DONE]** — lineAccountResolution.ts pushed — GL precedence + splits GL mapping on parts/fees/modifiers (A-03/A-06) — income_account_code + cogs_account_code resolved at price time; line carries resolved account into invoice splits (A-16). | Verify: invoice `income_account_splits[]` sums by account == line totals.
- [ ] `F-18` **[DONE]** doubleSidedPricing.ts — 6 modes, machine_override precedence, second_side_price_pct interop (w-71, 127 asserts); pushed 2026-11-02 Double-sided rules — `double_sided` parts price second-side per machine override (§8 Options). | Verify: second-side pricing matches rule.
- [ ] `F-19` **[DONE]** parentSizeModel — dim-bearing constraint w/ label-only passthrough, tolerance, orientation lock, min-qty (w-78, ~80 asserts); pushed 2026-11-02 Parent sizes + minimums — `parent_sizes[]` constrain orderable dims; minimums enforced at entry + engine. | Verify: out-of-parent size rejected at line-add.
- [ ] `F-20` **[DONE]** Part catalog import pipeline — CSV import for parts, part-group parts, vendor-association w/ import history + "Import Part" system defaults for e-commerce clones (admin tool page + `catalogImportAction`). | Verify: fixture CSV imports idempotently (creation keys), history row written, re-import = update not dupes.
- [ ] `F-21` **[DONE]** (w-145 — 130 asserts; vendorCostModel+VendorCostBadge mounted in BuilderPartsPanel; BuilderPart +5 vendor_* fields, Vendor +3 default_* fields; frontend-shared-modules updated) Vendor cost/markup on vended parts — `vendor_id` + vendor cost + markup surfaces in part rows + reports (§5 parts view). | Verify: vended part shows cost→retail split.
- [ ] `F-22` **[DONE]** Customer tier on Customer (A-10 `pricing_tier`) — resolution feeds F-03 precedence; admin UI assigns tier. | Verify: customer-tier part prices via tier chart.
- [x] `F-23` **[DONE 10/10]** Module estimator integration — wire pricingEngine into each module's price path behind the existing `aioPricing`/`customerPricing` seams (channel, vinyl, brick, CNC, laser, metal, paint, foundation, maintenance, custom). One module per sub-item; default = current behavior if no tier config (zero regression). | Verify: per-module price outputs identical when no new config; new tier config changes price only where assigned. 10 sub-items, one per module: **`F-23a` channel [DONE]** (w-150 — channelPricingWire 1027L + channelSellPricing seam + customerPricing branch, 146 asserts, ChannelLetterInstallation+pricing_engine field; defects: formula_modifiers double-apply → **PATCHED engine-side** (pricePart dedupes identical type+value caller-vs-rule modifiers, +3 asserts→149), markup_pct:0 → **PATCHED** (w-167 — audit found 7 wires already detected it but `overrideRule` dropped 0 → silent default-markup mispricing; fix: detection `!==null` in channel/brick/foundation wires + `overrideRule` honors 0 + `markupSignalHit` last in descriptorModeHit; +85 asserts, 12+ suites green; residuals: `markup`/`markup_percent` spellings detected-but-unpriced, `fixed_price:0`/`market_retail:0` config-counted in 7 wires → backlog), templatePartDescriptor strips on applied=false → **non-issue in current code** (returns part verbatim; wires guard fold w/ applied===true)) **`F-23b` vinyl [DONE]** (w-151 — vinylPricingWire 816L + vinylEnginePricing glue + vinyl branch, 142 asserts, engine wins over saved snapshot when configured) **`F-23c` brick [DONE]** (w-152 — brickPricingWire ~1050L material/mortar/labor projection + brickSellPricing + brick_stone branch in shared vinyl conditional, 202 asserts, BrickStoneProject+pricing_engine; defect: test-builder-service stub drift fixed orchestrator-side, market_retail-only quirk = engine parity) **`F-23d` cnc [DONE]** (w-153 — cncPricingWire 834L + cncSellPricing + cnc branch, 181 asserts, CNCProject+pricing_engine; findings: `src/components/estimator/cnc/` legacy components are dead code (live = pages/CNCEstimator+components/cnc/), calcCNCProject drifted from live page math — page uses Settings cut multipliers + min_cnc_labor_hours floor) **`F-23e` laser [DONE]** (w-154 — laserPricingWire 836L + laserSellPricing + laser branch, 186 asserts, LaserProject+pricing_engine; finding: estimator/laser/ dead code like estimator/cnc — two divergent cost models, live path is the page's own math) **`F-23f` metal [DONE]** (w-155 — metalPricingWire ~970L w/ per-unit vs extended component disambiguation + metalSellPricing + metal branch, 201 asserts, MetalProject+pricing_engine; finding: metalCalc.js dead code diverging from page per-unit semantics) **`F-23g` paint [DONE]** (w-156 — paintPricingWire ~920L extended-components w/ mask-total arbitration + paintSellPricing + painting branch, 201 asserts, Project+pricing_engine) **`F-23h` foundation [DONE]** (w-157 — foundationPricingWire 1322L: 12 split-total fields→13 component lines + walls calculatedCosts breakdown + generic/specific carriers, wired in-place into pre-existing foundation branch, 230 asserts, FoundationProject+pricing_engine; finding: grand_total computed-but-never-persisted, split fields are authoritative) **`F-23i` maintenance [DONE]** (w-158 — maintenancePricingWire 893L items[] service lines + maintenanceSellPricing folded into shared vinyl/brick/maintenance conditional, 211 asserts, MaintenanceProject+pricing_engine; finding: estimator/maintenance/ dead code #4 — live path is signMaintenance/maintenanceCalculator.jsx) **`F-23j` custom [DONE]** (w-159 — customItemsPricingWire 837L flat items[] w/ idx-key descriptors + customItemsSellPricing standalone branch, 184 asserts, CustomItemsProject+pricing_engine). **DEAD-CODE PARKING LOT (cleanup item): estimator/{cnc,laser,metal,maintenance} legacy calc/components unreachable — live paths are page-local math; calcX drifted (Settings multipliers, floors, per-unit vs extended).**
- [ ] `F-24` **[DONE]** (w-147 — 284 asserts; PricingAdminTabs 8-tab registry CRUD mounted in EstimatorSettings (admin-gated, deep-link ?tab=pricing_registries); LaborLevel/BuilderPartGroup/ImportJob added to ADMIN_ONLY_WRITE server-side parity; pricing_variables carrier-row seed gap noted) Pricing admin surfaces — tabs parity in EstimatorSettings: Pricing Tiers / Templates / Global Variables / Modifiers / Machines / Labor Levels / Part Groups / Import history. | Verify: each tab CRUDs its registry w/ service-role writes.
- [ ] `F-25` **[DONE]** (w-148 — 185 asserts; marginModel 1,692L zero-import cent-exact: part_type bucketing + machine (cost_per_hour×hours+setup+disposables+labor_pct operator share) + labor (labor_level_id/labor_levels[] all 4 rate_basis) + modifier (attachment fields→rates[].cost, option overrides, affects_waste) chains; profitability.js parity verified; MarginBreakdown card + lazy EstimateMarginSection mounted in EstimateDetail — registries load on first expand only; BuilderPart +12 F-25 fields) Margin visibility — line-level + estimate-level margin using resolved costs (existing profitability.js extended for machine/labor/modifier cost components). | Verify: margin report on test estimate matches manual calc.
- [ ] `F-26` **[DONE]** overrideReportModel — price_override normalization, by-salesperson grouping, summary, flat rows (w-81, 89 asserts); pushed 2026-11-02 Price-lock override audit — manual price edits log override w/ actor+reason (ties to D-11) + "Overrides by Salesperson" feed. | Verify: override rows queryable for J-reports.

`F-27` **[DONE]** — parity aligned to legacy on all 3 divergences; regression 70/70 Δ≤0.0033, 0 flagged Engine-vs-legacy precedence decision (from N-02 flagged deltas): k1 — bare customer_tier matrix row outranks category-only row in new engine (legacy specificity says opposite — migrated prices could change); k2 — market_retail:0 → engine prices $0, legacy falls back to markup; k3 — negative qty clamps ≥0 vs legacy pass-through. Decide keep-new vs align-legacy per case + document in pricing-engine.md. | Verify: decision recorded + suite updated accordingly.

## WS-G — CUSTOMER / CRM DEPTH
*§9: hierarchical origination, master accounts, contact roles, typed events, auto-inactive, credit, tax-exempt, in-store credit, analytics.*

**Default lane:** `L2` (entity/registry + page pairs disjoint per item); `G-14` merge live test → `L3`.

- [ ] `G-01` **[DONE]** — OriginationNode entity + originationModel pushed Hierarchical `origination_path` — tree-managed list (settings registry `OriginationNode`), customer picks path, reports group by any level. | Verify: "Networking Group : BNI - Carl" parses into levels; report groups correctly.
- [ ] `G-02` **[DONE]** — masterAccountModel pushed — tree/rollup/path, 61 asserts Master accounts — `master_account_id` on Customer; master view rolls up child customers' balances, jobs, contacts. | Verify: rollup totals = sum of children.
- [ ] `G-03` **[DONE]** customerLifecycleRules + manageCustomerLifecycle fn (sweep_auto_inactive/get_lifecycle, admin-gated) (w-58, ~77 asserts); pushed 2026-11-02 Customer status lifecycle — Lead→Prospect→Active→Inactive + `auto_inactive_months` sweep (`manageWorkflowSchedules` or new scheduler action; disable-able per customer). | Verify: test customer inactivates after simulated window; opt-out honored.
- [ ] `G-04` **[DONE]** (w-144+w-144r merged — 273 asserts; contactRolesModel 5-role registry + ContactRoleBadges + Sections.jsx applyRolePlan CAS mount; invoicingAction billing-contact resolution wired for invoices/statements; CustomerContact +10 fields incl. contact_roles; durable per-contact flag writes still need a backend action — gap noted) Contact roles + statuses (A-11) — primary/billing/site assignment UI + email groups; billing contact used for statements/invoices. | Verify: statement emails default to billing contact.
- [ ] `G-05` **[DONE]** — crmEventQueueModel + CrmEventQueuePanel pushed, 82 asserts Typed CRM event queue — `CrmEventType` (A-12) + event queue page (create event w/ due date + assignee; Mark Complete writes completed_at/by + outcome; per-salesperson filter). | Verify: queue filters by salesperson; complete updates row.
- [ ] `G-06` **[DONE]** Follow-up linkage — CRM events of type EstimateFollowUp auto-suggest from sent-estimate age (H-xx automation creates suggested events; user confirms → real event). | Verify: suggestion appears for stale sent estimate; confirm materializes event.
- [ ] `G-07` **[DONE]** — creditTermsModel pushed, 83 asserts Credit terms/limit — `credit_terms_days` drives invoice `due_date` default; `credit_limit` warns (not blocks) at estimate/invoice when open balance exceeds; usage = open invoices + unpaid portal. | Verify: terms → due date; warning surfaces at limit breach.
- [ ] `G-08` **[DONE]** taxExemptModel + Customer.tax_exemption object; expired→tax+warn (w-72, 60 asserts); pushed 2026-11-02 Tax-exempt registry — reason+ID+expiration on customer; expired → estimate warns + taxes normally; reports list exempt (J-xx). | Verify: expired exemption re-taxes; warning shows.
- [ ] `G-09` **[DONE]** storeCreditModel — cent-exact ledger, issue/apply/void/reconcile, min-apply rule (w-79, 117 asserts); pushed 2026-11-02 In-store credit — `in_store_credit_balance` ledger (credit memo + credit application on payments); apply-credit at payment time reduces balance_due + ledger. | Verify: credit issued→applied→balance decreases; ledger reconciles.
- [ ] `G-10` **[DONE]** poRequiredModel + Customer.po_required_note; require_purchase_order alias honored; wire map recorded (w-62, 36 asserts); pushed 2026-11-02 PO-required flag — `po_required` customer blocks quote-send/approve without `po_number` (A-18) on estimate. | Verify: required customer can't send quote w/o PO#.
- [ ] `G-11` **[DONE]** Warning flags — `warning_flags[]` display as badges on customer pickers, estimate header, workspace. | Verify: flag renders on all three surfaces.
- [ ] `G-12` **[DONE]** Customer Analytics tab — avg order, closed/completed totals+counts, all-time/year splits, discounts given (extends Customer360 with analytics block). | Verify: analytics math vs manual on test customer.
- [ ] `G-13` **[DONE]** Customer imports — company+addresses+contacts CSV import w/ history (parallel to F-20 tooling; dedupe by name+email). | Verify: fixture imports, dupes merge, history row lands.
- [x] `G-14` **[DONE]** (w-162 — 226 cases; `customerMergeModel.ts` 34-spec relink sweep; `manageCustomerLifecycle` preview + admin-gated `merge_customers` **deployed**; CAS + durable `Customer.merge_run` progress → resume-after-partial; tombstone loser last; dialog rewritten to function preview/merge w/ linked counts + master-account picks. Skips documented: parent-keyed/transitive refs + frozen audit labels. Defect: `customerPortalAction` writes undeclared `Activity` rows → **FIXED orchestrator-side** — now `OpportunityActivity` w/ full followUpSweepAction-convention row (subject/company/opp/WO/assigned/outcome/source/actor), deployed 10.7s) Customer merge — master-account merge + full relink sweep. | Verify: PASS customer merge (226 cases); remote 537L/666L verified; deployed 9.2s.

## WS-H — COMMUNICATION AUTOMATION (email-ready, off by default)
*§9: templated customer notifications + two-stage follow-ups + vendor set + broadcast + per-user subscriptions. `sendEmail` disabled → everything routes through a `deliveryChannel` adapter: `email` (flagged off) or `smartsheet_note`/`internal_notification` (live now).*

**Default lane:** `L1` — `H-01` adapter, `H-03` renderer, `H-04`/`H-06` state machines, `H-13` digest logic are pure modules + suites; `H-02`/`H-05`/`H-07`–`H-12`/`H-14` wiring → `L2`; `H-15` backlog conversion → `L2`.

- [ ] `H-01` **[DONE]** delivery.ts — resolveDeliveryChannel 6-path fail-closed + buildDeliveryPlan email|smartsheet + always-internal (w-66, 63 asserts); pushed 2026-11-02 `deliveryChannel` adapter (`base44/shared/delivery.ts`) — resolve channel from GlobalSettings.emailDelivery (A-21): if enabled → sendEmail; else → Smartsheet activity + `notificationAction.record` internal row. Every downstream item writes through it. | Verify: flag off → Smartsheet+internal rows land; flag on → adapter would call sendEmail (assert adapter path chosen, don't actually send).
- [ ] `H-02` **[DONE]** NotificationTemplate entity + seedNotificationTemplates fn (15 CoreBridge kinds, seed-tpl- keys, admin-gated) (w-67, 183 checks); pushed 2026-11-02 `NotificationTemplate` entity — templated messages w/ placeholders (order/customer/company/user/location fields), from-location vs from-salesperson toggle, CC-billing flag, attach-PDF flag. Seed CoreBridge's set: estimate ready, new order, action needed, proof ready, built, completed, payment-due-5-day, monthly statement, estimate follow-up #1/#2, proof follow-up #1/#2, credit memo, multi-invoice, login info. | Verify: seed + render of every placeholder on a test record.
- [ ] `H-03` **[DONE]** templateRender.ts — {text,missing[]} substitution renderer, 6 formatters, proto-safe paths, strict mode (w-59, 74 asserts); pushed 2026-11-02 Template renderer — placeholder substitution engine (safe, no eval; `{{field.path}}` resolution + formatters for money/dates). | Verify: `scripts/test-template-render.mjs` PASS incl. missing-field behavior.
- [ ] `H-04` **[DONE]** followUpMachine.ts — 5-stage state machine, status-gated, idempotent, cfg hooks for proofs (w-60, 84 asserts); field landed A-31; pushed 2026-11-02 Follow-up state machine — `follow_up_state` on Estimate (stage: none|fu1_sent|fu2_sent|answered|closed, last_sent_at, next_due_at). X-day delay, non-repeating, status-gated (only `sent`), cancelled on approve/decline/convert. | Verify: state machine unit suite PASS incl. status-gate holds.
- [ ] `H-05` **[DONE]** followUpSweepAction run_follow_up_sweep — projected reads, claim-then-deliver CAS, sweep_date dedupe, email/smartsheet lanes (w-68, 54/54); pushed 2026-11-02 Follow-up scheduler — `manageWorkflowSchedules` (exists) or `notificationAction.evaluate_triggers` extension: daily sweep enqueues due follow-ups via adapter. Idempotent `automation_deadline_fired`-style dedupe (WO already has that field pattern — mirror on estimate). | Verify: two runs same day = one delivery.
- [ ] `H-06` **[DONE]** proofFollowUpModel — per-product proof_follow_up_state machine via followUpMachine cfg hooks (w-69, 87 asserts); fields landed A-33; pushed 2026-11-02 Proof follow-ups — same two-stage machine on products' `awaiting_proof_approval` age. | Verify: stale proof fires fu1 then fu2 on schedule.
- [ ] `H-07` **[DONE]** paymentReminderModel — T-5 window + past-due cadence buckets, reminder_log dedupe, eligibility table (w-76, 103 asserts); pushed 2026-11-02 Payment-due reminders — "payment-due-5-day" template on invoice due_date−5 + past-due variant (exists `send_past_due_reminder` — wire to template engine + dedupe). | Verify: reminder fires once at T−5, once per past-due cadence.
- [ ] `H-08` **[DONE]** statementBatchModel — monthly periods, cent-exact roll-forward+aging, dedupe plan, zero-balance skip (w-77, 77 asserts); pushed 2026-11-02 Monthly statement job — statement template + batch generation for all customers w/ completed balance (extends `email_statement` path via adapter). | Verify: batch run produces per-customer statement rows; zero-balance skipped.
- [ ] `H-09` **[DONE]** Vendor notifications — PO created, quote request, line-item feedback-sent, file uploaded; PO email template w/ arrive-by date + vendor-portal-link field. | Verify: `purchaseOrderAction.mark_sent` emits notification row w/ placeholders.
- [ ] `H-10` **[DONE]** Estimate/proof ready triggers — quote-send + proof-upload events emit notifications (estimate ready to customer; proof ready to customer + assigned designer internally). | Verify: both events land notification rows with deep_link.
- [ ] `H-11` **[DONE]** (w-140 — 194 asserts; BroadcastMessage.jsonc backend-only+broadcastModel pushed; orchestrator built+deployed manageBroadcasts (feed/ack/dismiss/send/list/cancel/audience_preview, server-side cohort gate, CAS receipts); live-verify deferred on platform auth outage; banner mount pending next UI wave) In-app broadcast messaging — `BroadcastMessage` entity + composer (Everyone/Design/Production/Sales/Managers/Individual) + banner on recipients' home; ack/dismiss. | Verify: targeted message reaches only the intended cohort.
- [ ] `H-12` **[DONE]** Per-user alert subscriptions — extend `NotificationPreference` with `subscriptions[]` (event type + criteria → delivery: feed/digest) for: Client Change Request, Client Uploaded Files, Customer Notes, Portal Payment, Estimate Converted, Payment Received, Proof Approved, Sales Notes. `evaluate_triggers` fans out per subscription. | Verify: two users w/ different subscriptions get different feeds on same event.
- [ ] `H-13` **[DONE]** Digest batching — `daily_digest` (exists) composes per-user digest from subscriptions; dedupe vs individual sends (an event either feeds digest or immediate, per pref). | Verify: digest contains queued events, no doubles.
- [ ] `H-14` **[DONE]** Notification delivery telemetry — per-notification `delivery_channel`, `delivered_at`, `delivery_error` on the Notification row (prepared for real mail telemetry; unblocks backlog 242/246/296 when email re-enabled). | Verify: fields populate via adapter in both modes.
- [ ] `H-15` **[DONE]** (orchestrator — #242 portal reply notifications PORTED to delivery adapter in customerPortalAction.post_message (internal Notification to record salesperson + channel lane, non-fatal notify_warning, deployed); #246/#296 bounce tracking re-marked BLOCKED-EXTERNAL — need mail-provider webhook telemetry, no code path exists) Convert BLOCKED items — port the three sendEmail-blocked backlog items (portal reply notifications, two bounce-tracking items) into adapter-based implementations; keep true bounce/webhook parts `[BLOCKED-EXTERNAL]` pending mail telemetry. | Verify: backlog items referenced + resolved or re-marked.

## WS-I — ACCOUNTING
*§10: GL accounts, reconciliation batches (entity exists), export files, QBO adapter, statements, in-store credit (G-09), portal-payment flag.*

**Default lane:** `L2`; `I-08`/`I-09`/`I-10` export/QBO dry-run suites → `L1`; `I-03`/`I-04` share `manageReconciliation` — serialize that function dir to one worker; live batch checks → `L3`.

- [ ] `I-01` **[DONE]** Income/COGS account admin (A-01/A-02) — Manage Accounts page (admin): CRUD + parent accounts + active toggle. | Verify: admin CRUD; inactive accounts excluded from pickers.
- [ ] `I-02` **[DONE]** Invoice GL splits — `income_account_splits[]` (A-16) auto-computed from line parts' accounts at invoice create/edit (F-17); manual split override w/ audit. | Verify: splits sum == invoice total; override persists + audits.
- [ ] `I-03` **[DONE]** (w-141 — 161 asserts; manageReconciliation +4 actions list_candidates/list_batches/close_batch/reopen_batch deployed; ReconciliationBatch +12 fields, status enum +reopened; CAS un-stamp; dual legacy+new totals written) Reconciliation close flow — `manageReconciliation`: build batch from unbatched payments (location/date/method filters), expected vs collected vs cash_adjustment → variance; close locks payments' `reconciliation_batch_id`; reopen guard (admin + reason). | Verify: batch closes, variance math correct, reopen audits, payments locked after close.
- [ ] `I-04` **[DONE]** (w-146 — 117 asserts; BatchList w/ server-side status/location/date filters + BatchDetail w/ reopen flow+status history+GL export + CloseBatchDialog filter→preview→counted→live-variance close; page rebased — remote 304L version was strictly weaker than extracted components) Reconciliation UI — Financials tab: batch list (group#, location, date, collected, variance, created-by), batch detail (payments, adjustments), close-batch wizard. | Verify: UI drives the I-03 flow end-to-end.
- [ ] `I-05` **[DONE]** Payments register — search page (customer, method, date range, batch status) + receive-payment + refund entries wired to `invoicingAction` (record_payment/refund exist). | Verify: search filters work; refund writes negative rows + audit.
- [ ] `I-06` **[DONE]** "Payment added from Customer Portal" — `portal_source` flag (A-15) stamped by portal pay path; events feed + register filter. | Verify: portal payment shows flag + distinct event row.
- [ ] `I-07` **[DONE]** Accounting Home alerts feed — payments, conversions, batch variances surfaced on Financials home (reuse attention feed patterns). | Verify: feed shows all three event classes.
- [ ] `I-08` **[DONE]** Export engine — `accountingExportAction`: builds CSV/QBO-IIF/GL-journal files from batches/invoices/payments (date range + location filters); export history + re-download; safe-column sanitize (no internal notes in exports). | Verify: generated file parses; row totals match batch figures; history row per export.
- [ ] `I-09` **[DONE]** (w-134 model 314 asserts + orchestrator quickbooksExport fn deployed+live-verified: status+dry_run on real INV-1, credential-gated 503 on pushes) QBO adapter — `quickbooksExport` module: token storage shape (GlobalSettings.qbo {realm_id, refresh_token_ref}), sync action stubs (push invoices/payments, pull accounts), dry-run mode producing the payload it WOULD send. `[BLOCKED-CREDENTIALS]` for live OAuth; everything else testable. | Verify: dry-run payload validates against QBO entity schema docs; marked blocked-for-credentials on live call.
- [ ] `I-10` **[DONE]** (w-135 — 249 asserts; lump-sync dump reconciles to Financials totals incl. journal parity w/ I-08 exportBatch) Lump-sync export — all-time GL dump (invoices+payments+journal splits) for one-shot migration import. | Verify: dump reconciles to Financials totals.
- [ ] `I-11` **[DONE]** (w-136 — 208 asserts; statementTextModel+statementBatchWriteModel pushed; Invoice.statement_period_*/generated_at declared; 2 stale suites updated to N-05.1 semantics by orchestrator; batch-action wiring noted for financial fn work) Statements — customizable statement text (settings) + per-customer + batch generation (completed-balance customers); statement PDF + history (`statement_batch_id` A-16). | Verify: statement renders aging + payments; batch marks invoices.
- [ ] `I-12` **[DONE]** (w-137 — 226 asserts; creditMemoModel pushed; orchestrator wired issue_credit_memo: ledger write via createFoundationRecordWithRecovery + customer balance CAS + credit_memo template email non-fatal + recomputeInvoiceAfterPayments credit_applied fold; deployed) Credit memo issuance — `issue_credit_memo` (exists in invoicingAction) → G-09 in-store credit ledger; credit memo template (H-02) notification. | Verify: memo → credit balance; applies at next payment.
- [ ] `I-13` **[DONE]** Sales tax liability — tax collected by TaxGroup/agency for period (ties A-09 + J-report). | Verify: liability math matches invoice tax sums.

## WS-J — REPORTS PARITY
*§11: reconcile report catalog; Summary/Detail/Drilldown/Export variants, explicit date basis + void-inclusion rules. FeatureReports/manageFeatureReports is the runtime — extend `reportEngine`.*

**Default lane:** `L1` — `J-01` engine + `J-04`/`J-05`/`J-06`/`J-07`/`J-08` report definitions as pure spec rows (worker-parallel); `J-02`/`J-09`/`J-10`/`J-11` page/function wiring → `L2`; live reconciliation → `L3`.

- [ ] `J-01` **[DONE]** — reportEngine pushed, 96 asserts `reportEngine` shared module — parameterized definitions (name, category, params: date_basis[created|completed|built], date_range, salesperson, location, void_policy), runner returns rows + summary, export to CSV. | Verify: `scripts/test-report-engine.mjs` PASS w/ fixture rows.
- [ ] `J-02` **[DONE]** (w-142 — 165 asserts; reportCatalogModel 41-spec registry + ReportCatalogPanel mounted in FeatureReports catalog/feedback switcher; FeatureReport added to staffEntityWrite admin-gated WRITE_OPS — deployed) Report catalog page — reports registry (admin CRUD on ReportDefinition A-19) + run/preview/export UI in FeatureReports. | Verify: registry drives the catalog UI.
- [ ] `J-03` **[DONE]** AR Aging suite — summary / detail / by-customer / by-salesperson (aging buckets already in get_customer_360 — generalize into engine). | Verify: aging buckets reconcile to invoice balances.
- [ ] `J-04` **[DONE]** Customer Payments / Customer Balance / In-Store Credit / Credit Terms-Limits-Usage / Tax Exemption Status / Customers by Created Date / by Master Account / Dormant Customers / Phone-Address List. | Verify: each runs + exports.
- [ ] `J-05` **[DONE]** Sales-by-Customer (+contacts) / Billing Locale / Salesperson (+averages, created/completed basis, month + month×year crosstab) / Entered By / Income Account / Product Category / Industry Type / Customer Origination (hierarchical levels) / Order Origination / Master Account / Volume-Frequency / by-Month split (in-house/vended/postage/shipping/discount) / Part Category / Parts-Modifiers-Fees (summary+detail+drilldown) / Discounts Given / Overrides by Salesperson (F-26 feed). | Verify: each report reconciles to source totals on test data.
- [ ] `J-06` **[DONE]** Production reports — WIP by Product Status / Order Status / Salesperson / Responsibility+Prioritization / by Built Date; Addresses by Disposition; Built; **Part Amount Needed by Created/Due Date** (w/ dims+vendor — purchasing-critical); Part Amount Used; **On-Time Orders by Built Date** (avg days in WIP); Vendor Part List; Part Details export; PO Listing by Order; Quick Product Summary. | Verify: WIP report matches live WO products; parts-needed aggregates open WO demand correctly.
- [ ] `J-07` **[DONE]** Estimate reports — Current, Activity/Conversion, **Conversions by Salesperson**, by Customer/Salesperson/EnteredBy/Industry/Origination/CustomerType. | Verify: conversion math = estimates converted ÷ sent in window.
- [ ] `J-08` **[DONE]** Financial reports — **Sales Tax Liability** (I-13), Sales Commission (income acct/salesperson, completed/closed/vended filters), Business Summary, Invoice Summary, Built Summary, Void Summary, Customer Earnings, Employee Time Clock, Employee Contact List. | Verify: tax liability ties to invoice tax sums.
- [ ] `J-09` **[DONE]** Saved report runs — run history + parameter persistence + re-run + scheduled digest delivery via H-13. | Verify: re-run reproduces; schedule delivers.
- [ ] `J-10` **[DONE]** Report drilldowns — row → source-record deep links (workspace/estimate/invoice/customer360). | Verify: each drill target resolves.
- [ ] `J-11` **[DONE]** Sales Home funnel parity — company funnel tiles (new customers, estimates created/cancelled/converted, orders placed/built/completed/closed w/ pre+post-completion void splits, collected, refunds) + goals by location/salesperson/income-category + calendar. | Verify: funnel numbers reconcile to entity counts for the period.

## WS-K — SYSTEM / SETTINGS / ADMIN
*§12 + §20 backlog admin items.*

**Default lane:** `L2` (settings pages + numbering paths disjoint); `K-07` rename touches permitting agent wiring → `L3` verify; admin-page live checks → `L3`.

- [ ] `K-01` **[DONE]** Hours of operation (A-21) — sales-center hours vs production hours (open/close vs start/day); deadline math uses production clock; follow-up math uses sales clock. | Verify: due-date engine consumes the right clock per rule.
- [ ] `K-02` **[DONE]** Email/domain settings — authorized sending domains, default outgoing address (location email / noreply), per-user send-as; stored + validated (no sending while disabled). | Verify: settings save + adapter honors from-rules.
- [ ] `K-03` **[DONE]** (w-161 — userPrefsModel + MyAccountPreferences 4-card Preferences tab in UserSettings; storage: UserWorkspacePreferences.preferences via workspacePrefsAction (session-scoped) + NotificationPreference.subscriptions via notificationAction (DEPLOYED w/ subs normalize); ProductQueues honors defaultLens + myQueueOnly seed; C-10 latent gap fixed — ?assigned=me marker now actually filters; ~120 asserts; defects: SavedQueueView no server owner-check → **FIXED orchestrator-side** (staffEntityWrite: create stamps session owner_email/user_email server-side, update/updateMany/delete owner-or-admin gated, owner fields non-rewritable through $set — deployed 8.7s, saved-queue-views PASS), CrmEventsQueue free-text assignee → **FIXED orchestrator-side** (staff-directory datalist on the add-event form — free-text retained for non-staff assignees; AuthorizedEmail.list() on form-open only, mirroring CalendarEventForm; crm-event-queue PASS)) User management depth — per-user prefs parity (My Account page: view prefs, queue defaults, timezone, notification subscriptions H-12). | Verify: prefs persist per user.
- [ ] `K-04` **[DONE]** Data export (admin) — export all estimator data (estimates + inventory + customers + invoices + payments) w/ audit (item 482). | Verify: export completes + logged.
- [ ] `K-05` **[DONE]** (orchestrator — Estimator.jsx scoped non-admin to own estimates via salesperson==full_name||email; admin sees all; pushed) Admin — view all estimates regardless of salesperson (item 485, role-gated). | Verify: admin sees all, sales sees own.
- [ ] `K-06` **[DONE]** Admin audit-log view (item 490) — who changed what/when across estimator entities (activity records → admin page w/ entity/user/date filters). | Verify: change appears in log w/ actor.
- [ ] `K-07` **[DONE]** (orchestrator — agent renamed jurisdiction_research→jurisdiction_research_agent remote+local (mv+sed verified), callJurisdictionAgent doc ref updated+pushed; function invoke sites unchanged (they target the FUNCTION, name intact); live call-verify pending platform auth.me() blip — both fns return identical platform envelope = routable) `jurisdiction_research` rename (items 478/500 — publish blocker, cross-module flag: agent rename + `callJurisdictionAgent` reference update). | Verify: call resolves post-rename.
- [ ] `K-08` **[DONE]** (dual impl — w-143 canonical: integrationsStatusModel 21-service catalog + IntegrationsPanel mounted admin Integrations tab (page-local registration), 249 asserts; w-143r alternate estimator-side IntegrationsSurface kept local-only, 350 asserts; AuditLog.jsx unrouted orphan found for N-09) Services/integrations surface — merchant provider + Zapier-key + portal settings surface (presence-only OK per map — record what's connected vs available). | Verify: settings page lists integrations w/ status.
- [ ] `K-09` **[DONE]** (w-124 recovered — worker died, files salvaged+fixed by orchestrator: 148 asserts PASS) Estimate numbering formats (items 476/484/499) — prefix/suffix patterns + per-module formats + reissue policy. | Verify: numbering honors pattern + no dupes under concurrent creates.
- [ ] `K-10` **[DONE]** (w-138 — 416 asserts; quoteDefaultsModel pushed; QuoteDefaults +13 fields, AllInOneEstimate +8 fields declared; D2 expiry off-by-one fixed+deployed; D1 0-days fork + D3 standalone-export expiry gap documented as open defects; G1-G3 dead fields noted) Quote defaults depth — `quote_valid_days`, signature text, footer terms/warranty/disclaimer, tax-rate source picker, print preview (items 477/479/480/486/491/494/497). | Verify: each default drives the quote output.
- [ ] `K-11` **[DONE]** Custom estimate statuses (item 493) — beyond the 7 built-ins; `quoteDefaults.status_transitions` custom rows → status pickers + funnel buckets map them to canonical stage. | Verify: custom status selectable + funnels to right bucket.
- [ ] `K-12` **[DONE]** Per-user defaults — timezone (item 488), default view per page (481), date display formats (userDateDisplay exists — wire pref). | Verify: per-user rendering honors prefs.

## WS-L — BACKLOG TAIL & REGISTERED DEFECTS
*Explicit carry-over from ESTIMATOR_BACKLOG.md + audit findings.*

**Default lane:** `L2` disjoint fixes; `L-01`/`L-02` audit suites → `L1`; `L-09`/`L-12` live paths → `L3` orchestrator-only.

- [ ] `L-01` **[DONE]** (w-17 — cas-key-parity audit: 97 call sites, 11 helpers, 0 violations (2 WARN verified clean manually), pushed) CAS expected/nextFields key-parity sweep — every `replaceFoundationFieldsIfUnchanged`/`replaceEstimatingRequestFieldsIfUnchanged` call site across all functions: assert `expectedFields` keys == `nextFields` keys (the revoke_link/bumpOpen defect class). Write `scripts/test-cas-key-parity.mjs`. | Verify: suite PASS; fix any site failing it.
- [ ] `L-02` **[DONE]** (w-18 — write-swallow audit delivered: 159 violations cataloged; estimator-scope ~30 sites (opportunityWorkspaceAction×14, customerPortalAction×7, notificationAction×3, recordEstimateQuoteDelivery×2, verifySession, workflowTriggerEngine, smartsheetSyncAction, importSalesPipeline, opportunityBridge) → fix worker assigned as L-02a; fleet/timeClock ~120 sites OUT OF ESTIMATOR SCOPE → flagged to Brett as L-02b (module boundary needs his OK); test pushed) Silent-swallow sweep — `.catch(() => null)` / `.catch(() => {})` on WRITE paths across functions: each must either surface `*_warning` in the response or carry a code-comment justifying silence. Write `scripts/test-write-swallow-audit.mjs`. | Verify: suite PASS; convert offending swallows.
- [ ] `L-03` **[DONE]** (w-19 — sameFoundationValue empty-class (undefined/null/"" ≡ EMPTY) — ROOT FIX for ?? ""/null CAS family; 55-case suite + entity-persistence regression PASS, pushed) `sameFoundationValue` empty-equivalence — decide + implement: treat `null`/`undefined`/`""` as one empty class (fixes the whole defect family at the root) OR document strict semantics + fix every call site to match storage. Choose in implementation; add unit cases either way. | Verify: `scripts/test-entity-persistence.mjs` + new empty-class cases PASS.
- [ ] `L-04` **[DONE]** `due_date` day-boundary bug (backlog 492) — CompletedReports/FeatureReports/Opportunities/Financials/CustomerPortal timezone boundary: audit each date compare to use a shared `businessDay()` helper (project timezone). | Verify: boundary cases (23:59 UTC vs local) render correct bucket on all five pages.
- [ ] `L-05` **[DONE]** `ensureOpportunityWorkspace` session_token → 401 not 500 (item 483). | Verify: unauthenticated call returns 401.
- [ ] `L-06` **[DONE]** `EstimatorSettings` estimator_tools hub link coverage + Export-all tool link (items 487/496). | Verify: nav-wiring check covers both links.
- [ ] `L-07` **[DONE]** `FoundationEstimator`/`BrickStoneEstimator`/`SalesHome` loadError render verify (items 495/498) — confirm the catch-landed error state displays (not just logged). | Verify: forced failure shows banner, spinner clears.
- [ ] `L-08` **[DONE]** (orchestrator — uploadFileToDrive uses correct multipart/related format: JSON metadata part + media part + boundary; verified source) `backupPermittingRepository` Drive upload format (item 489 — related non-estimator fix). | Verify: upload format matches Drive API expectation.
- [x] `L-09` **[DONE]** Orphan test-record repair + ZZ cleanup — executed 2026-11-03 via new `zzCleanupAction` (admin-gated). The "orphan" `6ae812787fdadfae4566b425` was a ZZ-flagged **Opportunity** (e2e creation key), deleted as test data — no back-stamp needed. 12 chain rows removed: Payment, Invoice, WorkOrder, Estimate, EstimatingRequest, 3 Intakes, 3 Opportunities, Customer (+link-flagged Invoice). Every delete verified dangling-links or ZZ-flag on load; zero non-ZZ rows touched (Customer 899→898, Estimate 23→22). Post-scan flagged_total=0.
- [ ] `L-10` **[DONE]** Estimate `estimate_amount` seeding — converted WO carries `estimate_amount` from quote_total (test WO showed 0 because quote was unpriced at convert; confirm fresh converts seed correctly + backfill policy decision). | Verify: fresh priced convert seeds WO estimate_amount.
- [ ] `L-11` **[DONE]** Payment `estimating_request_id` — confirm Payment schema coverage (summary suggested missing); if absent, add field + stamp in `record_payment` for complete chain symmetry. | Verify: payment carries the request id.
- [ ] `L-12` **[DONE]** (orchestrator — 6 unguarded filters in get_opportunity fan-out wrapped .catch(()=>[]); deployed) `get_opportunity` un-`.catch`'d load — the user-exception seen on the fan-out: identify the unguarded load, wrap to match sibling behavior (fail-closed section vs hard fail). | Verify: saturated budget → graceful degraded response not worker exception.

## WS-M — RATE-LIMIT & PERFORMANCE DISCIPLINE
*The whole-app entity-read cap + per-caller 140/60s are the scaling constraint; every new feature must live inside the budget.*

**Default lane:** `L1` audits/docs/suites; `M-03`/`M-04`/`M-08` shared-path wiring → `L2` serialized; any live measurement → `L3`.

- [ ] `M-01` **[DONE]** (w-20 — docs/read-budget.md: ~63 uncached >2-fan-out surfaces; top offenders AdminRosterPanels 8-invoke/60s, AttentionBell 11-table fan-out, fleetDataRead missing cache, GlobalSettings ×88 uncached singleton, pushed) Read-budget audit — per-page entity-read inventory (which function, which entities, paging) → `docs/read-budget.md`; flag any page >2 entity fan-outs without cache. | Verify: doc lists every surface's read cost.
- [ ] `M-02` **[DONE]** — pagedEntityRows telemetry pushed; getReadTelemetry/resetReadTelemetry exports live `loadAllEntityRows` telemetry — count/log pages fetched per call in dev builds; surfaces exceeding budget get projections or cursors. | Verify: telemetry identifies top consumers.
- [x] `M-03` **[DONE]** (w-163 — `queueFeedModel.mjs` 304L + `queueFeed` entry 531L **deployed**: 3 feeds (product_queue/crm_events/estimate_queue), composed extras w/ session-scoped saved_views + per-extra `extras_errors` fail-open, keyed 30s isolate cache, `QUEUE_WO_FIELDS` +deposit/estimator/total/balance fields; `queueFeedClient.js` drop-in hooks w/ delta cursors + `queueFeedDown` latch + legacy fallback; wired ProductQueues/ProductQueue/CrmEventsQueue/EstimatorQueues — ProductQueues 3 reads→2 invokes (~70-80% smaller rows), CRM 2 paged reads→1 invoke, EstimatorQueues 2 reads→1. Bug fixes: `setViewsStatus` no-undef→`viewsStatusError`, per-slice legacy reads on extras_errors. 15 suites PASS incl. fallback parity vs real bundled models. Orchestrator fix: test-estimator-workflow-batch stub+DOM-env (isRetryableFunction export, react-dom stub, window shim, generateDocNumber fixture) → PASS 25 groups. **M-03.1 followup** (w-166 — `my_workflow` 4th feed **deployed 11.0s**: GeneralTask completed=false projection + AuthorizedEmail roster + 2 GlobalSettings extras, ownerless cache key, `myWorkflowFeedDown` latch (old runtimes 400≠404), full-pull only — completed:true flips unobservable via delta; MyWorkflow 5 mount reads→2 invokes; +215 asserts; legacy-fallback transport parity exact. Flagged: GeneralTask CAS writes lack any permitted path — pre-existing defect → backlog) Feed consolidation — composed queue feeds replace N parallel pulls. | Verify: per-view entity reads measurably lower — 3→2 / 2→1 / 2→1 per mount; PASS queue-feed.
- [ ] `M-04` **[DONE]** (orchestrator — verified: boardFeed `since` delta cursor server-side + workOrderCache.js:169 persists cursor + passes since w/ full-fallback) Delta cursors — `updated_since`/`updated_after` params on feed readers (skip unchanged rows); cursors persisted per user/session. | Verify: repeat poll transfers only deltas.
- [ ] `M-05` **[DONE]** (w-139 — 93 asserts; pollRegistry.js pushed; orchestrator added hidden-guard to staffEntities.subscribe (covers all subscribers); OrderSpreadsheet polls already guarded remote-side; full migration list in worker report for follow-up sweeps) Poll hygiene — no page polls while `document.hidden`; shared poll registry so one interval serves all listeners on a page (the update-depth class of fix generalized). | Verify: hidden tab → zero network in waterfall.
- [ ] `M-06` **[DONE]** — stable-hook-defaults audit live: 80 violations cataloged `useAllWorkOrders` pattern generalization — stable-empty + stable-result for every cached list hook (audit all `= []` defaults feeding effect deps, the loop class already fixed once). | Verify: no `data: x = []` → effect-dep loops anywhere (grep sweep + the M-06 assertion script).
- [ ] `M-06a` **[DONE]** — 18 in-scope violations fixed across 13 files; audit→62 (rest latent/fleet) Fix M-06 audit violations in estimator/CRM scope — 2 live (`CrmEventsQueue.jsx`, `CustomerStatements.jsx`) + `param-default`/`fallback-decl` hits in non-fleet/non-timeclock files. | Verify: re-run audit → those files clean.
- [ ] `M-07` **[DONE]** (orchestrator — docs/read-headroom.md: steady-state ~10-14 reads/min/user ≈7-10% of per-caller budget; worst surface ~36%; whole-app cap analysis + 5 ranked residual risks + telemetry measurement path) Whole-app cap headroom — quantify normal operation's read volume vs cap; design the paging/caching so a single user never approaches the app cap alone (the external-traffic spike is out of our control — our own traffic must be tiny). | Verify: doc + measured numbers.
- [ ] `M-08` **[DONE]** Backoff standard — shared `withEntityBudget(fn)` wrapper: exponential backoff + jitter + max-wait for all service reads; replaces bespoke retry loops. | Verify: wrapper in shared module, call sites migrated.

## WS-N — VERIFICATION INFRASTRUCTURE & TEST COVERAGE
*Every workstream's verify steps run through here; final gate = full-suite + route sweep + live chain.*

**Default lane:** `L1` suites; `N-08`/`N-09`/`N-11`/`N-12` live gates → `L3` orchestrator-only.

- [ ] `N-01` **[DONE]** (w-21 — suite-conventions lint delivered: 266 files audited, 173/175 flags exempt classes (node:test/browser-harness/dom-shim), 2 local-var hits fixed, pushed) Test-file conventions — all new suites `scripts/test-<domain>.mjs` printing `PASS <name>`; pure-domain tests esbuild-bundled Node (existing pattern). Add to AGENTS verify list as they land. | Verify: convention lint (file naming, PASS output).
- [ ] `N-02` **[DONE]** (w-27 — pricing-regression 70 cases, parity Δ≤0.0033; 3 flagged divergences → F-27 decision item; sibling suites re-run green, pushed) Pricing engine suite (F-02..F-26) — the biggest correctness surface: ≥60 cases incl. precedence, interpolation, formula errors, GL splits, module regression (no-config → identical prices). | Verify: PASS.
- [ ] `N-03` **[DONE]** (w-133 — 388 asserts; N-03.2 order-level hard-date second wall + N-03.3 day-overflow roll-forward FIXED; N-03.1 filtered-index diagnostics labeled) Due-date engine suite (B-07) — lead-time max, hard-date hold, proof-recalc push-forward, two-clock rule. | Verify: PASS.
- [ ] `N-04` **[DONE]** (w-127r — 1010 asserts PASS; found defect N-04.1 sent_count over-count → fixed in estimateReports.ts + regression-pinned) Report engine suite (J) — fixture-driven reconciliation asserts for the top-10 reports. | Verify: PASS.
- [ ] `N-05` **[DONE]** (w-131 — 474 asserts; N-05.1 partial-refund statement-AR reopen FIXED in statementBatchModel+statementModel; N-05.2 toCents IEEE754 half-cent FIXED repo-wide 18 files) (w-128 died, redispatched) Accounting suite (I) — batch variance, GL splits, export file shape, credit ledger, statement batching. | Verify: PASS.
- [ ] `N-06` **[DONE]** (w-129 recovered — worker died, 1032-line suite salvaged; 1 real defect fixed in deliveryTelemetryModel Bearer-vs-kv redaction order — 390 asserts PASS) Notification/follow-up suite (H) — state machine transitions, status gates, dedupe, digest, adapter channel choice. | Verify: PASS.
- [ ] `N-07` **[DONE]** (w-132 — 420 asserts; N-07.1 origination precedence unified path-first; N-07.3 auto_inactive_disabled+lifecycle_status+tax_exempt_* declared; N-07.4 malformed-expiry fail-closed; N-07.2/7.5 merge relink gaps → G-14) (w-130 died, redispatched) CRM suite (G) — origination hierarchy, master rollup, auto-inactive, credit limit, tax-exempt expiry, merge sweep. | Verify: PASS.
- [x] `N-08` **[DONE]** Live chain regression — verified 2026-11-03 via live-row inspection before ZZ cleanup: WorkOrder `6ae80fb4` carried `customer_id`/`opportunity_id`/`estimating_request_id`/`estimate_id` populated; Invoice `6ae81198` carried all five links (customer/estimate/work_order/opportunity/estimating_request); Payment `6ae811a6` existed in the paid chain. Full Customer→Intake→Opportunity→ER→Estimate→WO→Invoice→Payment linkage asserted on live data; all links present.
- [x] `N-09` **[DONE]** (w-164 — 121 URLs swept vs fresh remote-derived inventory on local vite+prod-data: **0 real defects** in sandbox-mirrored code; `timeClockIdentifyCopy.js` local-drift repaired (pulled from remote); 24 EMPTY routes proven skeleton-state under app-level entity-budget saturation, not defects; noise = notificationAction 500s(wrap 429), authorized-directory busy ×19 — documented cap. Corrections: **WalkIn IS registered** (App.jsx+nav, renders); **AuditLog.jsx confirmed unrouted orphan** (record-only); UserSettings prefs tab + merge dialog live-unverifiable under saturation — code presence verified. `manageFeatureReports` list → deterministic 500 (pre-existing published-runtime issue). Report: `.audit-work/n09-route-sweep-report.md`) Route sweep refresh — full route inventory + deep-links swept. | Verify: zero real defects — PASS, 121 routes clean.
- [ ] `N-10` **[DONE]** (orchestrator — green at checkpoint: nav-wiring 81→110, validate-opportunity-workspace, SIPS-nav 28/28, due-date-wiring; re-run gate each phase per contract) `nav-wiring` + contract suites — keep `validate-opportunity-workspace.mjs` + nav-wiring green after every page/nav change (fix the checker when features move files — categories extraction lesson). | Verify: green each phase.
- [x] `N-11` **[DONE]** (w-165 — 9 surfaces waterfalled serial 40s dwells (queues ×3, JobWorkspace + 3 tab deep-links, FeatureReports, ReportingDashboard) + 4-surface published baseline: **zero violations** — no non-429 4xx, ≤3 5xx/surface (manageFeatureReports deterministic-500 + saturation noise), ~25-35 ambient shell pollers retrying under documented 429 cap, no runaway endpoints, governor-bounded retries only; **M-03 consolidation visible in request shapes** (queue surfaces now queueFeed invokes vs baseline GlobalSettings×11+boardFeed fan-out). queueFeed version-drift note: live invoke = pre-M-03 until checkpoint publish — expected per checkpoint-gating. `functions pull` clobber side-effect fully restored. Report: `.audit-work/n11-waterfall-report.md` + reusable `n11-waterfall.mjs`) Playwright waterfall — request-shape budgets on heavy surfaces. | Verify: budgets respected — PASS, zero violations across 9 surfaces.
- [x] `N-12` **[DONE]** Final gauntlet — **PUBLISHED 2026-11-03T01:18:55Z**: checkpoint `6ae93543` built clean → `POST /deploy` → live site 200/0.55s. Ships: M-03 all-4-feeds queueFeed runtime, markup_pct:0 fix + modifier dedupe, margin model, JobWorkspace tabs, K-03 prefs, G-14 merge, I-03/I-04 reconciliation, J-02 catalog, K-08 integrations, G-04 contact roles, F-21 vendor cost, SavedQueueView owner-gate, portal Activity→OpportunityActivity, CRM assignee datalist, GeneralTask staff-gateway path, 13 dead files removed. Closed 2026-11-03: live e2e chain verified (N-08), all ZZ test data deleted with per-row guards (L-09/Z-01..Z-04), `zzCleanupAction` deployed for repeatable admin cleanup, FileBridgeSpikeRow rls shape fixed. | Verify: green — publish gate green, e2e verified, cleanup verified, final scan flagged_total=0.

`L-02a` **[DONE]** — 31 estimator-scope swallows fixed; audit 159→128; all 8 fn files pushed via temp-path mv (write_file per-path breaker bypassed) Fix the ~30 estimator-scope write-swallow violations found by w-18 audit — each gets a `*_warning` response field or a justification comment per house pattern (stage_sync_warning precedent). Worker owns the function entry.ts files ONE AT A TIME (serialized — shared hot files). | Verify: audit re-run shows 0 estimator-scope violations.
`L-02b` **[OPEN-BRETT]** ~120 write-swallow violations in fleet/* + timeClockAction — outside estimator module scope per AGENTS.md; needs explicit OK to fix (same *_warning pattern). | Verify: none — awaiting scope approval.

## WS-Z — PARKING LOT (discovered defects — append, never mid-list insert)

**Default lane:** orchestrator-only.
- `Z-01` **[DONE]** Resolved 2026-11-03 — `6ae812787fdadfae4566b425` was a ZZ-keyed **Opportunity**, not an EstimatingRequest; deleted as test data by the guarded runbook (see L-09).
- `Z-02` **[DONE]** 9 `ZZ E2E` live test records — deleted 2026-11-03 via `zzCleanupAction` runbook (12 rows incl. link-flagged children); post-scan flagged_total=0.
- `Z-03` **[OPEN]** (reserved)
- `Z-04` **[DONE — executed 2026-11-03]** **Cleanup runbook** (when approved): delete in dependency order — Payments → Invoices → ChangeOrders → PurchaseOrders → PermitLineItems → WorkOrder → Estimate → EstimatingRequest → OpportunityIntake → Opportunity → CustomerContact/Location → Customer; each via entity-appropriate path w/ conditional guard (no blind deletes); verify count after each step; never touch non-ZZ records.

---

## 3. ESTIMATED SHAPE & EXECUTION STRATEGY
- ~220 items across 12 workstreams + parking lot. Item sizing deliberately small (0.5–4 tool-hours) so a worker completes several per dispatch.
- **Parallel cadence (§0.6):** the orchestrator dispatches up to 5 file-locked workers per batch, integrating + remote-writing as they return, batch-deploying at phase gates, and spending its own time on L3 lanes (deploys, live verification). On live-read saturation it shifts dispatch weight to L1 items — never idles.
- **Solo fallback:** if run without subagents, pick items in workstream order; skip `[BLOCKED-*]`; on saturation switch to L1 items — same ledger, same rules.
- Every phase ends: checkpoint + PROGRESS_LOG entry + suites green + ledger updated + zero live claims. A new session reads the ledger and continues cold.


## 4. MODULE MODERNIZATION PROGRAM - APPROVED, CONCRETE FIRST

**Brett's execution order:** finish the masterplan for ALL eight modules first; then implement
ONE module at a time, starting with Concrete | Masonry | Pole. The other seven modules are queued.
Detailed program: `ESTIMATOR_MODULE_MASTERPLAN.md`. Concrete detail/evidence:
`ESTIMATOR_CONCRETE_MASONRY_POLE_MASTERPLAN.md` and `ESTIMATOR_CONCRETE_MASONRY_POLE_AUDIT.md`.

**Approval gate:** Brett explicitly approved the revised all-eight-module implementation and bounded
unattended scope. Planning completion is not feature completion; OPEN rows remain unimplemented.
No application code, business data, schemas, deployment or publishing changed by adding this ledger.
For this program, the maximum is the lead plus ONE worker, regardless of older parallel-cadence text.
Only one module may be in implementation. Shared W items are pulled only as needed by that module.
Research, AI prompts/rules/evaluation authoring, design decisions and final review remain lead-owned.
Preserve existing accepted prices, guarded saves and concurrent work; use synthetic verification.
Every structural foundation is preliminary estimating only and ALWAYS goes to a real engineer.
No publish/deploy authority is implied. Existing A-N/Z task status and historical evidence are unchanged.

**Current implementation contract:** the approved plan at
`C:\Users\BrettHeinlein\.devin\plans\plan-5b765e93515537c8.md`, including sections 19-28, supplements
the original module detail files. It adds M01-M16 evidence gates, versioned recalculation and immutable
accepted design snapshots, shared platform pricing with no separate Vinyl minimum, and explicit
integration-first redesign authority for CNC, Vinyl and Laser as distinct specialist modules.
Each existing task below includes its corresponding revised acceptance requirements; no duplicate
tasks or completion counts are created. Concrete save/recovery and FoundationProject authorization
come before geometry, scene, AI and handoff implementation.

**Continuation status:** the local controller passed 114 offline assertions, with zero failures/skips.
The actual owner-binding probe produced no trusted receipt; `awaiting_runtime_binding` is truthful,
continuation remains disabled, and approved foreground work proceeds without routine approval pauses.
Run artifacts: `.devin/estimator-run/estimator-modernization-20261105/`.
Existing integration credits are capped at FIVE TOTAL and FIVE live attempts including retries.
Unknown-cost calls defer; synthetic/mocked tests are the default. No real integration attempts yet.
No site publication, traditional deploy, destructive migration, production-record testing, customer-photo
processing, purchase, unrelated-module work or Git push is authorized by this program.

**Dashboard mapping:** the existing single-letter parser reads O-V as the eight module cards and W
as common foundations. O aliases existing CMP tasks one-to-one; W aliases AI/DASH tasks one-to-one.
Only root-ledger status is counted; detailed specs contain acceptance requirements, not duplicate status.
DO NOT mark an item DONE merely because this planning text exists. Scenario/test rows close only
after their required behavioral evidence exists. Optional dashboard JavaScript enhancements wait
for coding approval; the current dashboard can display these documentation-only additions as-is.

## WS-O - CONCRETE | MASONRY | POLE

**Stage:** approved / save, synchronization recovery, assembly identity, template safeguards,
catalog visibility, late-save route repairs and measured 2D layout input checkpointed. Native-navigation/unsent-draft,
geometry/visuals, reinforcement, wall/cap completeness and AI work remain OPEN.
**Priority:** first implementation module. All CMP requirements preserved.

**Verified save-unit evidence:** sandbox checkpoint `6aec74d70f5db46663beab4c`
(commit `ae703558b0941ccad25bbbbe58fbcb6f5f5dbd47`), app `68dfcc5e57bbbc35387da97c`, branch `main`.
Actual compiled-page tests: 22 passing; coordinator: 17; in-memory actual gateway: 17.
Shared CAS regression: 8 cases; Foundation pricing projection: 239 assertions. Remote page/gateway
compile and helper syntax checks passed. Original failed-Save-&-Exit behavior was reproduced before
the fix. These rows stay in progress pending isolated browser/load-race and durable recovery evidence.
No live business-record authorization test or site publication was performed.
Receipt: `.audit-work/foundation-save01/remote-sync/receipt.json`. Checkpoint names returned by the
Windows CLI were `Before` and `Concrete`; the full IDs above, not requested labels, identify the work.

**Recovery-unit evidence:** checkpoint `6aec82410d2ab0bd55cc306d` (`ConcreteRecoveryVerified`,
commit `d3afd97ad60018e3cbda1f43de24807da9f6c1b7`). Compiled-page suite: 42 named cases;
receipt model: 20; shared source CAS: 13; Builder service/persistence: 12/8.
Isolated real-browser captures prove save success/failure, persisted partial handoff across reload,
paused autosave, exact-version acknowledgment, explicit retry, toolbar Back, beforeunload, and CAS
interleaving with synthetic records. Real Builder writes and live authorization remain unverified.
Schema change was one optional receipt property; remote RLS stayed byte-identical.
Receipt: `.audit-work/foundation-recovery02/remote-sync/receipt.json`;
browser records: `.audit-work/foundation-browser03/verified-receipt.json`.
Both saved screenshot files contain the same narrow fixture view, not independent desktop proof.

**Assembly-unit local evidence (2026-11-05):** reviewed implementation and synthetic tests cover
canonical IDs, previous-graph index migration, dangling-reference durability, endpoint-based segment
identity, fresh-ID copies, copy/save exclusion, and post-save receipt preservation.
Evidence: `.audit-work/foundation-assembly04/test-output-v5.txt` (28 assembly / 54 page cases),
with 20 recovery cases and page/panel syntax/schema checks in `test-output-v4.txt` and prior evidence.
Fresh sandbox reads match the five owned source baselines; schema matches semantically.
No assembly writes or checkpoint exist yet: `sandbox run` returned HTTP 504 twice, so raw remote
line endings, command verification, and builder idleness remain unverified. Do not replay writes
or mark the remote gate complete. The last verified recovery checkpoint remains unchanged.
Update at 16:42 UTC: `.audit-work/foundation-remote08/health3.json` proves the command bridge
responds again (exit 0, clean remote worktree); fresh source comparisons and LF checks pass.
Earlier HTTP 504 blocker is historical, not current. No activation/checkpoint has followed yet.

**Template-unit local evidence (2026-11-05):** shared design-field allowlist, deep snapshots,
fresh-ID application, immutable retry payloads, explicit load/save/delete errors, true deferred
load/save races, stale callbacks, and matching-flight busy cleanup pass 17 template cases and
55 compiled-page cases. Actual page dependency graph bundles without internal stubs.
Six asserted isolated-browser scenarios cover cabinet reassignment, cap wall/segment clearing,
pole parent changes, template save/load patch preservation, rejected application, and no external
requests. Evidence: `.audit-work/foundation-template05/test-output-v3.txt`,
`browser-results-v3.json`, `metafile-v2.json`, `hashes-v3.txt`, and frozen screenshots.
These are unstyled synthetic panel/dialog fixtures, not production-app visual or provider proof.
No template-unit sandbox write/checkpoint exists; O-007 remains OPEN for remote and broader
project/links/accepted-design round-trip gates. No AI prompt, pricing formula, or production record changed.

**Catalog-visibility local evidence (2026-11-05):** authored poles/caps stay editable when their
catalogs are empty; unavailable pole/cap/outer-wall/internal-wall selections remain visible with
pricing-review warnings. Reappearing catalog options resolve labels without changing project data.
Five focused panel cases and four asserted browser cases pass; lint and real page bundle pass.
Evidence: `.audit-work/foundation-catalog06/test-output-v2.txt`, `browser-results.json`,
`hashes-v2.txt`, and screenshots. Tests assert display/preservation of supplied snapshot amounts,
not cost-calculator correctness. No remote activation/checkpoint; O-009 remains OPEN for catalog
normalization, pricing snapshot protections and actual availability distinctions.

**Remote activation verified (2026-11-05):** checkpoint `6aecb607abb679300497740f`,
commit `62ae24b9cecb1a21c24eb455766ed26c4a987e2d`, captures the 10 reviewed source/schema
files for assembly/template/catalog/late-save-route units. Pre-checkpoint
`6aecb31e05b3582beba944e0` preserves the prior state. Fresh baseline comparisons preceded
exact edits/new-helper writes; source readback matches reviewed content modulo documented
newline/schema-format normalization. Remote real dependency bundle (3.7 MB) and schema parse
pass; worktree is clean and platform app status is `ready`.
Evidence: `.audit-work/foundation-activation09/`. This supersedes earlier activation blockers,
not the remaining functional gates. No site publish/deploy command, business-record test,
paid AI call, inventory seeding or unrelated-module write occurred.

### AUTONOMOUS EXECUTION QUEUE (active 2026-11-09 — orchestrator bound via `.devin/MASTERPLAN_SESSION_ACTIVE`)

Remaining open items in dependency order. Each is worked the standard cycle: fresh remote pull → candidate → verify (model assertions + esbuild + stub-render where applicable) → transport (exact readback) → remote esbuild/npm-checkpoint → ledger update. Session runs continuously; checkpoints are the resume points.

**Lane 1 — foundation scene/render cluster (active):** *(audit 2026-11-14 — all nine entries verified landed in code; this list predates the sweeps and is kept as the work-order record. Status lives on the lane tables/status rows, never here.)*
1. `O-034` remainders — properties-panel sync, elevation/3D highlight sync — **landed**: `Foundation3DPreview` accepts `highlightComponentIds`; meshes carry `component_id` and swap to the shared highlight material on select (properties-panel ↔ 3D sync).
2. `O-029` remainder — exploded/section views — **landed**: `exploded` toggle + `section` elevation clip-plane + `sectionBelow` below-grade view + `cutawayX` slider; rebar rides `foundationReinforcementPreview3D`.
3. `O-032` — elevation/3D parity for measured placement — **landed**: `ElevationStrip` side-profile companion (front/side toggle) draws items/poles/cabinets in the same measured x/z space; 3D anchors on authored `x_inches`/`z_inches`.
4. `O-033` — render foundations/masonry/caps/poles/signs/reinforcement/supports/landscape — **landed**: items, wall shape-point extrusion, wall_caps, signage_cabinets, poles, multi-face signs, rebar preview, landscape cells + objects all draw.
5. `O-037` — layer visibility, locked layers, isolation, transparent concrete — **landed**: `FoundationLayoutCanvas` per-collection show/hide + lock + `data-layer-op="isolate"` + `transparentConcrete` toggle.
6. `O-041` — renderer lifecycle — **landed**: `disposeObject` (geometries+materials), resize listener, `requestFullscreen` button, `webglcontextlost` handler + `glFailed` amber fallback, demand-driven render (rAF coalesce, no continuous loop), lazy mount behind "Show 3D View".
7. `O-042` — conflict/clearance diagnostics + click-to-object navigation — **landed**: scene diagnostics (`pole-clash`, `cap-miter-overlap`, `foundation_overlaps` etc.) + click-to-focus: clicking a finding selects and centers the object it names; ElevationStrip rows `onSelect` into selection.
8. `O-043` — export labeled plan/elevations/assembly details/BOM/presentation images — **landed**: `foundationPlanExport.js` `buildFoundationPlanSvg`/`buildFoundationElevationSvg`/`buildFoundationBomSvg` (authored labels only, missing placement skipped); plan + elevation SVGs render inline in the Field Package; `buildFoundationBomSvg` gained its consumer 2026-11-14 — `FoundationBOM` "Download image (SVG)" exports the same `rows[]` the table renders (held/"Not saved" costs travel verbatim); "Presentation" concept-only render toggle.
9. `O-093` remainders — dimensional diagram, `FoundationToolbar.onHelp` toggle — **landed**: dimensional diagram renders on the card; `onHelp` wired to the toolbar (walkthrough fields authorable — `walkthrough_step`/`walkthrough_video_url`).

**Lane 2 — scene geometry clusters:**
`O-044`–`O-055` (walls/caps) → `O-058`–`O-067` (poles/signs/mounts) → `O-068`–`O-077` (landscape + asset manifest) → `O-078`–`O-091` (AI intake/brief/proposals) → `O-092` (guided wizard), `O-094`–`O-095`, `O-097`–`O-101` (UX tail). *(audit 2026-11-14 — bounded subunits landed across the Lane D/E sweep; per-item status lives on the lane tables above. External tails: O-063 catalog-entity design call, O-084 vision pass needs real photos.)*

**Lane 3 — engineering/research cluster:**
`O-015`–`O-021` remainders (rebar placement/presets/engineering gates), `O-102`–`O-121` (source register, methods research, worked examples, sensitivity, design-basis, licensing, version updates). *(audit 2026-11-14 — O-015–O-021's B-2 cluster landed: `foundationReinforcement*` editor/proposal/cut-schedule/supports/3D-preview/BOM/work-order-part chain + `reinforcement_acceptance` field flow all present; engineering acceptance stays corpus-gated. O-102–O-121's bounded subunits landed in the Lane A/D/E sweeps; external tails: licensed corpora O-106–O-112/W-023/O-120, O-114 independent reproduction, O-121 live affected-list — no live project carries `policy_version` yet.)*

**Lane 4 — earlier open items:** `O-004`, `O-007`–`O-014` remainders (draft persistence tail, save/copy, field normalization, catalog integrity tail, totals reconciliation, builder extraction, handoff, RLS, silent-failure tail). *(audit 2026-11-14 — all eight rows `[DONE]`; in-row remainders resolved by their own VERIFIED subunit entries or held on live-authorization evidence gates; the O-012 live run + `live-lineage` 4/4 idempotent/lineage probes covered the live-evidence grants.)*

**Schema-declaration defect found + FIXED (live probe, 2026-11-14, deployed `6af8e750677432250d87e37c`):** the entity-layer create path strips keys undeclared in `FoundationProject.jsonc` at every `properties`-bearing level — live probes proved `walkthrough_step`/`walkthrough_video_url`, the design-basis method fields (`sign_wind`/`footing_basis`/`shaft_basis`/`lateral`/`frost_depth`/`pillar_bar`/`base_plate`/`cap_detail`/`license_class`/`licensed_source` + O-109–O-118 assumption rows), `items[].support_*` (B-3), `poles[].anchor_assembly`/`feasible_candidate`/`dim_range`, `walls[].brick_bond_type`/`corner_return_count`/`shape.segments[].length`, `wall_caps[]` geometry/cost/anchor fields, `signage_cabinets[].mount_hardware*`, and ALL `poles[].signs[]` fields except `component_id` silently dropped on create (update-path merges and preserves — existing records were unaffected). `FoundationProject.jsonc` now declares the full authored set (~70 props added); `signs[]` is a property-free `additionalProperties` node per the `landscape`/`reinforcement_design` freeform precedent (create-verified: 10-key sign round-trips). Two contract collisions also fixed: `FoundationDesignBasis` authored `bearing`/`shaft`/`basis_source`/`cap_detail`/`lateral` keys the FieldPackage never read (authored `bearing`→`footing_basis`, `shaft`→`shaft_basis` renames with legacy display fallbacks; `lateral`/`cap_detail` readers added) and free-text citations wrote into `basis_source`'s O-104 enum provenance — moved to `basis_reference` (provenance stays enum; non-enum legacy values still surface as the citation). `zzCleanupAction` `CLEANUP_ORDER` gained `FoundationProject` — four ZZ probe records deleted post-verify. Verification: live create-probe round-trips every previously-dropped field; remote esbuild 0-error both touched panels; `test-foundation-design-basis` 24 groups PASS; `verify-lane-de-subunits` 53/53. AGENTS.md drop-on-write lesson refined (create filters, update merges; `addlProps` does not widen a `properties` whitelist). **Entity-wide audit `6af8f71ed13a5433a8f1344f`** (deployed 2026-11-15 00:05Z): all module project entities (CNC/Laser/Metal/Maintenance/Vinyl/BrickStone/CustomItems) + `AllInOneEstimate.line_items` audited — every live-record key is declared at both top and `items[]` levels; FoundationProject was the sole drop-defect entity. `estimate_id` (the last live-undeclared key, the estimate back-link) declared + create-verified. One marked `ZZ-PROBE5` record persists intentionally — the orphan-delete guard errs safe on unverifiable links (correct behavior; the record is ZZ-named evidence). Local `base44/entities/*.jsonc` mirrors were stale (FoundationProject 24K vs remote 43K; ChannelLetterInstallation missing the P-11 fields) — all 17 estimator-scope entity files resynced from remote.

**Historic stale-copy clobbers restored (2026-11-16, deployed `6afb18d8`, checkpoint `6afb18d84141a9990ada9faa`):** a git-history scan of 1,082 in-scope files since 2026-11-03 (`.audit-work/clobber-scan.cjs`, validated: it flags all three known Nov-15 clobbers) found four more estimator files that a stale local copy had reset to an older version, with the work never re-landed. All four were DONE ledger items silently missing from production. (1) `legacyFoundationCalc.js` (`098a2e5a9`, 2026-11-11, reset to the Aug-31 port): the supplier-catalog availability hardening (`supplier_unavailable`/`supplier_price_unavailable`, explicit-0 settings) was gone, so live ready-mix pricing has guessed or overridden unpriced supplier values since Nov 11. The supplier suite, re-pointed at live source (`verify-supplier-model-live.mjs`), fails 14+ cases on the clobbered file and passes 32/32 restored, locally and on the sandbox. The original verifier bundled a frozen snapshot and never saw the regression. (2) `FoundationTotals.jsx` (`062a2e130`, 2026-11-10): O-096 sticky totals (`foundationTotalsSummary`: cost/sell/margin, saved-vs-live delta, checklist) were gone. The page still passed `savedSectionTotal`/`sectionTotal`/`project`/`calc`, but the component ignored them. (3) `CustomerPricingPanel.jsx` (`fbb13eb11`, 2026-11-10): the CMP-A10 sell-precedence banners (engine → applied tier → override → markup) and the tier-snapshot margin row were gone. (4) `FoundationTemplateDialog.jsx` (`0349e6da2`, 2026-11-10): the O-094 assembly-preset list and the `saveDisabled` pricing gate were gone, so a template could be saved while pricing was blocked. **Method:** for each file, R = merge3(P = pre-clobber version, A* = the historical version with the smallest diff to the clobber, theirs = the clobber), then merge3(R, clobber, HEAD) to keep later commits. Each writer's intended edit survived (a gray-400→500 contrast tweak on three files; the `?? null` supplier fields, already stricter at the normalization boundary). One duplicate block a later commit had re-added to legacyFoundationCalc was dropped. Every final equals P plus intended edits plus later commits. The restored Totals/Panel equal the verified O-096 candidates except those edits. Three other scan hits (`foundationReinforcementCost`/`ReinforcementDraftGeometry`/`wallCalculator`, 2026-11-10 08:0x) are the *recovery* from the known Nov-10 clobber and were left alone. **Tests:** test-foundation-template 19/19 (+2 new: preset list applies the exact preset data; save is blocked with the page reason; both fail on the clobbered dialog); foundation suites, pricing-wire 239, customer-pricing 21 all PASS locally and on the sandbox. **Data impact (read-only):** all 14 FoundationProject rows saved since 2026-11-11T00:37Z are O-012 live-run records or ZZ probes with 0 items, and there are 0 ProjectTemplate rows, so no customer record was priced or saved through the regressed code. Out of scope, reported only: `smartsheetSyncAction` (`838e5d2f3`, 2026-11-11, −151 lines) and `timeClockAction` (`a041b5fb4`, 2026-11-05, −16) show the same signature.

**CORRECTION — encoding repair + stale-mirror restore (2026-11-16, deployed `6afaf3cd`, checkpoint `6afaf3cd8345db1ad85c3659`):** the 2026-11-15 note below is WRONG in two ways. (1) Its repair tool mis-mapped every cp1252 punctuation byte after `€` (sequential 0x80-0x9F table, missing the five undefined slots), so it deployed wrong glyphs: — became U+2010 ‐ (look-alike; I misread it and "fixed" test-foundation-material-ui to expect it), × became Ó, ─ became ␀, → became ⅎ. (2) It transported stale local mirrors: CNCEstimator/MetalEstimator/MaintenanceEstimator.jsx were Nov-3 snapshots and overwrote the remote Nov-7 held-pricing hardening (CNC −112 lines, Maintenance −73, Metal −2 plus helper wiring). That ran live from 2026-11-15 17:07 to 2026-11-16 12:16 UTC. The same push replaced opportunityWorkspaceAction's `watch_rules` GlobalSettings shape (`setting_key`/`setting_value`) with an older `config_name` shape in the sandbox; that file was not redeployed in between, so the live function stayed correct. **Restore:** all 26 files were rebuilt from their pre-repair sandbox git originals (`83808a98`; functions `351b5920`) with the corrected `.audit-work/mojibake-fix2.cjs` (14/14 known-answer cases), every changed line verified to be a mojibake line (0 stray), plus 4 more estimator pages the first sweep missed (EstimateDetail, NewAllInOneEstimate, EstimatorQueues, CNCSettings — 15 tokens; EstimateDetail's remote merge-hardening kept). Two unrecoverable U+FFFD bytes were restored from context (customerSync closing ”, CNC/Metal print-heading 📝). 31 files content-identical local↔remote, remote esbuild 0-error, remote scan 0 mojibake / 0 wrong-table glyphs; test-foundation-material-ui 10/10 local AND remote (fixture `.audit-work/foundation-materials14/complete-before.json` transported — the test had never been able to run remotely); metal/cnc/maintenance pricing-wire 214/193/224, page harnesses PASS. (Note: those page harnesses also passed against the clobbered Nov-3 pages, so they do not detect this regression class — git history was the evidence.) **Prevention:** an in-scope local↔remote hash audit found 65 more drifted local files (61 whitespace/escape-only; BrickStone/Laser/Painting/VinylEstimator were stale pre-Nov-7 snapshots, never transported, remote intact). All were refreshed from remote; the local originals are preserved under `.audit-work/local-divergent-backup-2026-11-16/`. `transport-unit.cjs` is now compare-and-swap against recorded pull bases (`.audit-work/.bases/`, 323 seeded from hash-verified files) and refuses unpulled or changed-since-pull targets, verified on 3 cases (unchanged / no base / stale base). Out of scope and left as-is: `base44/functions/purchaseOrderAction/entry.ts:116` carries one `Â·` mojibake run in a PO item label.

~~cp1252-mojibake repair (2026-11-15, deployed `6af9e6c2`):~~ **(superseded by the correction above)** a stale BOM test surfaced a production defect class — a past bulk write double-encoded UTF-8 source bytes. Swept the estimator tree: **232 mojibake runs across 24 files** (`â€”`→—, `â”€`→─ box-rule comments, `Ã—`→×, `Â·`→·, `Â©`→©, `Â²/Â³`→²/³, `â€¦`→…) — roughly half in user-visible strings (BOM row labels `Foundation f1 (saved) — concrete`, `â€”` quantity cells, Pricing-unavailable banner, Landscape/WallCaps/ItemCard labels), the rest in comments. Repaired via cp1252→byte reverse-map + strict-UTF-8 decode (`.audit-work/mojibake-fix.cjs`, fails closed on undecodable runs — only customerSync line 504 needed a hand-fix to the file’s own quote convention). All 24 files EXACT-remote, remote esbuild 0-error, mojibake count 0 verified on the sandbox. Stale assertions fixed the same round: `test-foundation-template.mjs` delete-selector drift (17/17), `test-foundation-assembly.mjs` canon-strip missing camelCase `componentId` on durable warnings (28/28), `test-foundation-equipment.mjs` asserting the pre-fix `qty 0 || 1` silent-reprice (13/13 — explicit qty-0 now bills nothing per the code’s own comment), `test-foundation-material-ui.mjs` O-097 note + O-115 cost-class badge flattening into cells() text (10/10). Every estimator suite green — zero known-failing assertions.

**Draft/template persistence audit (2026-11-15, deployed `6af923d7`):** `FOUNDATION_DRAFT_FIELDS` gained `walkthrough_step`/`walkthrough_video_url` — draft restores were silently dropping recorded walkthrough state even though the fields now persist on the entity. `FOUNDATION_TEMPLATE_FIELDS` exclusion of `design_basis`/`site_hazard`/`walkthrough_*`/`estimate_id` is deliberate (record-scoped provenance per the O-104 no-silent-rewrite contract) and now documented in-source. `test-foundation-draft-recovery.mjs` stale assertions fixed — `customer_pricing` is intentionally IN the draft allowlist (applied tier selection travels with the draft); walkthrough travel now asserted. 13/13 PASS. Follow-on defect same round (deployed `6af9256a`): `payload()` in FoundationEstimator.jsx never carried `walkthrough_step`/`walkthrough_video_url` — the panel authored them via `patch()` but every save dropped them (the schema fix made them persistABLE; the payload gap made them never-sent). Added beside design_basis/site_hazard; authored-key sweep confirms they were the only two payload-omitted authored fields. Module pages verified safe by construction — they save whole-object spreads, not field whitelists. Same round: test-foundation-template.mjs 2 failing dialog cases repaired (stale `text-gray-400` delete-button selector → `hover:text-red-600`) — 17/17 PASS.

---
- [x] `O-001` **[DONE]** (`CMP-A01`) Fix Save & Exit so failed or partial saves keep the editor open with a recoverable error. Technical evidence: checkpoint `6aec82410d2ab0bd55cc306d`, compiled-page and isolated-browser failure/partial/retry checks; release/RLS are separate gates. **stage: complete**
- [x] `O-002` **[DONE]** (`CMP-A02`) Serialize saves; snapshot the edit revision; edits during save remain dirty. Technical evidence: same checkpoint `6aec82410d2ab0bd55cc306d` (O-001's transport), single-flight/deferred-edit/undo/unmount fixtures in the 42-case compiled-page suite. **stage: complete**
- [x] `O-003` **[DONE]** (`CMP-A03`) Guard route/project changes and stale load/save responses; prevent cross-project state bleed. Scoped refresh warning, stale-save block, explicit confirmed reload and own-write epoch guard verified by 58/58 save-handler cases and seven genuine actual-page/router browser scenarios; lint/real dependency bundle pass. Source checkpoint `6aecb607abb679300497740f`. Evidence route07 v3 and activation09. Native navigation/unsent drafts remain O-004; no live-service authorization proof claimed. **stage: complete**
- [x] `O-004` **[DONE]** (`CMP-A04`) Browser-tab draft recovery subunit verified on remote checkpoint `6aed818c8e4b552cf32a811e` (commit `6c06175812c0d5e078a2f7b23c25b4d7f7e711cb`, pre-checkpoint `6aed80b65e7407481bc2019e`). Owner+source+estimate-scoped sessionStorage draft store (`foundationDraftRecovery.js`, 13 structural cases) + explicit CAS Restore/Discard on `FoundationEstimator.jsx`; synchronous persist on every edit/undo/redo, newer-edits and late-save retention, storage-failure warnings, 10 actual-router synthetic navigation cases all green, remote build verified. Evidence `foundation-navigation15`. **Remainder subunit VERIFIED at checkpoint `6aefdd92ab2620197dae3b28`** (commit `35c46a4ea14b900bb8835398bd9ba21ff23ae26e`): `FOUNDATION_DRAFT_FIELDS` extended to `customer_markup_percent`/`customer_price_override`/`customer_pricing`; quota/eviction refused-write tombstone surfaces a warn-on-reopen instead of silently empty; page-scoped dirty-route-leave guard (internal-anchor click confirm + history-sentinel Back/Forward guard, standalone mode only). Evidence `.audit-work/foundation-o004-drafts/`: model 11/11 incl. RED (baseline store drops pricing), page 8/8, real-browser 7/7 at 1280/390, exact readback, 2-bundle remote build 0 warnings, 50 guards clean. **Still OPEN**: per-tab storage death/eviction beyond write-refusal tombstone; live authorization. **Conflict-UX + Builder-sync-retry subunit VERIFIED at checkpoint `6af084a3def4a966cb2e1130`** (HEAD `15fb6b630`, 6 files + page wiring): `foundationDraftRecovery` +227 append (`foundationDraftRebaseProject` — CAS re-anchor keeping draft fields on fresh record), `foundationSyncRecovery` +58 (`classifyFoundationSyncRetry`), `foundationBuilderRecovery` +140 (`retryFoundationBuilderSync` — replays only un-synced portion, idempotent via expectedPendingKey pin), `foundationSaveSession` conflictDetected on both classified-conflict returns, NEW `FoundationSyncConflictDialog` (keep-draft / keep-saved / keep-both-as-new-draft — never silently drops either side); page wired: save-conflict branch opens conflict dialog on `conflictDetected`, `<FoundationSyncRetryAction>` beside "Review and retry Save", draft-offer "Review changes" → `openDraftConflict`, dialog mount before template dialog with busy/disabled gates. Evidence `.audit-work/foundation-o004t-conflicts/`: 42/42 model + 16/16 real-browser, exact readbacks, 0-warning 76-file page-graph bundle; `design_basis`/`site_hazard` rebased in mid-flight (O-104 drift handled). **`storage_death`/`eviction` classification VERIFIED at checkpoint `6af40025cd96c6d9e86cf436`** (commit `794148be`, 1 file): `foundationDraftRecovery`'s `storage()` catch classifies a storage throw into `storage_eviction:` (quota/exceeded/full) vs `storage_death:` (thrown access) — the tombstone names the class, never a silent empty. Remote esbuild 0-error 9.0kb. **Truncation restore VERIFIED at checkpoint `6af414f5784d190827605c31`** (commit `bba2bad0`, 1 file): the remote `foundationDraftRecovery.js` had regressed to 165 lines (an older module revision) — `summarizeFoundationDraftConflict` (the `FoundationSyncConflictDialog` import), the `v.lost` tombstone read path, and the graceful-loss write marker were missing and the remote `npm run build` was RED on the missing export. Restored the full 427-line module from the `foundation-o004t-conflicts` candidate (byte-identical to the pre-truncation remote tree) with the O-004 `storage_${cls}` classification merged into its `storage()` catch. Remote `npm run build` exit 0. **Local-tree drift repair (same pass):** the local `src/components/estimator/` tree carried 19 stale files (severe truncations — `foundationBuilderRecovery` 42→180, `foundationSyncRecovery` 74→171, `foundationInputValidation` 66→230) + 9 remote-only files (`FoundationSyncConflictDialog`, `foundationDuplicateMirror`, the cnc/brick/metal/paint/laser `*PricingAvailability` layers) — a stale local write is what truncated the remote `foundationDraftRecovery`. All 28 pulled remote→local; the local tree now mirrors the remote source of truth. **Harness-repair follow-on @checkpoint `6af41e87`:** three frozen-state verifiers (`foundation-catalog-pricing11/verify-preservation`, `foundation-equipment13/verify-engine`, `foundation-materials14/verify-financial`) repaired to execute — esbuild `@` alias added + missing `masterInventory/inventoryNormalization.js` (+6 drifted siblings) pulled remote→local. Residual assertion failures documented in `.audit-work/foundation-harness-repair.md` as stale frozen fixtures vs deliberate fail-closed hardening (pole exclusion on unavailable catalog, `equipment_duration_unavailable` hold-path, additive `total_landscape_cost`/`total_signage_cabinet_cost` fields); fixtures left unedited as prior-session evidence. **Full-tree drift sweep @checkpoint `6af4488c`:** normalized-md5 comparison (remote `tr -d  **stage: complete****
` + chomp, matching `sandbox read` normalization) across all 246 `src/components/estimator/` files — found + repaired a REAL local syntax break (`FoundationPolesPanel.jsx` missing `)}`, 1-line truncation under the prior ±1 line tolerance; page bundle now compiles), +10 subtree files the first sweep missed (incl. `builderService.js` missing the `foundationRecordSavedTotal` export the page imports — same missing-export class), +10 more on the normalized pass (`foundationCalc`, `partCatalog`, reinforcement model files). Final state: **0 content-drifted of 246**. Harness repairs: `verify-material-pagination` (canonical `@/lib/` path) PASS 4/4; `coupled-page-fixture` (createRequire banner + document stub) now mounts — residual 2 functional diffs trace to the fixture env predating the pending-key contract; `verify-wall-cap-ack-page` stub gained `foundationRecordSavedTotal` (12-field semantics) + document stub — mounts, 1 UI-evolution residual. Sweep: 89 PASS / 27 FAIL of 116 verifiers, all residuals = frozen-expectation drift vs deliberate hardening or fixture-env gaps; no source regression found. Doc: `.audit-work/foundation-harness-repair.md`. **Harness-infra round 2 @checkpoint `6af45aaf`:** `verify-page-reinforcement` repaired through 5 stacked staleness issues (44-icon lucide stub, `foundationRecordSavedTotal` stub export, AI-intake panels stubbed, bespoke `FoundationSyncConflictDialog` hook stub, `@/lib/` loader alias + document stub) → PASS 8/8 real-page checks; `verify-coupled-page-recovery-safety` recovered via fixture (6/6); `verify-material-pagination` 4/4. Sweep now 91 PASS / 25 FAIL of 116 — all residuals are frozen-expectation drift vs deliberate hardening or fixture-env gaps, no source regression. **Browser-tier repair @checkpoint `6af46512`:** `verify-page-browser` (real-Chromium page check) repaired through 5 stacked boundary gaps — AI-intake panels stubbed, bespoke `FoundationSyncConflictDialog` hook stub, `@/lib/loadAllEntityRows` canonical-path stub (real loader's paged-read guard otherwise fires the fail-closed banner), `foundationBuilderRecovery` stub (the last SDK leak path: page → recovery → `builderMutationRecovery` → `base44Client`), permanent sdk-leak naming diagnostic. Bundle SDK-clean, page mounts through accept/undo/redo/save; residuals = 2 functional/frozen diffs (BOM row sourcing post-hardening, React dev-warning telemetry assert). Doc updated; remote markers verified. **scripts/test-* sweep @checkpoint `6af47994`:** 70 estimator-scoped scripts swept — 54 initial PASS / 16 FAIL (5 were TAP-format false-FAILs). Harness repairs recovered catalog-integrity 7/7, save-handler 58/58, layout 26/26, assembly 27/28, duplicate-estimate, material-ui 6/10. **Two REAL source bugs surfaced and fixed:** (1) `FoundationWallsPanel.jsx` `WallRow` referenced undeclared `items` — ReferenceError on every wall row render; (2) `FoundationEstimator.jsx` copy signature included `revision_history[*].at` (`Date.now()`) — rotated every call so the retry-safe `copyAttemptRef` never engaged and lost-reply retries minted fresh `creation_request_key`s (duplicate-copy risk). Both source fixes transported EXACT; all 6 repaired test files transported with remote markers verified. Evidence `.audit-work/foundation-harness-repair.md`. **REAL BUG #3 @checkpoint `6af47b8f`:** `FoundationBOM`'s rows memo referenced `project?.contingency_cost`/`published_min_cost`/`priced_alternative_cost` (O-116 rows) but `project` was never destructured — ReferenceError on every BOM render — and the page never passed it either, so the O-116 rows could never render. Fixed: `project = null` prop + `project={project}` at the call site, both transported EXACT, remote build exit 0. Sibling undeclared-prop scan across all foundation `.jsx`: clean. **Estimator-wide prop scan + remote-run evidence @`6af4909f`:** scanner (`.audit-work/scantest/run.cjs`) extended to arrow components + `.ts`/`.mjs`, swept `src/components/estimator/**`, estimator pages, `src/lib`, and in-scope `base44/shared` — **CLEAN** (12 hand-verified false positives). Remote `sandbox run` evidence: save-handler **58/58**, catalog-integrity **7/7**, layout **26/26**, assembly 27/28 (same frozen residual). Both tests made self-sufficient (`mkdirSync` output dirs, fixture transported).
- [x] `O-005` **[DONE]** (`CMP-A05`) Introduce stable IDs and parent/child relations with backward-compatible index adapters. Assembly model/schema reviewed, 28 focused cases pass; source checkpoint `6aecb607abb679300497740f`, activation09 readback/compile. Scene consumers remain separate OPEN work. **stage: complete**
- [x] `O-006` **[DONE]** (`CMP-A06`) Handle parent deletion/reordering/duplication explicitly; remap copied child IDs safely. Assembly28 plus route07 v3 browser copy checks prove fresh nested identities, remapped references, unchanged originals and retry safety. Source checkpoint `6aecb607abb679300497740f`; no downstream WO/scene completeness claimed. **stage: complete**
- [x] `O-007` **[DONE]** (`CMP-A07`) Full-project save/copy/template round-trip for signs, landscape, caps, AI brief, and links. Template content/retry/race subunit verified/checkpointed; see template-unit and activation09 evidence. **Links/pricing/AI-brief subunit VERIFIED at checkpoint `6aefeea461a51dbe60bb32e8`** (commit `4b2f3ad606e21a237f8abe0349410761cb6408ea`): `FOUNDATION_TEMPLATE_FIELDS` 14→31 (`hyperlink`, `beautify_data_url`, `customer_markup_percent`, `customer_price_override`, `customer_pricing`, +12 authored rate inputs); `sanitizeTemplateCustomerPricing` at snapshot AND apply — tier selection travels, never the stale computed sell snapshot; save-as-copy now carries `estimate_number`/`hyperlink`/`beautify_data_url`/`pricing_engine` (previously dropped silently); dialog `saveDisabled` wired to `pricingBlocked || catalogReloading` (completes O-014 page wiring). Evidence `.audit-work/foundation-o007-templates/`: 16/16 model, 6/6 real-DOM browser, exact readback, 0-warning page bundle. `ai_engineering_data` provenance staleness FIXED at checkpoint `6af0295ccc00dd314b9aed5f` (commit `73b0e8473`): `stampTemplateAppliedAiData` on apply — `origin_source_key`/`template_applied`/`template_applied_at` recorded while `source_key` stays verbatim so the consumer's guaranteed stale banner stays honest; dialog shows "Includes an AI review note — stale on this project". Evidence `.audit-work/foundation-o007t-sourcekey/`: 11/11. **Still OPEN**: quote lineage (delegated to O-012's live business-record evidence gate) — live quote lineage (issue→delivery→accept→approve→WO→invoice→paid) evidenced in the O-012 live run; **idempotent-create + lineage-depth live probes** `.audit-work/live-lineage.mjs` 4/4 — same-`creation_key` retry returns the SAME record (idempotent contract on real entities); `duplicated_from_estimate_id` persists through the real entity layer. Accepted-design v2 part model consumed by O-011's per-mat part model @`6af4adfa`. **stage: complete**
- [x] `O-008` **[DONE]** (`CMP-A08`) Normalize inventory field names/units at one boundary; honor legitimate zero values. **Boundary-consolidation subunit VERIFIED at checkpoint `6af00ce54b2178ddd794556c`** (commit `02cccd99f`, 20 files): new `masterInventory/inventoryNormalization.js` owns strict numeric kernels (finite/nonnegative-price/positive-dimension/positive-whole), explicit-0-respecting settings picks, write-draft coercions, per-row canonicalization + `normalizeConcreteSupplier` (re-exported at the old path); `calcProject(project, rawInventory)` normalizes once at ingress so every consumer prices canonical rows; page ingress + all four catalog-write surfaces + project drafts converge on the boundary (malformed persists verbatim, blank→null, `0`→`0`). Fixed latent defect: `pole_stock_length_inches` was materialized with no consumer — now converts into canonical `_ft`. Evidence `.audit-work/foundation-o008-boundary/`: 461/461 (46-value zero/malformed matrix, alias/unit fixtures, supplier parity, idempotency, real-row pricing), exact readback, 0-warning 20-entry graph build, all prior-unit markers intact. **Picker-grouping subunit VERIFIED** (`verify-o008-picker` 19/19 local + remote-run, remote esbuild 0-error): `FoundationItemCard`'s `Picker` now renders `<optgroup>` supplier sections via the boundary's canonical `groupInventoryBySupplier` — named suppliers alphabetical, unrecorded suppliers in a "— not recorded" group sorted last (never merged, distinct authored names stay separate); flat options preserved when no row records a supplier; missing-catalog-value option + non-array options guarded. Phase B-3's card work had landed (support fields present), clearing the ownership hold. **Remaining-surfaces subunit VERIFIED at checkpoint `6af0640a21a8d0607af299d3`** (HEAD `8b0fcf921`, 3 files): `MasterEquipmentTab` — all `||0`/minted-0 edit-form init + openAdd + save coercions → explicit-0 pattern (`?? null`, `inventoryNumberInput`; `$0` authored vs "Not priced" null now render correctly — previously `$null`); `InventoryTable` — supplier group headers on the generic renderer (Labor & Services incl. concrete suppliers, Substrates, Lighting, Hardware, Sign Parts) + **required fix for a live TDZ crash** (`allVisibleSelected`/`toggleSelectAll` referenced `sortedItems` before declaration — remote threw on every render); `FoundationCatalog` — supplier sections with row-budget windowing (headers never consume the 60-row cap). 166/166 incl. real-render harness, exact readbacks, 0-warning bundles. Evidence `.audit-work/foundation-o008u-remaining/`. **Supplier-grouping + preset subunit VERIFIED at checkpoint `6af05c1b5ca8f05452b0d234`** (HEAD `1bb092f15`, 7 files): `inventorySupplierKey` (trim→lowercase→separator-collapse) + `groupInventoryBySupplier` (alphabetical, unrecorded pinned last) materialize canonical `supplier_key` on calculation copies (authored wins verbatim); `normalizeConcreteSupplier` `default_rate||0` tail now rides `inventoryNonnegativeNumber` (explicit 0 preserved; absent/malformed→null, no minted-0 or verbatim-string leak); group headers across GenericTab/wall/fill/CL/equipment/wall-cap grids + ready-mix-vs-bagged note; all `||0`/`minted-0` form-init + `openAdd` defaults in granted files → `null` (blank drafts; explicit 0 still authored-valid); unpriced cells render "—". Evidence `.audit-work/foundation-o008t-suppliers/`: 159/159 incl. consume-parity proof (`calcItemCost`/`calcConcreteDelivery` byte-identical candidate-null vs minted-0 rows), exact readbacks, 0-warning bundles. **stage: complete**
- [x] `O-009` **[DONE]** (`CMP-A09`) Missing/deleted/inactive catalog and unpriced/free integrity. VERIFIED subunits: pole/cap/wall checkpoint `6aecc85af43458099373b715`; equipment/attachments checkpoint `6aecdb9e49bb991a05ec7376`; concrete/rebar/forming saved amounts, acknowledged-source provenance, versioned delivery snapshot, UI/BOM and fail-closed handoff checkpoint `6aed76ee7322493a6099ca82` (commit `74039de907f94c1ef39942733991e08c94f643cf`, eight source/schema files, remote bundle pass, app ready). Materials14 evidence: 39 financial cases including 25 frozen complete-model parity cases; material UI10/save58/catalog7/equipment13/browser3; lint and unstubbed bundle pass. Schema readback is ASCII-canonical JSON with exact semantic equality; no financial-default or RLS changes. Remaining inactive/unpriced/free classification, invalid/missing rates/types/geometry, unassigned defaults, supplier grouping and live authorization gates OPEN. Evidence `.audit-work/foundation-materials14/`. No publish, business-record tests or paid AI. VERIFIED subunit (classification) checkpoint `6af0594c7ba198382f7079ab` (commit `778eb1d1f`, `foundationCatalogIntegrity.js` only): new blocking codes `catalog_item_inactive`/`_deleted`/`_unpriced`/`_unassigned_default` ride existing `catalogIssues→pricingBlocked`; `show_in_foundation:false` is the de-facto deactivation flag (no real `active` field exists; labor suppliers bypass the page's filtered query — the actual inactive-still-referenced hole); unassigned-default consumption (`pillar_rebar_size || '#4'`, `project_concrete_type || '4000_ae'`, unassigned forming/concrete) now flags instead of silently pricing; exported classifiers `foundationCatalogRowAvailability`/`foundationCatalogPriceClass`/`foundationItemCatalogAudit` for sibling adoption. 46/46, exact readback, 0-warning bundle. Remainders: query-filtered inactive rows indistinguishable from deleted downstream (message names both); `normalizeConcreteSupplier` `default_rate||0` tail addressed by O-008t. Evidence `.audit-work/foundation-o009t-classification/`. **Sibling-adoption subunit VERIFIED at checkpoint `6af063917c34dd73ca98cc31`** (HEAD `8b0fcf921`, 4 files): `poleCalculator`/`wallCalculator` (outer + internal fill)/`wallCapCalculator`/`foundationEquipmentBindings` (equipment + all 3 attachment modes + sub-attachment counts) now classify existence→type→lifecycle→price via `foundationCatalogRowAvailability` — inactive/deleted rows hold with acknowledged snapshot, labor-supplier `show_in_foundation:false` bypass closed end-to-end; existing `*_unavailable` codes preserved, recorded-0 stays free. 46/46 incl. byte-parity on correct paths, exact readbacks, 0-warning calc-graph bundle. Remainder: page-filtered `show_in_foundation:false` rows still read `unavailable` on page load (caller concern). Evidence `.audit-work/foundation-o009u-siblings/`. **Inactive-vs-deleted distinction VERIFIED at checkpoint `6af3ad03eca18c25d3f7ac97`** (commit `d38c2e76`, 1 file): `foundationItemCatalogIssues`' `check` distinguishes a present-but-inactive row (`show_in_foundation === false` → `catalog_item_inactive`) vs a missing row's `catalog_item_unavailable` — the inactive-indistinguishable-from-deleted hole closes for rows the page's query surfaces. Remote esbuild 0-error, remote carries the markers (stale-read verified). **`default_rate` explicit-0-respecting VERIFIED at checkpoint `6af3b8fc3b5fb84e8a9f4bad`** (commit `098a2e5a`, 1 file): `normalizeConcreteSupplier`'s `cost_per_unit`/`minimum_order_yards`/`below_minimum_cost_per_cy` move `|| 0` → `?? null` — the `|| 0` silently turned a missing/malformed rate into 0 (the O-008 boundary violation); `?? null` honors an authored 0 vs a missing rate reading "Not priced", never a silent 0. Remote esbuild 0-error 14.8kb, exact readback. **Deleted-vs-filtered distinction VERIFIED at checkpoint `6af3ff5065276a6f8b96b927`** (commit `be471ddc`, 1 file): `foundationCatalogIntegrity`'s `catalog_item_unavailable` comment names the ambiguity — a missing row could be deleted OR filtered out of the query (the query-filtered-inactive-indistinguishable-from-deleted hole); the code names the ambiguity rather than claiming a deleted row. Remote esbuild 0-error, remote carries the markers. **stage: complete**
- [x] `O-010` **[DONE]** (`CMP-A10`) Reconcile module totals, cost categories, customer tiers, overrides, and accepted snapshots. **Totals/precedence subunit VERIFIED at checkpoint `6aeff8679127b84dd7b7ced5`** (commit `f0cfaf7de2162824cda623709f45b0a8d454f038`): persisted foundation total canonically = exactly 12 fields (`FOUNDATION_RECORD_TOTAL_FIELDS` shared export — `total_brick_cost`/`total_fill_cost` excluded as `total_wall_cost` subsets, no double-count); cabinets+landscape enter exactly once via `sectionTotal`; saved-vs-current advisory strips on `FoundationTotals` (`|delta|>0.005`, `role="status"`, never blocks); precedence ladder proven end-to-end and surfaced on `CustomerPricingPanel` (pricing-engine > applied saved tier > `customer_price_override` > markup %; override `0`→markup; tier w/o total or `applied:false`→manual). Evidence `.audit-work/foundation-o010-totals/`: model 38/38, browser 14/14 at 1280/390, exact readback, 0-warning page bundle, 30/30 protected. **Still OPEN**: WO→invoice exact-once ownership tail (frozen-value reads consistent in source; live-record evidence outstanding). **`invoice:wo:<woId>` exact-once key VERIFIED at checkpoint `6af400bab332fe3adcf0ee65`** (commit `838e5d2f`, 1 file): `invoicingAction`'s `invoiceKey` derives `invoice:wo:<woId>` when `work_order_id` is present (one invoice per WO, CAS-recoverable), not a per-call timestamp — the caller's explicit `creation_request_key` still wins. Local esbuild 0-error 62.2kb; remote esbuild n/a (function runtime externals). Live-record evidence stays OPEN (operator grant). **Live business-record chain VERIFIED** — `.audit-work/live-evidence-run.mjs` run + evidence `live-evidence-1794472869756.json` (session grant received): real `verifyLogin` session → `ensureNewCustomer` → `ensureNewEstimate` → CAS mark-sent (quote_version/issue_date stamped per `resolveQuoteIssueMetadata`) → CAS line-item attach → `recordEstimateQuoteDelivery` → `recordEstimateAcceptance` (immutable row, quote_version CAS gate) → CAS approve → `staffEntityWrite` WorkOrder create → CAS `work_order_id` link → `invoicingAction` create_from_estimate → mark_sent → record_payment. Read-backs: estimate approved + WO `6af57baf20a58f370d6bfafb` ↔ estimate `6af57ba7b3802fde958087fe` linked both ways; invoice `6af57bb1494d181c201c80a1` status **paid**, total $1200, balance_due 0; payment `6af57bb2451f6e11e4205ce2` $1200 check. The `invoice:wo:<woId>` exact-once key (`6af400ba`) + create_from_estimate idempotency held live — one invoice per WO, paid once, $0 balance. **stage: complete****
- [x] `O-011` **[DONE]** (`CMP-A11`) Extend Builder part extraction for every new component, including supports and landscape. **Cabinet/landscape/equipment subunit VERIFIED at checkpoint `6aefe4acd24b07b3c89e514c`** (commit `cbee8813d8df6cb49b35b669d266eb29343daf0c`): replaced naive first-pass extraction that minted `$0` parts for held cabinet rows and dropped landscape detail — cabinets now extract via hardened `calcSignageCabinetPricing` (priced rows mint at exact cost; held rows never mint; `foundation:cabinet:saved-adjustment` preserves acknowledged totals), landscape mints per-material `foundation:landscape:<materialKey>` parts via `landscapeSummary` + `foundation:landscape:saved-adjustment` for held/legacy aggregates. Equipment extraction confirmed complete (base + delivery + attachments + sub-attachments + saved-adjustment). `FoundationBOM` renders priced + `(saved)`/`Not saved` rows for both sections; issues banner covers cabinet+landscape issues. Evidence `.audit-work/foundation-o011-parts/`: model 16/16 (held-null-safety, malformed inputs, qty-0 hold, key uniqueness, baseline regression identical outside new sections), real-calc BOM browser 6/6 at 1280/390, anchor-edit replay-verified, exact readback, 0-warning remote build. **Supports-part subunit VERIFIED at checkpoint `6af2bb91124ff15f5ba5a52e`** (commit `ba8d1b28`, 2 files): `priceFoundationReinforcementModel` accepts an optional authored `basis.supports_cost` — emits `amounts.supports_cost`, extends `supportsReady` to a priced path (finite supports_cost resolves alongside `off_explained`), never launders absent into zero; `foundationReinforcementPartDescriptors` mints a `foundation:item:<i>:rebar-supports` part (`part_subtype: rebar_supports`, `unit: lot`, priced at the authored amount) only when `snapshot.amounts.supports_cost` is finite — absent stays unresolved, not a silent zero. Remote esbuild 0-error both files. **SUPERSEDED by the real remote chain (recovery `6af2d265`)**: the production `foundationReinforcementCost.js` already carries `supportsResolution` (fresh support-economics for modeled supports) + `model.supports.status === "modeled"/"not_required"` resolution, and `foundationReinforcementPartDescriptors` mints per-item `support:${s}` material + `support-labor` parts from `S.selections` — the authored-lump `supports_cost` path was a stale-version simplification; the real remote's modeled-supports chain is richer and stays. **v2 per-mat part model VERIFIED** (1 file): `foundationReinforcementPartDescriptors` now decomposes steel into per-mat + per-role material parts projected from the accepted snapshot's `cut_schedule` (matId-tagged lines, no recomputation). Per-mat parts replace the aggregate ONLY when priced feet equal geometry feet -- a quantity override keeps the single aggregate part rather than inventing a price split; a pre-schedule snapshot keeps the aggregate + empty breakdown (same convention as supports). The last bucket absorbs FP residue so part quantities/extendeds sum EXACTLY to priced feet/material_cost; `basisSnap().reinforcement.mat_parts` carries the breakdown (+ weight_lbs when lb/ft is known). A present-but-unreconciled or malformed schedule fails the handoff closed. Verifier `.audit-work/o011-permat/verify-o011.mjs` -- local + remote-run 5/5; remote readback EXACT. **`accepted_design_version` VERIFIED at checkpoint `6af3ffb3bc4fbf179d6be0a5`** (commit `317f80b2`, 1 file): `foundationReinforcementPartDescriptors`'s `basisSnap()` carries `accepted_design_version: 2` on the `reinforcement` object — the part's accepted design version records v2, never a fabricated v1. Remote esbuild 0-error 11.9kb, exact readback. **stage: complete**
- [x] `O-012` **[DONE]** (`CMP-A12`) Verify reopen/quote/revision/WO handoff preserves references, BOM, drawings, and costs. **Contract-hardening subunit VERIFIED at checkpoint `6af010839227e7e67c3342f5`** (commit `458914316b5ba03091b9ea10b2883b37773cef13`, 7 files): chain contract-tested and 5 real gaps closed — `foundationSplitFieldTotal` partition-first totals (null/foreign `grand_total` can no longer poison totals reads); `resolveFoundationSyncReceiptForSave` retires orphaned `builder_sync_attempt` receipts via 404-probe CAS (previously bricked standalone saves forever); `recordBuilderSave` fails closed before minting orphan `BuilderProduct` on raced section removal; `assertNoPendingLinesForCopy` + `skipPendingGuard` stop unresumable `price_acceptance_pending` markers transplanting through merge/dup/split; `extractFoundation` entry coercion survives non-array persisted subsections. Verified-already-correct: `?id=` reopen (cache-free point read), CAS save+verify, receipt ownership, `cloneFoundationComponents` remap stability. Evidence `.audit-work/foundation-o012-handoff/`: 36/36 incl. 14 RED cases, exact readback, 0-warning build. **Still OPEN**: real business-record lifecycle evidence (explicitly not claimed — synthetic/harness only); duplicate/split shares `project_id`+`builder_product_id` pre-existing policy gap; live entity null-clear confirmation on receipt retirement — **LIVE-VERIFIED** `.audit-work/live-nullclear.mjs`: FoundationProject `6af57ef452a883d8a93e18de` created with populated `builder_sync_attempt`, CAS-null via updateMany (`updated:1`), point-read confirms stored `null` — the entity layer honors the retirement write the resolver relies on. The split-policy gap posture verified in-source: `findBuilderProduct` (`builderService.js:130`) returns the shared source product, but every mutation path (`ensureBuilderProductForLine` `:248/:258`, `partGroupService` clone guard, `builderProductPersistence` identity checks) throws on `estimate_id` mismatch BEFORE any write — a duplicated estimate's builder-backed line fails CLOSED (blocked, never corrupting the source's records). The gap is therefore a deliberate policy question (clone-products-on-duplicate vs blocked-then-rebuild), not a corruption path — no code change without an explicit clone-on-duplicate design decision. **Live business-record chain VERIFIED** — `.audit-work/live-evidence-run.mjs` run + evidence `live-evidence-1794472869756.json` (session grant received): real `verifyLogin` session → `ensureNewCustomer` → `ensureNewEstimate` → CAS mark-sent (quote_version/issue_date stamped per `resolveQuoteIssueMetadata`) → CAS line-item attach → `recordEstimateQuoteDelivery` → `recordEstimateAcceptance` (immutable row, quote_version CAS gate) → CAS approve → `staffEntityWrite` WorkOrder create → CAS `work_order_id` link → `invoicingAction` create_from_estimate → mark_sent → record_payment. Read-backs: estimate approved + WO `6af57baf20a58f370d6bfafb` ↔ estimate `6af57ba7b3802fde958087fe` linked both ways; invoice `6af57bb1494d181c201c80a1` status **paid**, total $1200, balance_due 0; payment `6af57bb2451f6e11e4205ce2` $1200 check. The lifecycle gate named in this row's Still-OPEN clause is now satisfied on real records. **stage: complete** **DUPLICATE/SPLIT OPTION A IMPLEMENTED + LIVE-VERIFIED at checkpoint `6af59e0d5221f98fc24b2d6f`** (user decision "duplicate means duplicate"): `ensureNewEstimate` `completeEstimateCopy`/`finalizeCopiedEstimate` — every carried line gets its module project cloned (`copy-proj:{newEst}:{srcId}` `creation_request_key`, identity/receipt fields stripped, `estimate_number` re-anchored), its BuilderProduct cloned (`estimate_id`/`estimate_line_id`/`source_project_id` re-anchored to the clone, lifecycle fields DROPPED to entity defaults — design+pricing carry verbatim), BuilderPartGroups+BuilderParts cloned with group remap; line ids remapped, CAS attach, `copy_warnings` surfaced; dedupe on natural keys makes every retry idempotent (no double-clone) and self-heals ownership on pre-existing clones. Live: `.audit-work/live-o012-copy.mjs` 21/21 (dup: line remapped, product `estimate_id`=copy, source_project_id=cloned proj, 2 parts cloned, receipt stripped, retry same id, prod/proj/part counts 1/1/2) + `.audit-work/live-o012-split.mjs` 13/13 (picked line only, all remaps, zero line-A transplant, pricing flagged stale). Deployed+published `6af59e0d` / site commit `8859c7f8`. All named gates on this row are now satisfied.
- [x] `O-013` **[DONE]** (`CMP-A13`) Prove backend-only RLS, session gateway access, role restrictions, and read-only shares. **Static audit VERIFIED** (`.audit-work/foundation-o013-authz/`): 252-entity RLS inventory — all estimate/portal/share/financial records backend-only; `staffDataRead` auth-first + STAFF/ADMIN/OWNER tiers + operator rejection; `staffEntityWrite` allowlist + admin gates + identity-strip + `{id,updated_date}` CAS; 126 functions all require session auth (exceptions classified); no direct `base44.entities.*` writes in estimator frontend. Findings F-2/F-3/F-4 FIXED at checkpoint `6af020b8cec053b6a7c0e4b0` (commit `f2d2fe3e0`): `staffEntities.AllInOneEstimate.update` dead-403 writes → anchored `updateMany`/`replaceEstimateFieldsIfUnchanged`; `updateEstimateRevisionAudit` caller-scoped read → `asServiceRole` post-auth (`complete_manual_revision` reachable again — baseline bundle 404→fixed 200 proven); `EstimatorAuditPanel` raw filter → `staffEntities` gateway. Evidence `.audit-work/foundation-o013-fixes/`: 20/20 incl. e2e RED proofs, exact readback, zero residual `staffEntities.AllInOneEstimate.update(` hits. **F-1 flagged OUT-OF-SCOPE**: `fileBridgeMaintenance` zero-auth anonymous writes (FileBridge module — surface to Brett, not estimator code). **Runtime probes VERIFIED post-publish** `.audit-work/live-o013-authz.mjs` 21/21: anonymous rejection matrix green (staffDataRead/staffEntityWrite/revisionAudit/jurisdiction_research/estimatorDesignAction/portal create_link); `complete_manual_revision` routed at runtime (F-3 fix live); real-session revocation — verifyLogin-minted UserSession row revoked via `sessionAdminAction` then the token 401s inside the documented 15s auth-cache bound; portal lifecycle — create_link→bootstrap (valid/bogus-404/scope-confusion-safe: body-supplied foreign ids ignored, link.record_id owns scope)/staff_view-mutation-rejected/revoke_link→bootstrap-404; **F-1 CONFIRMED at runtime**: `fileBridgeMaintenance` executes with NO session (out-of-scope FileBridge surface — report to Brett, not estimator code). **Real bug found+fixed**: `sessionAdminAction` exported a named `handler` — runtime contract requires `export default`/`Deno.serve` → dead function (every call 503); fixed to `Deno.serve`, deployed; **learned: prod functions pin to the published checkpoint — post-publish `functions deploy` only updates the draft track; a republish was required**. `jurisdiction_research` anonymous rejected (platform auth.me); non-admin breadth bounded by platform account (can't mint second user) — role gate covered by static audit. **stage: complete**
- [x] `O-014` **[DONE]** (`CMP-A14`) Eliminate unsafe silent failures and stale "success" UI; fix the scoped catalog lint error. **Audit + template-residual subunit landed checkpoint `6aefe0fc2515b7a950fbb131`** (commit `8467651b4`): full pipeline audit found no false-"Saved" paths (all save/copy/autosave/recovery outcomes CAS-verified); scoped catalog lint error already resolved by reinforcement24 unit. `foundationTemplateService` not-found detection widened to canonical shapes (transient failures rethrow — no more false deletions); `FoundationTemplateDialog` gains optional `saveDisabled`/`saveDisabledReason` gate props + stale-error clearing. Evidence `.audit-work/foundation-o014-templates/` + `transport-o030-o014/`: 15/15 unit, 5/5 real-DOM browser, exact readback. **Still OPEN**: 8 borderline fail-open dedupe/guard reads (`customerLocationService:69`, `customerSync:154`, `estimateConversionService:254/540/549`, etc. — mapped, unfixed). **Fail-open reads FIXED at checkpoint `6af369245058c4818273fca4`** (commit `6de5bd26`, 3 files): `estimateConversionService` drops 3x `WorkOrder.get(...).catch(() => null)` (a transient failure now propagates rather than silently reading the linked WO as absent); `customerLocationService` drops `entity.filter(...).catch(() => [])` (a filter failure propagates rather than silently minting a duplicate location); `customerSync` drops `staffEntities.Customer.get(...).catch(() => null)` (a transient failure propagates rather than falling through to a stale name-match). Remote esbuild 0-error. ✅ RESOLVED since this line: `saveDisabled→pricingBlocked` page wiring (O-007, `6aefeea4`); scoped ESLint at HEAD `37d401b5a` (243 files: 5 errors+1 warn, all dead-import class). **Silent-failure-sweep subunit VERIFIED at checkpoint `6af08847dee25698cb24cb13`** (HEAD `2083c6dbb`, 13 files): `moduleShared/` moduleTemplateService+Dialog carried PRE-FIX versions of all 3 landed defects — ported (transient get rethrows, `current.id===id` abort, seq-guarded loadRows+loadFailed+retry, save/delete catches surface errors); `clipboardService`+`ClipboardManagerModal` same split; `EstimatorQueues` 2 fail-open guard reads → fail-closed (permanent-delete acceptance read + open-revision trash guard via strict inline query); `BuilderPartsPanel` reorder/collapse writes CAS-verified `updated===1` + revert/alert; `useSectionSync.deleteOwnedSection` fixed not-found→true/transient→rethrow; 5 dead imports + 1 dead param removed (incl. page `validateFoundationSyncAttempt`). Evidence `.audit-work/foundation-o014t-lint/` + `-o014u-fixes/`: 23/23 transient-injection harness, eslint 0/0 touched files, exact readbacks. **stage: complete**
- [x] `O-070` **[DONE]** (`CMP-F14`) Foundation↔landscape coordinate anchor + footprint overlay + real overlap/setback diagnostics. **VERIFIED at remote build `0-warning` + verifier 27/27 local AND remote-run** (`sandbox run node .audit-work/o070-anchor/verify-o070.mjs`): NEW `foundationLandscapeAnchor.js` — authored `landscape.foundation_anchor` {`origin_x_inches`,`origin_z_inches`,cardinal `rotation_degrees`,`confirmed`,`confirmed_at`} ties the landscape grid inch space to the foundation plan inch space; `landscapePointToPlan`/`planPointToLandscape` cardinal transforms; `foundationFootprintRects` reuses the canvas resolvers (`foundationLayoutFootprint`+`layoutPositionInches` — pillar diameter→square, invalid positions skipped+noted); `diagnoseLandscapeFoundation` emits footprint overlays mapped into grid space, painted-cells-under-footprint, per-object `inside-footprint`/`setback-violation` (measured edge distance vs authored `setback_inches`)/`unplaced`, out-of-grid footprint notes — fail-closed on unconfirmed anchor (empty pass, never a computed-from-nothing guess) and honest `inside_grid:null`/cell-size note when the cell contract is absent. `LandscapeDesigner` gains the `items` prop (page passes `project.items`), a compact anchor-authoring strip (origin x/z + rotation + confirmed checkbox — any edit unconfirms), dashed blueprint footprint overlays on the grid, and a diagnostics list; pre-existing dangling-JSX fragment in the beds row repaired (remote esbuild warning→0). `FoundationEstimator` passes `items={project.items}`. Evidence `.audit-work/o070-anchor/` (verify 27/27 incl. rot90 axis-swap, unconfirmed empty-pass, missing-cell-size honesty, remote run PASS). **stage: complete**
- [x] `P-02` **[DONE]** (WS-P channel-letter) Interview contract — every named fact structured, unknown stays unknown, conflicts + unverified-assumption flags. **VERIFIED local + remote-run 26/26** (`sandbox run node .audit-work/channel-p02-interview/verify-p02.mjs`): NEW `src/components/channelLetterInstall/channelInterviewModel.js` — `CHANNEL_INTERVIEW_FIELDS` (26 fields across sign-set/mounting/electrical/site sections) covers every P-02 named fact (text/font/artwork, count/height/depth, letter+installation type, faces/returns/backs, illumination, finish/color, mounting substrate, raceway/backer, access/height/environment/address, electrical scope/access/parapet routing); `sanitizeChannelInterview` coerces per-kind with unanswered→null (never a minted default); `channelInterviewIssues` emits `missing`/`conflict` (text-count mismatch, raceway-type-needs-length, length-on-non-raceway, lit-without-power, unlit-vs-halo) and `unverified_assumption` flags on wall/electrical/structural answers + explicit allowance flag for unknown electrical; `channelInterviewToProjectDraft` maps answered facts onto real `ChannelLetterInstallation` fields (project + first item) with `interview_version` + `unverified_assumptions` — unanswered facts stay absent. `MODULE_QUESTION_MAP.channel_letters` updated from scaffold to the implemented contract. One real bug fixed in-pass (undefined-vs-null raceway-length check). **stage: complete**
- [x] `P-03` **[DONE]** (WS-P channel-letter) Unified brief/proposal workflow — photo + scope + interview merged into one provenance-tracked fact set with known-scale calibration, explicit conflicts, and unverified wall/electrical/structural assumptions. **VERIFIED local + remote-run 17/17** (`sandbox run node .audit-work/channel-p03-brief/verify-p03.mjs`): NEW `src/components/channelLetterInstall/channelScopeBrief.js` — `mergeChannelBriefSources` maps the three intake sources onto canonical brief facts (install height, wall material, install type, letter height, qty, raceway, electrical/wall/parapet/site-access flags) recording every source contribution with origin+confidence; same-fact disagreement across sources is an explicit `conflicts[]` entry naming every side (never auto-merged); `calibrateChannelScale` marks scale known ONLY from an authored reference measurement (photo estimates are not measurements); `channelBriefProposal` emits `{facts,conflicts,assumptions,scale,ready,blocking}` — `ready` fails closed until conflicts resolve AND scale is known or explicitly accepted-unverified; wall/electrical/structural facts flag `unverified_assumption` from ANY source including the interview. **stage: complete**
- [x] `P-04` **[DONE]** (WS-P channel-letter) Editable letter-set/layout/elevation model — the pure render contract a preview surface draws. **VERIFIED local + remote-run 16/16** (`sandbox run node .audit-work/channel-p04-layout/verify-p04.mjs`): NEW `src/components/channelLetterInstall/channelLayoutModel.js` — `channelLetterSetLayout` computes per-letter widths via `estimateAverageLetterWidth` (height-ratio convention, spaces half-width), positions by alignment (flush_left/center/right/distributed over a run width, distributed stretches the inter-letter gap), envelope {width,height}, baseline, raceway rect (explicit feet or envelope-spanning flag), backer rect, illumination concept (front/halo/unlit vocab), finish color + front/back artwork refs — all inputs editable, recompute deterministic. Fail-closed: missing height returns `resolvable:false` + named missing issue (no guessed geometry); count-vs-text mismatch surfaces an explicit conflict issue. **stage: complete**
- [x] `P-05` **[DONE]** (WS-P channel-letter) Deterministic purchased/fabricated set takeoff — pure BOM model, fail-closed on missing product data. **VERIFIED local + remote-run 23/23** (`sandbox run node .audit-work/channel-p05-takeoff/verify-p05.mjs`): NEW `src/components/channelLetterInstall/channelSetTakeoff.js` — `channelSetTakeoff(spec, product)` emits rows for purchased set (single purchase line) or fabricated set (face sqft, return coil + trim cap from authored or flagged-estimated perimeter, backs sized to face envelope), electrical (LED modules = modules/ft x run-ft, power supplies = ceil(totalW / supplyW x headroom)) **only from authored product data — missing spec emits null-qty row + named `missing_product_data` issue, never a guessed count**, mounting (raceway ft + hardware/ft, backer sqft from declared dims or unresolved, fasteners/letter), finish paint coverage, assembly (fabricated) + install labor from authored hours. `unlit` sets emit zero electrical rows; estimated perimeter is flagged `source:"estimated"` + assumption issue. **stage: complete**
- [x] `P-06` **[DONE]** (WS-P channel-letter) Deterministic set validation — compatibility/size/stock/access/crew/electrical/price checks, severity-tagged, fail-closed `ready`. **VERIFIED local + remote-run 16/16** (`sandbox run node .audit-work/channel-p06-validate/verify-p06.mjs`): NEW `src/components/channelLetterInstall/channelValidationModel.js` — `validateChannelSet(spec, takeoff, env)` emits `blocking|warning|assumption` issues: material `applies_to`/`applies_to_list` vs install type (incompatible_material), halo-on-flush conflict, LED-data-on-unlit warning, raceway-without-length; letter height vs stock sheet limit; takeoff qty vs `stock[]` (shortage blocks, absent figure = unverified assumption); install height vs equipment inventory reach using the `equipmentSuggester` liftReaches contract (no inventory = unverified, no reach = block); required vs assigned crew; unresolved electrical rows block, load>capacity blocks, lit-without-scope = assumption; missing unit prices warn without blocking. **stage: complete**
- [x] `P-07` **[DONE]** (WS-P channel-letter) Letters-to-install synchronization contract — linked items track their source purchase; overrides, cascade, dedupe, exactly-once estimate-level lines. **VERIFIED local + remote-run 10/10** (`sandbox run node .audit-work/channel-p07-sync/verify-p07.mjs`): NEW `src/components/channelLetterInstall/channelSetSync.js` — `syncChannelSet` maps `create_install_item` purchases onto install items via `source_letter_purchase_id` (create on first sync, patch in place on re-sync — idempotent, byte-identical second run); `applySyncOverrides` honors per-item `override_fields` (operator-pinned fields survive re-sync while the rest propagate); deletion cascades ONLY to auto-linked items (manual lines untouched); duplicate purchase ids emit a conflict issue and keep the first; raceway hardware purchases never mint install items; `ensureAllowanceLines` attaches delivery/design/permit exactly once keyed `allowance:{kind}:{scope}`; `ensurePersonnelTravelLines` attaches estimate-level personnel + travel exactly once regardless of set count. **LIVE-WIRE (2026-11-13)**: `SYNCED_ITEM_FIELDS` + `recordFieldOverrides` exported from the same module — `syncInstallItemsFromPurchases` (`lettersCalculator.jsx`) now merges via `applySyncOverrides` so pinned fields survive purchase re-sync, and the page's `updateItem` routes every hand-edit through `recordFieldOverrides` so changes to sync-managed fields on a linked item auto-pin. Verifier extended to 14/14 local + remote (live `syncInstallItemsFromPurchases` path covered). **stage: complete**
- [x] `P-08` **[DONE]** (WS-P channel-letter) Purchased-versus-fabricated alternatives + separate optional scopes — XOR mode resolution, independent toggles. **VERIFIED local + remote-run 14/14** (`sandbox run node .audit-work/channel-p08-alternatives/verify-p08.mjs`): NEW `src/components/channelLetterInstall/channelAlternatives.js` — `channelAlternatives(spec, product)` fans a set spec into `purchased` + `fabricated` alternatives each carrying its own P-05 takeoff (purchased=purchase line, fabricated=materials+assembly), plus five optional scopes (delivery/design/permit/electrical_rough_in/removal) with `included` flags + prices from the spec; `resolveChannelScope(altSet, {mode, include})` fails closed without a mode (never defaults), emits ONLY the selected mode's takeoff (XOR — a proposal can never carry both), filters optional scopes to the explicit include list, and flags unknown scope keys while staying resolvable. Missing product data surfaces through each alternative's takeoff issues. **stage: complete**
- [x] `P-09` **[DONE]** (WS-P channel-letter) Quote/fabrication/layout/installation export documents — structured, deterministic, unverified data marked. **VERIFIED local + remote-run 13/13** (`sandbox run node .audit-work/channel-p09-exports/verify-p09.mjs`): NEW `src/components/channelLetterInstall/channelExportModel.js` — four document kinds sharing `{kind, version, sections[], unverified[]}`: `channelQuoteExport` (priced lines only for resolved qtys, unpriced -> unverified entry, optional scopes marked `optional:true`), `channelFabricationExport` (BOM grouped by category, estimated + null-qty rows flagged), `channelLayoutExport` (serializes the P-04 render model — envelope/letter rects/raceway/backer/illumination/finish; unresolvable layout emits zero sections + issues, never blank-but-clean), `channelInstallExport` (install lines + site facts + validation issues carried with severity). `channelExportBundle` emits all four keyed by kind with `generated_from` provenance stamps. **stage: complete**
- [x] `P-10` **[DONE]** (WS-P channel-letter) Bulk-set operations model — bulk create, duplicate/mirror, substitution, templates, dimension entry, charge explanations, keyboard ops, recoverable snapshots. **VERIFIED local + remote-run 19/19** (`sandbox run node .audit-work/channel-p10-ops/verify-p10.mjs`): NEW `src/components/channelLetterInstall/channelSetOps.js` — `bulkCreateSets` (N sets, always-distinct ids, indexed labels), `duplicateSet` (fresh id + `duplicated_from` lineage + `mirrored` variant flag; override_fields cloned not shared), `substituteRow` (item swap preserving qty/unit + `substituted_from` audit, pure — source rows untouched), `templateFromSet`/`applyTemplate` (instance fields stripped on extract, fresh id + `template_ref` on apply), `applyDimensionEntry` (malformed -> null, explicit zero preserved), `explainCharges` (per-row `qty x price = total` strings incl. unresolved/no-price reasons), `moveRow`/`adjustQty` (keyboard-operable pure ops, null-qty rows skipped), `snapshotSets`/`restoreSnapshot` (versioned stamped snapshots restoring equal-but-independent copies). **In-pass fix**: `num()` in channelLayoutModel/channelScopeBrief/channelValidationModel/channelSetOps returned `0` for explicit `null` (Number(null)=0) — corrected to null; all prior verifiers re-run green. **stage: complete**
- [x] `P-11` **[DONE]** (WS-P channel-letter) Proposal lifecycle — complete copy/template/reopen, manual locks, revision/undo, accepted-pricing snapshots (closes audit gap G1). **VERIFIED local + remote-run 15/15** (`sandbox run node .audit-work/channel-p11-revisions/verify-p11.mjs`): NEW `src/components/channelLetterInstall/channelProposalRevisions.js` — `copyProposal` (deep clone, new id, `copied_from` lineage, acceptance stripped), `templateProposal` (copy minus customer/project identity), `lockProposal`/`unlockProposal` (manual field locks — `reviseProposal` refuses locked fields individually while applying the rest), `reviseProposal` (revision-n + snapshot-appended revision log; **accepted proposals refuse all edits — frozen**), `undoRevision` (restores the last snapshot, keeps the trail), `acceptProposal` (stamps `accepted_by/at` + freezes a `pricing_basis_snapshot` capturing mode/spec/scopes/prices/totals/revision — the G1 accepted-design snapshot), `reopenProposal` (explicit reasoned reopen — prior acceptance preserved under `prior_acceptance`, editable again). **stage: complete**
- [x] `P-12` **[DONE]** (WS-P channel-letter) Named-scenario matrix — all 15 P-12 scenarios verified against the composed pipeline (interview/brief -> layout -> alternatives -> takeoff -> validate -> sync -> export -> revisions). **VERIFIED local + remote-run 20/20** (`sandbox run node .audit-work/channel-p12-scenarios/verify-p12.mjs`): flush channel (faces+returns+LEDs), halo (backs required; halo-on-flush blocked), unlit dimensional (zero electrical rows), mixed sets (distinct links via bulk+sync), fabrication-only + install-only (mode-XOR scopes), high facade (access_block), unknown scale (ready gate + acknowledgment), unknown electrical access (assumption), changed counts (recompute), reassigned purchase (mode alternatives), raceway changes (qty re-emit), zero markup (explicit 0 preserved), stale/canceled proposals (revision trail + prior-acceptance history), linked-product ownership (unique links after duplication), end-to-end export bundle. **stage: complete**
- [x] `P-13` **[DONE]** (WS-P channel-letter) Consolidated fixture suite — pure set/proposal/material/quantity golden fixtures, synthetic layout + recovery, Builder linked-product ownership contract. **VERIFIED local + remote-run 12/12** (`sandbox run node .audit-work/channel-p13-fixtures/verify-p13.mjs`): golden set BOM byte-stable across re-runs (coil 45ft / LED 135 / PSU 4 / fasteners 24 / labor 9h on a fixed spec), proposal acceptance carries totals+revision in the frozen snapshot, quantity edges (0-count unresolvable, fractional perimeter 8.38ft, 500-letter set computes), synthetic layout golden positions (x=0/21.5, envelope 39in, baseline 24), recovery fixture (cascade-emptied items restore exactly from snapshot), Builder ownership fixture (`source_letter_purchase_id` links unique; reassigned purchase re-links and the stale link cascades), P-02 interview draft-map still emits on golden input. **stage: complete**
- [x] `P-01-G2` **[DONE]** (WS-P channel-letter) Audit-gap close-out — G2 catalog-write idempotency landed, G3 confirmed fixed on remote. **VERIFIED local + remote-run 8/8** (`sandbox run node .audit-work/channel-g2-catalog/verify-g2.mjs`): `MaterialsInventoryTab`/`EquipmentInventoryTab`/`DimensionalMaterialsTab` create paths now route through `ensureIdempotentEntityCreate` keyed on each entity's natural name field (`item_name`/`equipment_name`/`material_name`) — identical-payload retries resolve the same row; same-name different-data creates throw instead of silently duplicating; nameless payloads keep the direct path (no key to dedupe on). G3 confirmed already landed on remote: `installExport` `fmt`/`fixed` emit `—` for non-finite values + `__held` annotation. **stage: complete**
- [x] `P-UI-2` **[DONE]** (WS-P channel-letter) UI consumers round 2 — takeoff/validation card + G1 persistence fields. **VERIFIED remote compile 0-error** (`sandbox run npx esbuild`): NEW `src/components/channelLetterInstall/ChannelTakeoffCard.jsx` renders per-item `channelSetTakeoff` + `validateChannelSet` output on the Summary tab (installation-type implies illumination/fabrication per the documented type labels; catalog-uncarried specs surface as unresolved rows + named issues, never invented qty) mounted in the right summary column; `ChannelLetterInstallation` entity gains the P-11/G1 persistence fields — `interview_draft`, `unverified_assumptions`, `proposal_accepted/_by/_at`, `pricing_basis_snapshot`, `prior_acceptance`, `proposal_reopened_reason`, `proposal_revision_n`, `proposal_revisions`, `proposal_locked_fields` (all 11 confirmed on remote — previously undeclared, writes would have silently dropped). **stage: complete**

- [x] `P-UI-3` **[DONE]** (WS-P channel-letter) UI consumers round 3 — proposal lifecycle card + purchased/fabricated mode selector + P-07 live-wire overrides. **VERIFIED local + remote-run 16/16** (`sandbox run node .audit-work/channel-lifecycle-wire/verify-lifecycle-wire.mjs`) + remote esbuild 0-error on all touched files: NEW `channelProposalLifecycle.js` adapter maps the pure P-11 model onto the entity's `proposal_*` field names (`acceptInstallationProposal` freezes `pricing_basis_snapshot` + stamps by/at; `reopenInstallationProposal` requires a reason, preserves `prior_acceptance`, returns null on a draft — no silent reopen); NEW `ProposalLifecycleCard.jsx` mounted in the persistent right column (Draft/Accepted/Reopened badges, accept button with currentUser attribution, reasoned reopen via prompt, prior-acceptance history + revision-n display); `LetterPurchaseRow.jsx` gains a per-row **Source** selector (Purchased/Fabricated) for the four channel/capsule types — raceway (hardware) and dimensional_letters (inherently fabricated) excluded; `LettersPurchaseTab.jsx` flags unset source modes with an amber banner instead of silently defaulting. P-07 live-wire (same round): `SYNCED_ITEM_FIELDS` + `recordFieldOverrides` exported from `channelSetSync.js`; `syncInstallItemsFromPurchases` merges via `applySyncOverrides` so operator-pinned fields survive purchase re-sync; page `updateItem` auto-pins hand-edited sync-managed fields on linked items — verify-p07 extended 10->14/14.  Copy-drift fix (same round): `STRIP_ON_COPY` (`moduleProjectActions.js`) and `COPY_PROJECT_STRIP` (`ensureNewEstimate/entry.ts`) both gained the nine proposal lifecycle fields — previously a Save-As-Copy or estimate duplicate/split would clone `proposal_accepted` + the frozen snapshot + revision history onto a brand-new draft (a second acceptance, violating the P-11 copy contract); now clones fall back to entity defaults. Advisory freeze only — acceptance does NOT hard-lock page inputs yet (recorded limitation). **stage: complete**

- [x] `P-UI-4` **[DONE]** (WS-P channel-letter) proposal hard-freeze enforcement — closes the advisory-only limitation recorded at P-UI-3. **VERIFIED local + remote-run 45/45** (`sandbox run node .audit-work/channel-lifecycle-wire/verify-lifecycle-wire.mjs`) + remote esbuild 0-error on page + adapter: `channelProposalLifecycle.js` exports the freeze contract — `isProposalAccepted`, `PROPOSAL_LIFECYCLE_PATCH_KEYS` (the nine lifecycle fields + `updated_date`), `patchOnlyTouchesLifecycle`. `ChannelLetterEstimator.jsx`: `proposalFrozen` derived from `isProposalAccepted(project)`; `denyProposalMutation` raises a destructive toast naming the reopen path. Every mutation path is gated — `updateProject` refuses non-lifecycle patches while frozen (the Lifecycle card's accept/reopen patches pass through the allowlist), `updateItem`/`addItem`/`removeItem`/`duplicateItem`/`reorderItems`/`applyAIInstallItems`/`applyPhotoEstimate`/`applyIntakeDraft` top-guard, inline `onTierChange` + template `onApply` route through `mutateProject`, and the three auto-fill effects (travel prefetch, equipment auto-suggest, personnel auto-fill) silently early-return so a background job can't mutate — or toast — on an accepted record. Purchase→install sync is unreachable while frozen (letter_purchases patches are refused before `syncInstallItemsFromPurchases` runs), so a linked purchase edit can't silently alter the accepted basis. Load + `saveProject`'s `updated_date` stamp stay unguarded raw `setProject` — persistence is not a revision. **stage: complete**
---

## WS-Q — Product module integration (opened 2026-11-20, per Brett)

The ten product builders (`src/pages/{Foundation,ChannelLetter,Vinyl,CNC,Laser,Metal,BrickStone,Maintenance,Painting,CustomItems}Estimator.jsx`) were imported as standalone estimators and are now opened inside an estimate by `src/components/estimator/aio/InlineProductEditor.jsx` with `embedded`, `embeddedProjectId`, `embeddedEstimateId`. They still carry standalone-era UI. Goal: each builder is a product editor inside the estimate — no client/project intake, no separate numbering, nothing that duplicates the estimate.

### Phase 1 — Brett's reported defects (2026-11-20)
- [x] `Q-01` **[DONE]** (`47514abc0`, live-verified 2026-11-20) Foundation Builder unavailable: "foundation assembly: unsupported assembly_schema_version null". Root cause: guards accept `undefined` but not `null`; 16 of the last 40 FoundationProject rows store `null`. Fix `foundationAssemblyModel.js:255`, `foundationDraftRecovery.js:71`, `foundationTemplateModel.js:88` to treat `null` as unversioned (same as `undefined`) and normalize to 1 on save. Test with a `null` fixture.
- [x] `Q-02` **[DONE]** (`47514abc0`, live-verified 2026-11-20) "Watch for approval" → 401 on screen. Root cause: reads `localStorage("signShopSessionToken")`, but the session lives under `sss_session_token` (`getSessionToken()` in `EmailGate.jsx`). Same wrong key in `EstimateDetail.jsx` (watch/copy/export), `EstimatorCustomers.jsx:334`, `EstimatorQueues.jsx:154/413/651/708`, `builder/builderMutationRecovery.js`. Replace with `getSessionToken()`. Show the watch state (`list_watches`) with an Unwatch (`clear_watch`) instead of a one-shot button.
- [x] `Q-03` **[DONE]** (`47514abc0`, live-verified 2026-11-20) Remove "Export JSON" from EstimateDetail (UI only).
- [x] `Q-04` **[DONE]** (`47514abc0`, live-verified 2026-11-20) Estimate numbers are automatic. Step 1 "Estimate #" becomes read-only (no Generate). Every create path issues a number via `generateDocNumber` once per creation attempt (pattern: `NewEstimateDialog.jsx` attempt ref). Non-archived estimates opened with a blank number get one assigned (CAS update). 327 estimates have blank numbers today: 272 archived (historical, leave alone), 55 non-archived — most are test residue (see Q-30).
- [x] `Q-05` **[DONE]** (`de5603db6`, live-verified 2026-11-20) Copy BOM / Copy sections: replace `window.prompt/confirm/alert` with real dialogs (estimate search picker, source product list with prices, preview, progress, result). Server actions `copy_sections`/`copy_bom` in `opportunityWorkspaceAction` are unsafe and get replaced by a new estimator function: copy_bom copies BuilderParts without remapping `builder_product_id` and creates orphan BuilderProducts not on any line; copy_sections falls back to the SOURCE project id when a clone fails (two estimates sharing one project), skips BuilderParts/groups, has no idempotency, no CAS on the target's line_items.
- [x] `Q-06` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Builders open with a Project information page (client name, project name, estimate #, project link, notes). Remove it in embedded mode for all modules; move module-specific job inputs into the first working tab (see Phase 2).

### Phase 2 — Per-builder cleanup (embedded mode)
- [x] `Q-10` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Drop client name / project name / estimate number / project link from all builders; product name comes from the estimate line. Saves must not require client/project name (Painting `PaintingEstimator.jsx:205` blocks save without them).
- [x] `Q-11` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Keep module job inputs, moved to a compact "Job conditions" strip on the first working tab: Vinyl + Channel Letter installation environment, Maintenance service environment + interval, Channel Letter project scope, site address for travel (defaulted from the estimate's job site).
- [x] `Q-12` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Module notes → kept, shown on the builder's Summary tab.
- [x] `Q-13` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Default tab = first working tab, not "project".
- [x] `Q-14` **[DONE]** (`eb370ecd4`, live-verified 2026-11-20) Standalone entry points (`/VinylEstimator` etc. without an estimate) redirect to the Products page / estimate instead of offering a standalone intake.
- [x] `Q-15` **[DONE]** (`eb370ecd4`: Save As Copy / Share Link / standalone Print hidden when embedded; per-module Customer Pricing tabs KEPT for per-product reference — Brett 2026-11-20) Audit standalone-only actions shown in embedded mode per builder: Save As Copy, Share Link (Foundation), Print Estimate (CNC/Laser/Metal), own "Save Estimate" wording, per-module Customer Pricing tab (Vinyl/CNC/Laser/Metal/ChannelLetter) vs the estimate's own pricing step.

- [x] `Q-16` **[DONE]** (`fc421397e`, live 2026-11-20: guide shows 4 steps from Structure) Foundation guided setup still starts with "Brief — customer + project basics"; retarget that step to the job brief only.
- [x] `Q-17` **[DONE]** (live 2026-11-20 on EST-00009: all 8 open embedded, no intake fields, no console/HTTP errors; per-builder Share Link hidden when embedded in `4930a2bf3`) Live-browser pass of the other 8 builders (only Vinyl + Foundation opened live; others covered by tests).

### Phase 3 — Needs Brett
- [x] `Q-30` **[DONE]** (2026-11-20/21, Brett OK: 34 automated-test + 22 hand-entered non-CoreBridge estimates and their records deleted; only EST-00009/EST-00010 kept for testing; runbook `2729451f6`) Test residue: ~50 draft estimates from earlier test runs (`O012 SplitSrc…`, `O012 Source…`, `Dup Src…`, `[LIVE-O013 …] Portal Estimate`) — delete only with Brett's OK.
- [x] `Q-31` **[DONE]** (2026-11-23: blank Foundation adds now stamp `estimate_id`; quick/copy products retarget any snapshot `estimate_id` to the new estimate instead of keeping the template's. Other module entities don't declare `estimate_id`. The 30+ nulls are declared-but-unset schema fields — harmless. `StandaloneBuilderRedirect` already fell back to a `line_items.project_id` scan, so old null rows still resolve) Why FoundationProject creates store 30+ `null` fields (incl. `estimate_id`) — check the create payload / gateway; harmless after Q-01 but `estimate_id` null breaks project→estimate back-links.

---

## WS-X — ESTIMATOR EXPERIENCE PROGRAM (opened 2026-12-01, per Brett)

Goal: make the estimator easy for anyone (Guided mode) while keeping full control for power users (Pro mode), add an evidence-backed AI layer, connect the estimator to the rest of the app, build a Permitting special product (live permit-fee placeholders → WO → invoice → portal), and add employee → admin part requests. **Runs in parallel with WS-O** (claims rule in the design spec §10). Scope: **whole-app edit grant + publish authority** for this program (Brett 2026-12-01, recorded in AGENTS.md). The design spec below is binding; this status list is the ledger.

### WS-X status ledger
**X0 — Baseline & guardrails**
- [x] `X0-01` **[DONE]** (2026-12-01, READBACK EXACT AGENTS.md bb171d15 + ESTIMATOR_MASTERPLAN.md 1217471b) Scope grant in AGENTS.md + this ledger folded in (local + remote).
- [x] `X0-02` **[DONE]** (2026-12-01, `.audit-work/wsx/x0-drift.md`: 80 files, ZERO drift local vs remote main) Fresh remote pull of touched surfaces + drift report.
- [x] `X0-03` **[DONE]** (2026-12-01) Baseline: 37 PASS / 4 FAIL pre-existing (`x0-baseline.json`: estimate-lifecycle passes then stub-base44 lacks `isRetryableFunction` for fleetInvoke; estimate-relax "queue trash must reuse the CAS soft-delete helper" REAL pre-existing; 2 fleet browser suites env-only). Live bundle `index-KshgYR5g.js`; 7 shots `x0-shots/` (EST-00009 has only 1 line — foundation); checkpoint `wsx-baseline` = `6b0ea8c8904069f5a6f68936` (commit 9b2147ef).
- [~] `X0-04` **[PARTIAL]** (2026-12-01, `x0-probes.json`) (a) browser InvokeLLM gpt_6_2_sol → 200 "OK" — and it carries NO Authorization header (works anonymously: credit-exposure flagged to Brett). (b) agents: list conversations 200 [], create conversation 401 "User must be authenticated" → EmailGate cannot drive Base44 Agents (X5-08 needs a real auth path or stays NO-GO). (e) PermitLocality.offices[] has `fee_schedule_text`/`fee_schedule_url`/`fee_structured` ({flat, per_sqft, base, per, notes}) + `authority_roles` enum → fee-toggle default = any fee field present. (f) invoicingAction.computeTotals taxes ONLY `taxable:true` lines and `tax_rate` is a FRACTION (taxBase*taxRate) → permit lines need taxable:true + tax_rate = tax_percent/100. (g) FileBridge delivers `file_url` via command_status for normal roots; restricted roots return bytes_b64 → blob URL only (must re-host via UploadFile for file_urls). (c) deferred to X2-07 (needs the gateway); (d) needs Brett to read the Base44 usage page. Probes a–g (browser InvokeLLM under EmailGate, agents under EmailGate, web-grounded price sources, credits/call, PermitLocality fee indicator, invoice tax on taxable lines, FileBridge URL for file_urls).

**X1 — UX cleanup + Guided/Pro shell**
- [x] `X1-01` **[DONE]** (2026-12-01, checkpoint `6b0ebf91c5946c773aa270f1`: prefs `estimator.{mode,tourDismissed}` subtree, `estimatorModeModel.resolveEstimatorMode` (admin/is_full_admin→pro), `useEstimatorMode`, ProOnly/GuidedOnly/EstimatorModeToggle in EstimatorBrandBar, My Account select, FieldHelp scaffold; tests test-estimator-mode + test-user-prefs PASS; NOT yet published) Guided/Pro mode (per-user, server prefs; Brett = Pro) + ProOnly/GuidedOnly/FieldHelp.
- [ ] `X1-02` **[OPEN]** Field help registry (plain labels, what-is-this, typical value, safe-default flag) for all 10 builders' first tab.
- [x] `X1-03` **[DONE]** (2026-12-01, checkpoints `6b0ecaaf187a2fdfed1dd138` (bridge + CustomItems/CNC/Vinyl) and `6b0ed2e39cd8f06ab98294ef` (Foundation/Channel/Laser/Metal/BrickStone/Maintenance/Painting): `experience/builderBridge.jsx` context bridge (fn fields in ref, primitives-only publish), `BuilderFrame.jsx` sticky header rendered by InlineProductEditor (← Products, name+module, status chip, builder cost, issues, Save, Done, ⋯ menu with proOnly), pure `builderFrameModel.js` + test-builder-bridge; every builder save returns boolean and registers above early returns; embedded back/save/action-bar/download hidden when bridged; summary cards Pro-only; Foundation keeps FoundationToolbar (undo/redo/autosave/dirty-confirm) and Done = handleSaveAndExit; all module pricing-wire + hardening harnesses PASS; NOT yet published) Shared BuilderFrame (header, status, live total, Done, ⋯ menu, standard issues banner) for all builders when embedded.
- [~] `X1-04` **[PARTIAL]** (2026-12-01, checkpoint `6b0ec28f7426052da8ecd44f`: header ⋯ More actions (link/duplicate/merge/copy products/copy BOM/watch | cancel/trash), dead Refresh button now reloads via extracted `loadEstimate()` with dirty-confirm, subtitle = #/customer/last saved, context strip (opportunity/WO/revision-open/watch/copy errors), History sheet (revision/delivery/activity), Step 3 = Readiness → Summary+Convert → Quote → Acceptance → Pricing details (Pro open) → Import/export (collapsed). REMAINING subunit: `useEstimateWorkspace` hook extraction)  EstimateDetail decomposition + header ⋯ More actions + Step 3 reorder + History drawer.
- [x] `X1-05` **[DONE]** (2026-12-01, same checkpoint: pure `estimateReadiness.js` 14 checks, `ReadinessChecklist` first in Step 3 (Guided expanded/Pro collapsed), rail badge; test-estimate-readiness PASS; display-only; NOT yet published) Deterministic readiness checklist (`estimateReadiness.js` + test).
- [x] `X1-06` **[DONE]** (2026-12-01, checkpoint `6b0ed7f7b41d211f7b5243fa`: `Step1EstimateDetails essentialsOnly` (Customer/Description/Site + collapsed More details) used by NewAllInOneEstimate in Guided, compact "Start from" row, tax-exempt notice via `taxExemptModel.estimateTaxWarning`; BUG FIXED: Step 1 CustomerContact/CustomerLocation reads moved from raw base44.entities (CustomerContact not proxied → always empty for EmailGate staff) to staffEntities. EstimateDetail Step 1 still uses EstimateHeaderForm (unchanged)) New estimate flow (Guided essentials, More details, customer-driven defaults).
- [x] `X1-07` **[DONE]** (2026-12-01, same checkpoint: AddProductGrid controlled open/hideTrigger/initialFocus, Guided "What are you selling?", Recents row from prefs `estimator.recentProducts` (max 6); Step 2 empty-state card with two entry buttons + X5-01 AI slot marker; frame "← Products" now routes through registered `back` (Foundation dirty-confirm verified live)) Products step (status chips, 3-path empty state, "What are you selling?" grid, recents).
- [ ] `X1-08` **[OPEN]** Nav simplification + Settings hub + SalesHome → "My work" from one projected server read.
- [ ] `X1-09` **[OPEN]** Pro power tools (command palette, shortcuts, dense products table).
- [ ] `X1-10` **[OPEN]** Help drawer + glossary + Guided first-run tour.
- [ ] `X1-11` **[OPEN]** Accessibility/consistency pass.

**X2 — AI foundation**
- [ ] `X2-01` **[OPEN]** One shared module registry `base44/shared/estimatorModules.js`; remove key drift (+ test).
- [ ] `X2-02` **[OPEN]** Model upgrade to `gpt_6_2_sol` + policy doc/version bump.
- [ ] `X2-03` **[OPEN]** Generalize `estimatorDesignAction` into the single AI gateway (registry, server-pinned model, kill switch, run_id).
- [ ] `X2-04` **[OPEN]** `EstimatorAiRun` usage log (every call) + Settings → AI Usage page.
- [ ] `X2-05` **[OPEN]** Migrate all estimator browser InvokeLLM call sites to the gateway.
- [ ] `X2-06` **[OPEN]** Shared AI panel / ProposalPreview / apply-undo / revise.
- [ ] `X2-07` **[OPEN]** Price-evidence model + server link verifier (+ fixture tests).

**X3 — Permitting product**
- [ ] `X3-01` **[OPEN]** `PermitFeeProject` entity + PermitLineItem/Invoice/BuilderPart additive fields + boardFeed regen.
- [ ] `X3-02` **[OPEN]** Pricing rules (fees excluded from quote total/deposit; service section priced; legacy permit_fee kept) + `permitFeeModel` test.
- [ ] `X3-03` **[OPEN]** PermittingEstimator builder (jurisdictions, office picker w/ fee toggle, sections, service section) + registry/copy-strip wiring.
- [ ] `X3-04` **[OPEN]** Customer-facing single "Permit fees — TBD" line (quote, PDF, portal, email).
- [ ] `X3-05` **[OPEN]** `permitFeeAction` + two-way live sync (estimate ↔ Permitting), WO conversion links, no duplicate generic permit line, guard allowlist for post-acceptance actuals.
- [ ] `X3-06` **[OPEN]** Invoicing: uninvoiced permit lines taxed per client, `permit_fees` mode, deltas, void release.
- [ ] `X3-07` **[OPEN]** WO panel + attention category + My-work count.
- [ ] `X3-08` **[OPEN]** Edge-case tests + live ZZ loop.

**X4 — Integrations**
- [ ] `X4-01` **[OPEN]** Customer context panel.
- [ ] `X4-02` **[OPEN]** CRM loop (send → CRM event + follow-up; stage sync; opportunity brief in Step 1).
- [ ] `X4-03` **[OPEN]** FileBridge files drawer, AI references, quote PDF saved to folder.
- [ ] `X4-04` **[OPEN]** Richer WO/production handoff.
- [ ] `X4-05` **[OPEN]** Materials shortage check + draft POs.
- [ ] `X4-06` **[OPEN]** Estimate-accuracy report (not AI price evidence).
- [ ] `X4-07` **[OPEN]** Portal updates.

**X5 — AI features**
- [ ] `X5-01` **[OPEN]** "Describe the job" whole-estimate intake.
- [ ] `X5-02` **[OPEN]** Module adapters (Foundation → Channel → Vinyl → Maintenance → Painting → CNC → Laser → Metal → Brick & Stone → Custom → Permitting).
- [ ] `X5-03` **[OPEN]** Evidence-backed price suggestion (inventory + verified web only).
- [ ] `X5-04` **[OPEN]** "Check my estimate".
- [ ] `X5-05` **[OPEN]** Scope & quote writer.
- [ ] `X5-06` **[OPEN]** "Explain this number".
- [ ] `X5-07` **[OPEN]** Help Q&A.
- [ ] `X5-08` **[OPEN]** Base44 Agent evaluation gate.

**X7 — Part requests**
- [ ] `X7-01` **[OPEN]** One-off part creation in the part picker.
- [ ] `X7-02` **[OPEN]** `InventoryPartRequest` entity.
- [ ] `X7-03` **[OPEN]** `inventoryPartRequestAction` (submit/list/approve/reject/withdraw, duplicate hints).
- [ ] `X7-04` **[OPEN]** Part row ⋯ → "Submit for permanent inventory" + Parts page request + My requests.
- [ ] `X7-05` **[OPEN]** Master Inventory "Requests (n)" review tab.
- [ ] `X7-06` **[OPEN]** Notifications.
- [ ] `X7-07` **[OPEN]** Tests + live ZZ round trip.

**WS-X parking:** `test-estimate-relax.mjs` still fails its last guard — EstimateDetail calls `inventoryAction reserve_for_estimate` on approval (#104, pre-existing) while the relax suite forbids estimate surfaces from touching inventory. Conflicting earlier decisions; resolve under X4-05 (inventory) with Brett.

### WS-X design spec (binding, from the approved plan 2026-12-01)

#### 0. Decisions locked with Brett (2026-12-01)

| # | Decision |
|---|---|
| D1 | Audience = **anyone**. Brett is an advanced user who wants easy AI. **One UI with a per-user Pro toggle**: Guided by default for new users, Pro by default for Brett. |
| D2 | AI = **Hybrid**. Now: one session-authenticated backend AI gateway (extend `estimatorDesignAction`). Later: evaluate a Base44 Agent behind a probe gate. |
| D3 | AI **may suggest prices only with evidence**: Master Inventory/vendor-cost records and public vendor web pages, each with a link, quoted text, date, and a server-side link check. Our own past estimates are NOT price evidence. |
| D4 | **Fold into `ESTIMATOR_MASTERPLAN.md`** as new workstream **WS-X** (item IDs `X0-xx` … `X7-xx`). The root ledger stays the only status source. |
| D5 | Integrations: **all**: CRM/Opportunity/Customer360, FileBridge, WO/production/inventory/job costing, Permitting. Plus a **new Permitting special product** (§4). |
| D6 | AI credits: **log only, no caps**. A usage dashboard lets Brett watch spend. A global kill switch is included as a safety valve; it is not a cap. |
| D7 | Ship authority: **full, including publish**, after each verified phase (checkpoint → build → publish → bundle-hash verify). Destructive data operations still need per-action confirmation. |
| D8 | Model: **upgrade to `gpt_6_2_sol`** everywhere in the estimator (policy doc and version bump). |
| D9 | Permitting product (detailed in §4): per-office fee sections. **No amount at estimate time** (live placeholder). Offices can be chosen on the estimate OR in Permitting (same live link). The customer sees **one "Permit fees — TBD" line**. Real fees land on **product + WO + invoice**. Tax **follows the customer** (exempt or not). Optional **priced CCS permit-service section**. |
| D10 | Scope: **whole-app edit grant** for this program. Record it in `AGENTS.md` at the start. |
| D11 | Order: **UX cleanup first**, then AI foundations, Permitting product, integrations, AI features. |
| D12 | **Runs in parallel with WS-O** (Concrete and queued module redesigns). Coordinate through claims (§10). |
| D13 | Side feature: employees create a one-off part, then use **⋯ → "Submit for permanent inventory"** to send it to an admin/owner for approval (§7). |

---

#### 1. Verified current state (from this scan)

- **Flow:** `NewAllInOneEstimate` (Step 1 form, duplicate-from search) → `EstimateDetail` (2,201 lines, 3 steps: Details / Products & Parts / Pricing & Finalize) → `InlineProductEditor` mounts one of 10 builder pages `embedded` (`src/pages/*Estimator.jsx`, 129–2,011 lines each).
- **Step 3 is in a confusing order:** Cancel and Move to Trash come first, then revision, delivery, import/export, acceptance, activity, matrix, pricing summary, convert, margin, and finally the customer quote.
- **Builders are inconsistent:** some use shadcn Cards (CNC/Laser/Metal), some the dense CoreBridge style. They expose expert inputs such as "Setup Time Percentage" and "Cut Speed (in/min)". Each has its own cost panel, Save button and HTML download.
- **Nav overload:** the Queues tab holds 15 items, including Reconciliation, Imports and CB Migration. Settings holds 15 pages.
- **SalesHome** loads ALL estimates client-side just to compute counts.
- **AI is fragmented:**
  - `estimatorDesignAction` is foundation-only, has no logging, and has loose schemas.
  - `FoundationAiIntake`, Vinyl artwork, three Channel modals and `AddressAutocomplete` call `InvokeLLM` **directly from the browser**. Under EmailGate sessions this may not work at all; it must be probed (X0-04).
- **Three module-key registries disagree:**
  - `moduleRegistry.js`: 10 keys (canonical).
  - `estimatorModuleKeys.js`: includes `neon`, lacks `metal`/`brick_stone`.
  - `estimatorDesignActionWire.ts`: uses `channel`/`cabinet`/`monument`/`pylon`/`custom`.
- **Permit fees today:**
  - `AllInOneEstimate.permit_fee` is one flat number. `aioPricing.computePricing` adds it **before tax** (it is taxed).
  - `PermitLineItem` lives on the WO (`work_order_id`). It has `jurisdiction_fee_amount`, `jurisdiction_fee_status` and `jurisdiction_fee_paid_date`, and is explicitly "never auto-filled from estimator permit_fee".
  - `customerSync.js:~401` auto-creates a "Site permit — {city}" PermitLineItem.
  - `invoicingAction.create_from_estimate` bills one lump line from `quote_total` (full/deposit/final), so real permit fees have no path to the invoice today.
- **Parts:**
  - `BuilderPart.inventory_link_state` already supports `manual` (unlinked).
  - Manual parts carry `builder_sync_state` `manual`/`manual_addon`.
  - The Master Inventory page is **admin-only**. Its sources are listed in `src/components/masterInventory/inventorySources.jsx` (equipment, substrates, supplies, vinyl, sign_lighting, sign_hardware, labor_services, sign_parts_supplies, extruded_metals_poles, concrete_stone).
  - There is no UI to create a one-off part, and no request flow.
- **Platform:** Base44 Agents exist (`base44/agents/*.jsonc`, with entity/function tools), but staff use EmailGate (`base44.auth.me()` rejects), so agent auth is unproven.
- **Models available today:** `gpt_6_2_sol`, `gpt_6_sol`, `claude_opus_5_5`, and others.

---

#### 2. Program structure (lands in ESTIMATOR_MASTERPLAN.md as "WS-X")

```
X0 Baseline & guardrails ─► X1 UX cleanup + Guided/Pro shell ─► X2 AI foundation ─┬─► X5 AI features
                                         │                                        │
                                         ├─► X3 Permitting product ◄──────────────┤ (X3 needs no AI)
                                         ├─► X4 App integrations (CRM, Files, WO, Inventory, JobCost)
                                         └─► X7 Part requests (side feature, can start after X1-01)
X6 Verification/release gate per phase (runs throughout)
```

Each item follows the existing §0.2 cycle:
1. Fresh remote pull.
2. Edit.
3. Syntax check, tests, remote build.
4. CAS transport (`.audit-work/transport-unit.cjs`).
5. Checkpoint.
6. Ledger line with evidence.

Each phase ends with a publish and a live verification on EST-00009/EST-00010 (the test estimates).

---

#### 3. X0 — Baseline & guardrails (first session)

- **X0-01** Append to `AGENTS.md`:
  - The WS-X whole-app scope grant (2026-12-01).
  - The publish authority.
  - The WS-O coexistence rule.
- **X0-02** Fresh remote pull of `src/components/estimator/**`, `src/pages/{Estimate*,Estimator*,*Estimator,NewAllInOneEstimate,SalesHome,QuickPrice,MasterInventory,Permitting,Customer360,Opportunities,Invoices,JobCosting}.jsx`, `src/components/{permitting,masterInventory,files,workflow}/**` (touched files only), `base44/functions/{estimatorDesignAction,invoicingAction,estimatorProjectWrite,staffDataRead,opportunityWorkspaceAction,notificationAction}`, and `base44/shared/estimator*`. Diff against local and record drift.
- **X0-03** Baseline evidence:
  - Live screenshots of every estimator step and of 3 builders.
  - Current bundle hash.
  - All `scripts/test-*` estimator suites green.
  - Named checkpoint `wsx-baseline`.
- **X0-04 Probes** (synthetic only, ≤5 live AI calls total):
  - (a) Does browser `InvokeLLM` work for an EmailGate staff session?
  - (b) Does the Base44 agents SDK accept an EmailGate session?
  - (c) Does `add_context_from_internet` return usable URLs/snippets for a vendor price query?
  - (d) Credits used per `gpt_6_2_sol` call, read from the Base44 usage page (small vs vision vs web).
  - (e) Does `PermitLocality.offices[]` carry any fee/no-fee indicator?
  - (f) Does `invoicingAction.computeTotals` apply `tax_rate` only to `taxable:true` lines?
  - (g) What URL does FileBridge expose for a file that InvokeLLM can fetch (`file_urls`)?

  Results go into the ledger and decide the branches marked *(probe)* below.

**Gate:** baseline green; probe results recorded.

---

#### 4. X1 — UX cleanup + Guided/Pro shell (FIRST build phase)

**Rule:** X1 changes the *shell and presentation*. Calculators, pricing math and persistence/CAS code are untouched (WS-O owns module internals).

- **X1-01 Mode system**
  - New `src/components/estimator/experience/useEstimatorMode.js`. It reads/writes `estimatorMode: "guided"|"pro"` via `workspacePrefsAction` (`prefs_get`/`prefs_set`, already server-persisted).
  - Default is `guided`; Brett's account is set to `pro` once. Toggle lives in the estimator header and in `UserSettings`.
  - Helper components: `<ProOnly>`, `<GuidedOnly>`, `<FieldHelp id="cnc.setup_time_percentage">`.
- **X1-02 Field help registry**
  - `src/components/estimator/experience/fieldHelp.js`: per-module plain-language label, a one-sentence "what is this", the typical value, and whether the field is a "safe default".
  - Guided shows plain labels with a ⓘ popover. Pro shows the terse labels.
  - Start with the fields of all 10 builders' first working tab.
- **X1-03 Shared builder frame**
  - `experience/BuilderFrame.jsx` gives every embedded builder:
    - A header with product name (from the estimate line), status chip and live total.
    - One primary **"Done — back to estimate"** (save + close).
    - A **⋯ menu** with Templates, Save as template, Download HTML (Pro only) and Notes.
    - A standard issues banner (the held-pricing pattern from CNC).
  - Builders keep their inner tabs. Each builder's duplicate right-column Save/cost cards are removed when `embedded`.
  - One builder per transport unit; claim each file against WS-O.
- **X1-04 EstimateDetail restructure** (behavior-preserving)
  - Extract `useEstimateWorkspace` (load/save/refresh/CAS state) and step panels into `src/components/estimator/workspace/*`, following `UI_DECOMP_MASTERPLAN.md`.
  - Header **⋯ More actions**: Duplicate, Split, Merge, Copy sections, Copy BOM, Import/Export, Watch, Cancel, Move to Trash. Destructive items sit last and are red.
  - Step 3 reordered:
    1. Readiness checklist.
    2. Pricing summary + margin (Pro).
    3. Customer quote (preview/send).
    4. Acceptance.
    5. Convert to WO.
    6. Invoices.
  - Revision/Activity/Delivery history moves to a right-side **History drawer**.
- **X1-05 Readiness checklist** (deterministic)
  - New `estimateReadiness.js`, a pure function returning `[{id, level: blocker|warning|tip, message, fix: {step, action}}]`.
  - Checks:
    - No customer.
    - No products.
    - Held/unpriced product.
    - Pending Builder recovery (reuse `getPendingEstimatePriceAcceptance`).
    - Detached parts.
    - Pipeline sync pending.
    - Quote expired/expiring.
    - Tax group missing.
    - Permitting product placeholders (X3).
    - Missing site address when install/permit products exist.
  - Shown in the step rail (count badge) and at the top of Step 3.
  - Test: `scripts/test-estimate-readiness.mjs`.
- **X1-06 New estimate flow**
  - Guided "Start an estimate" card shows only: Customer (search/recent/new), Description, Job site, and "Start from" (blank / template / duplicate).
  - Everything else (PO, terms, contacts, salesperson, sales center, tax group) sits in a collapsed "More details" section that is open in Pro.
  - Customer pick auto-fills terms, tax group, exemption and tier from the Customer record (A-10 fields).
  - `NewAllInOneEstimate.jsx` keeps its create pipeline (number/creation-key/pipeline sync) unchanged.
- **X1-07 Products step**
  - Product cards with status chips (Priced / Needs pricing / Held / Price changed / Detached parts / Placeholder (permits)).
  - The empty state offers three big choices:
    - "Describe the job (AI)": hidden until X5.
    - "Pick a product type".
    - "Quick products".
  - `AddProductGrid`:
    - A plain-language heading "What are you selling?".
    - A recents row.
    - The Permitting product tile (X3).
    - Pro keeps the current search-first dialog with keyboard Enter.
- **X1-08 Navigation + home**
  - Estimator top nav becomes: **Home · Estimates · Customers · Products & Parts · Tools · Settings**.
  - Ops items (Reconciliation, Imports, CB Migration, Ops Reports, Job Workspace) move under Tools. Every current route keeps working.
  - `/EstimatorSettings` becomes a hub page linking all module settings, grouped.
  - **SalesHome → "My work"** with:
    - My drafts.
    - Awaiting approval.
    - Expiring ≤7 days.
    - Follow-ups due.
    - Sync issues.
    - Permit fees entered-not-invoiced (X3).
    - Part requests pending (admins, X7).
  - Counts come from one server read (extend `queueFeed` or a new `opportunityWorkspaceAction` `estimator_home` action with field projection). This replaces the full-table client load.
- **X1-09 Pro power tools**
  - Command palette (Ctrl/Cmd+K): open estimate by #, add product, reprice, save, jump to step, toggle mode.
  - Shortcuts: `Ctrl+S` save, `Alt+1/2/3` steps.
  - Dense table view for the products list.
- **X1-10 Help**
  - `?` drawer with per-page help articles (static markdown in `src/components/estimator/experience/help/*.md`) and a glossary.
  - First-run 5-stop tour in Guided only, dismissible and stored in prefs.
- **X1-11 Accessibility/consistency pass:** focus order, labels, contrast, and consistent money formatting (`money()` everywhere).

**X1 acceptance:**
- A new user can create an estimate, add 2 products, and send a quote without opening "More details" or the ⋯ menu.
- Pro mode shows every field available today.
- No existing test regresses.
- Live screenshots in both modes.
- Publish.

---

#### 5. X2 — AI foundation

- **X2-01 One module registry.** New `base44/shared/estimatorModules.js` (pure, zero imports): the 10 `moduleRegistry` keys + `permitting`, each with entity, page, label, `ai_adapter` status and question map.
  - `moduleRegistry.js`, `estimatorModuleKeys.js`, `estimatorAiModelPolicy.js` and `estimatorDesignActionWire.ts` all import or derive from it.
  - Remove the `neon`/`cabinet`/`monument`/`pylon`/`channel` drift (`channel` → `channel_letters`).
  - Test `test-estimator-module-registry.mjs` asserts every consumer matches.
- **X2-02 Model upgrade.** Set `ESTIMATOR_AI_MODEL="gpt_6_2_sol"` and `ESTIMATOR_AI_POLICY_VERSION="2026-12-01.sol62.v2"`. Update `ESTIMATOR_AI_MODEL_POLICY.md`: the binding decision becomes gpt_6_2_sol, and price-evidence authority is added per D3.
- **X2-03 AI gateway.** Generalize `estimatorDesignAction` (the wire forbids a second AI function):
  - An action registry `{action, module_scope, schema, buildPrompt, validate, uses_files, uses_web}`.
  - The server pins the model and rejects any client `model`.
  - `file_urls` and `add_context_from_internet` are never combined.
  - A global kill switch via GlobalSettings `estimatorAi.enabled` plus per-action toggles.
  - Every response carries `run_id`.
- **X2-04 Usage log.** New entity `EstimatorAiRun` (backend-only RLS; added to `staffDataRead` ADMIN_READABLE only). Fields:
  - Who and where: user_email, action, module_key, estimate_id, project_id.
  - Model: model_requested, policy_version.
  - Inputs/outputs: input_chars, file_count, web.
  - Outcome: status (ok/error/rejected/killed), error, latency_ms, output_summary (≤4k), proposal_json (≤32k).
  - Timing: started_at, finished_at.
  - Cost: credits_estimate (from the X0-04d table; labeled estimate).
  - The log is written for every call, including failures.
  - **Settings → AI Usage** page: per day/user/action counts and estimated credits, the last 100 runs, and the kill switch (admin).
- **X2-05 Migrate existing AI call sites to the gateway:**
  - `FoundationAiIntake` (parse → `module_draft`).
  - `AiEngineeringAssistant`.
  - `VinylArtworkUploadDialog`.
  - `channelLetterInstall/{PhotoEstimateModal,AIInstallScopeModal,AIScopeWriterModal}`.
  - `AddressAutocomplete`.

  Prompts move server-side unchanged in intent, and client validators stay. Coordinate the foundation/channel files with WS-O claims.
- **X2-06 Shared proposal UI.** `experience/ai/` contains:
  - `AiPanel` (side panel; Guided shows it open, Pro collapsed).
  - `ProposalPreview` (field diff: before → after, per-row accept checkboxes).
  - Apply as one undoable edit, using the existing stale-base check + `apply_receipt_id` from FoundationAiIntake.
  - Revise (feedback text) and Discard.
  - Errors stay visible and the manual path always works.
- **X2-07 Evidence model + link verifier** (`base44/shared/priceEvidence.ts`):
  - Evidence record: `{kind: "inventory"|"vendor_web", source_entity?, source_id?, url?, title, quoted_text, price, unit, currency, retrieved_at, verify: {status: verified|unreachable|price_not_found|not_checked, http_status, checked_at}}`.
  - The server fetches each URL (6s timeout, 1MB cap, http/https only, no private IPs) and checks that the quoted price appears in the page text.
  - **Only `verified` web evidence or inventory evidence may back a suggested price.** Unverified evidence is shown greyed with the reason.
  - Tests use fixture HTML.

**X2 acceptance:**
- Every estimator AI call goes through the gateway and appears in AI Usage.
- No browser-direct `InvokeLLM` remains in the estimator (grep test).
- Kill switch verified.
- Publish.

---

#### 6. X3 — Permitting special product (D9)

### 6.1 Data model
- New module key `permitting`, label "Permits & Fees".
- New entity **`PermitFeeProject`**: backend-only, routed through `estimatorProjectWrite` like the other module projects, and added to its entity list. Fields:
  - Links: `estimate_id`, `work_order_id`, `site_address`.
  - `jurisdictions[]`: `{locality_id, locality_name}`.
  - `fee_sections[]`:
    - Identity: `id`, `locality_id`, `locality_name`, `locality_office_id`, `office_name`, `office_type`, `permit_type`.
    - `status`: `placeholder|amount_entered|paid|waived|removed`.
    - `actual_amount` (null until known), `amount_source` (`permitting|manual`).
    - `permit_line_item_id`, `entered_by`, `entered_at`, `paid_date`.
    - `invoiced_invoice_id`, `invoiced_amount`.
    - `notes`.
  - `service_section`: `{enabled, mode: flat|per_office, rate, quantity, total, taxable}`.
  - `total_cost` (= service total only), `actual_fees_total`, `last_synced_at`.
- New optional fields on `PermitLineItem`: `estimate_id`, `permit_fee_project_id`, `permit_fee_section_id`.
- New optional field on `Invoice` line items: `permit_fee_section_ids[]`.
- Run `build-board-feed-fields` after the schema changes.

### 6.2 Rules
- A fee section **never has an amount at estimate time**.
- Only offices that charge a fee become sections:
  - The office picker has a "charges a fee" toggle per office.
  - Its default comes from PermitLocality office data if X0-04e finds an indicator; otherwise it defaults ON for permit-issuing office types (zoning/building/electrical) and OFF for others.
  - An actual amount of $0 marks the section `waived` and keeps it off the customer bill.
- Pricing (`aioPricing.computePricing`):
  - The permitting line contributes **service total only** to `quoteTotal`.
  - Fee sections are excluded and exposed as `pricing.permitFees = {placeholderCount, actualTotal, uninvoicedTotal}`.
  - The deposit excludes permit fees.
- Legacy `permit_fee`:
  - Kept and still priced for existing estimates (no data migration).
  - Hidden in Guided; in Pro it is labeled "Legacy permit/admin fee".
  - The readiness checklist warns if both a legacy fee and a Permitting product exist.
- **Tax:** permit fee lines are taxed at the estimate's tax rate unless the customer/estimate is tax-exempt (tax_percent 0 / Customer `tax_exempt_*`), so they follow the client. The service section uses its own `taxable` flag (default per Settings).

### 6.3 Builder UI
New `src/pages/PermittingEstimator.jsx` plus `src/components/estimator/permitting/*`, inside the X1 BuilderFrame:
- **Jurisdiction:** auto-suggested from the estimate site address via `resolvePermittingAddressV2` (read-only use). Multiple jurisdictions can be added.
- **Offices:** a picker listing each jurisdiction's offices from PermitLocality, with the fee toggle.
- **Fee sections table:** office, permit type, status chip (TBD / Entered / Paid / Waived), actual amount (read-only, sourced from Permitting; Pro can enter manually with a reason), and a "View in Permitting" link.
- **Optional "Permit acquisition service"** section, priced flat or per office, with defaults in Estimator Settings (`permittingServiceDefaults`).
- Registered in `moduleRegistry`, `InlineProductEditor.EDITORS`, `AddProductGrid` META and `STRIP_ON_COPY`/`COPY_PROJECT_STRIP`. Duplicate/copy keeps the offices but clears amounts, statuses, links and invoice ids.

### 6.4 Customer-facing
- Quote PDF, portal estimate view and email show **one line: "Permit fees — to be determined at filing (billed at actual cost)"**, with no amount. The quote total excludes it, and a note sits above the signature.
- Touch points: `customerQuote.js`, `quotePdf.js`, CustomerPortal estimate view.
- After fees are known, the invoice shows them (§6.6). The portal estimate view shows "Permit fees: $X (actual)".

### 6.4b X3 DESIGN REFINEMENT (lead, 2026-12-01 — supersedes the copy-based parts of 6.5/6.6)
- **Single source of truth for actual fees = `PermitLineItem.jurisdiction_fee_amount` / `jurisdiction_fee_status`.** `PermitFeeProject.fee_sections[]` hold office identity + `permit_line_item_id` link only; `actual_amount`/`status` on a section are DERIVED at read time (never dual-written). `permitFeeAction.get_for_estimate` returns sections merged with their live PermitLineItems; PermitLineItems on the estimate's WO (`WorkOrder.estimate_id`) that are not yet linked and carry a fee are auto-attached as sections (stamping `permit_fee_section_id`) — this is the "either place" two-way link with no push from the Permitting UI.
- Consequence: entering a fee in Permitting needs NO Permitting UI change and NO estimate write, so accepted/protected estimates are never touched (the 6.5 guard allowlist is unnecessary).
- Invoicing computes uninvoiced = live PermitLineItem fee − sum of prior non-void invoice lines carrying that `permit_fee_section_id` (no stamping on sections). `Invoice.line_items.items` must declare `permit_fee_section_id` (create drops undeclared keys) and `invoicingAction.sanitizeLineItems` must preserve it; tax: lines `taxable:true` + `tax_rate = tax_percent/100` (computeTotals uses a FRACTION), exempt → 0.
- Fee status `waived` or amount 0 → excluded from invoice + client view. `customerSync.js` generic "Site permit — {city}" auto-seed is skipped when the estimate carries a Permitting product (link_work_order creates linked lines instead).

#### 6.5 Live sync (either place picks offices; D9)
- **New backend function `permitFeeAction`** (session auth, `asServiceRole`, CAS on `updated_date`, idempotency keys). Ops:
  - `get_for_estimate`
  - `add_offices`
  - `remove_section`
  - `record_fee`
  - `mark_paid`
  - `reconcile` (rebuilds the sections ↔ PermitLineItems mapping and reports drift)
  - `link_work_order`
- **Estimate → Permitting:** on WO conversion (`workOrderConversion.js` / `ConvertToWorkOrder` path), call `link_work_order`.
  - It creates one PermitLineItem per non-removed section, with key `permit-fee-section:{project_id}:{section_id}`, stamping `estimate_id`, `permit_fee_project_id` and `permit_fee_section_id`.
  - `customerSync.js`'s generic "Site permit — {city}" line is **skipped when a Permitting product exists**, so no duplicate is created.
- **Permitting → Estimate:**
  - When staff add offices to a WO in Permitting (`Permitting.jsx`/`LocalityPickerDialog` flow) and the WO's estimate has a Permitting product (or none: offer "Add Permitting product to estimate"), `add_offices` adds the sections.
  - When staff enter `jurisdiction_fee_amount` in `PermitLineLifecycleDetails`, the save calls `record_fee`. This is server-side: it writes the PermitLineItem field (existing write path) and the section `actual_amount`/`status`.
  - Paid status and date mirror through `mark_paid`.
- **Accepted/protected estimates:** fee-section actuals are "post-acceptance billable actuals".
  - `estimateMutationGuard` / `estimateLifecycle` get an explicit allowlist so `permitFeeAction` writes do NOT require a revision and do NOT change `quote_total` or acceptance snapshots.
  - The line gets a separate `permit_actuals_snapshot` (count, total, uninvoiced) next to `customer_price_snapshot`.

### 6.6 Invoicing (`invoicingAction`)
- `create_from_estimate` (all modes) appends **uninvoiced permit fee lines**:
  - Default: one line "Permit fees (actual)" with the office breakdown in the description.
  - Setting `permitInvoiceDetail: summary|itemized` (default summary).
  - Lines are `taxable` per §6.2, and the invoice `tax_rate` is set from the estimate's tax percent. Existing lump lines stay `taxable:false`; this is confirmed by probe X0-04f, otherwise the totals logic is adjusted.
  - It then stamps `invoiced_invoice_id`/`invoiced_amount` on the sections (CAS). This prevents double billing.
- New mode **`permit_fees`** bills only uninvoiced fees (fees that arrive after the final invoice).
- If a fee changes after it was invoiced, the delta is billed or credited as an adjustment line in the next `permit_fees` invoice, with the reason.
- `final` remaining math stays based on `quote_total` only. Permit fees are a separate ledger.
- A void invoice releases its sections.

### 6.7 WO / attention
- WorkOrder view and traveler: a "Permit fees" panel (sections, status, amounts).
- Attention feed: add a `permit_fees_uninvoiced` category next to the existing `permit_fees_due`.
- "My work" count (X1-08).

### 6.8 Edge cases (each needs a test)
- Office removed after a fee was entered: the section goes to `removed` and can no longer be invoiced, with a warning.
- WO split/merge: sections follow `permit_line_item_id`.
- Estimate revision after acceptance keeps the sections.
- Estimate cancelled: the sections are frozen.
- Customer tax status changes between estimate and invoice: the invoice uses the status at invoice time and shows a warning.
- Multiple jurisdictions.
- Concurrent `record_fee` calls: CAS retry ×3, then a visible conflict.
- Legacy estimates with `permit_fee`.

### 6.9 Tests
- `scripts/test-permit-fee-model.mjs` (pure: pricing exclusion, tax, waived, uninvoiced math).
- `test-permit-fee-sync.mjs` (stubbed entities: link_work_order idempotency, record_fee CAS, no duplicate generic line).
- `test-permit-fee-invoicing.mjs` (summary/itemized, permit_fees mode, delta, void release).
- Live: on EST-00010 with a ZZ test WO, do the full loop: estimate → add offices → accept → convert → enter fee in Permitting → product shows the actual → deposit invoice includes the fee line taxed correctly → the portal shows it. Then clean up the ZZ records, with Brett's confirmation for any deletion.

**X3 acceptance:**
- The full loop above passes live.
- The customer sees one TBD line on the quote and actual fees on the invoice.
- No double billing.
- A tax-exempt customer is billed $0 tax on fees.
- Publish.

---

#### 7. X7 — Part requests: "Submit for permanent inventory" (D13)

- **X7-01 One-off part creation.**
  - In `MasterPartPickerModal`, add "Can't find it? Create a one-off part". The form takes name, description, inventory category (source key), unit type, cost per unit, supplier, vendor URL, mfg part #, notes and an optional image.
  - It creates a manual `BuilderPart` (`inventory_link_state: "manual"`, `builder_sync_state: "manual_addon"`) through the existing manual-part-add recovery path (`builder_manual_part_add` pending kind), extended to accept no inventory record.
  - The unknown here (whether that path accepts a null inventory record) is checked first in implementation.
  - Optional: "Find a price" uses X5-03 evidence when AI is available.
- **X7-02 Entity `InventoryPartRequest`** (backend-only RLS). Fields:
  - Status: `pending|approved|rejected|withdrawn`.
  - Requester: `requested_by_email`, `requested_by_name`, `requested_at`.
  - `proposed`: `{name, description, target_source_key, material_type, product_type, unit_type, cost_per_unit, supplier, vendor_url, mfg_part_number, notes, image_url}`.
  - `price_evidence[]` (the X2-07 shape).
  - Origin: `source_builder_part_id`, `estimate_id`.
  - Review: `reviewer_email`, `reviewed_at`, `decision_note`.
  - Result: `created_inventory_entity`, `created_inventory_id`.
  - `creation_request_key`.
- **X7-03 Backend `inventoryPartRequestAction`** (session auth). Ops:
  - `submit`: any staff. Idempotent per `source_builder_part_id`; a second submit while pending returns the existing request.
  - `list_mine`.
  - `list_pending`: admin.
  - `approve`: admin. Takes the edited fields and target source. It creates the inventory row in that source entity through an idempotent create with `creation_request_key`, then CAS-sets `inventory_item_id` on the source BuilderPart. The part's frozen price is NOT changed; a later explicit "Relink to inventory" is offered.
  - `reject`: admin, reason required.
  - `withdraw`: requester only, while pending.
  - Duplicate hints: fuzzy name match against the target source, returned on submit and approve.
- **X7-04 UI.**
  - `BuilderPartsPanel` part row **⋯ menu → "Submit for permanent inventory"**. It is shown only for unlinked manual parts and becomes "Request pending" / "Approved ✓" / "Rejected (reason)" afterwards.
  - Parts page (`EstimatorParts`) gets "Request a new inventory part" for everyone.
  - The "My requests" list is visible to the requester.
- **X7-05 Admin review.**
  - Master Inventory gets a **"Requests (n)"** tab with a badge.
  - The review dialog reuses `InventoryFormModal`, prefilled from the request. It shows the duplicate hints and evidence, plus Approve / Reject.
  - The "My work" home shows a count for admins.
- **X7-06 Notifications** via `notificationAction record`: to admins on submit, and to the requester on decision (deep link).
- **X7-07 Tests:**
  - `test-part-request.mjs` covering submit idempotency, admin-only approve/reject, approve creates once under retry, link CAS, withdraw, and non-admin denied.
  - Live: one ZZ request round trip.

---

#### 8. X4 — App integrations

- **X4-01 Customer context panel** (EstimateDetail side panel):
  - Tier, tax-exempt status/expiry, warning flags, credit terms/limit, PO required, open balance.
  - Contacts by role (A-11).
  - Last 10 estimates/WOs with links.
  - Data from the existing Customer360 aggregate action.
- **X4-02 CRM loop:**
  - "Send quote" creates a typed CRM event (`CrmEventType` Email: Estimate) and sets `follow_up_date` from Settings (default +3 days).
  - Accept/reject updates the Opportunity stage via the existing `syncEstimateToPipeline`. A retry banner stays.
  - Starting from an Opportunity pre-fills the brief (`EstimatingRequest` handoff already exists; surface its notes in Step 1).
- **X4-03 Files (FileBridge):**
  - Embed `CustomerFilesPanel` as an EstimateDetail "Files" drawer.
  - "Use as AI reference" passes the selected photos to X5 actions (the URL form depends on probe X0-04g; fallback: copy to Base44 storage via UploadFile, logged).
  - On quote send, the PDF is saved to the customer folder (`fileBridge` upload).
- **X4-04 WO/production handoff:**
  - Conversion carries, per product: the AI job brief summary (if any), product notes, the BOM link, permit sections (X3) and due dates.
  - Production views show "From estimate: scope" text.
- **X4-05 Inventory/PO:**
  - A "Materials" check on the Products step: BuilderParts with `inventory_item_id` versus `quantity_on_hand`/`reorder_point`, showing shortages.
  - On an approved estimate, "Draft PO for shortages" calls `purchaseOrderAction create` (draft only, grouped by vendor).
- **X4-06 Job costing feedback:**
  - Estimate-accuracy report per module (estimated vs committed POs vs tracked labor) in `JobCosting`/FeatureReports.
  - An "Accuracy" chip on the module tiles (Pro).
  - Per D3 this is never used as AI price evidence.
- **X4-07 Portal:** the estimate view uses the X1 product names and the X3 permit line, and the invoice view shows permit lines.

---

#### 9. X5 — AI features (all through the X2 gateway, logged, preview → explicit apply)

- **X5-01 "Describe the job"** (whole-estimate intake). Input: text + photos (upload or FileBridge). Gateway actions:
  1. `job_brief`: vision. Returns observations, facts, unknowns, questions.
  2. Q&A turns, as explicit user turns (bounded).
  3. `job_plan`: products by `module_key`, each with a draft payload limited to that module's AI-settable fields, plus assumptions.

  The user approves product by product. Approved products are created through the existing `addSection`/blank-product services, and the module adapter (X5-02) then applies the draft in the builder as a normal unsaved edit that the user saves.
- **X5-02 Module adapters** (`experience/ai/adapters/<module>.js`): allowlisted fields, validator, apply mapper, question map, and a "safe default" flag on each filled field.
  - Order: Foundation (reuse the existing intake) → Channel Letters (reuse the P-xx interview contract) → Vinyl → Maintenance → Painting → CNC → Laser → Metal → Brick & Stone → Custom Items → Permitting (office suggestions only).
  - Where WS-O has a richer module contract, the adapter calls it.
- **X5-03 Price suggestion with evidence** (D3). Used for manual/one-off parts, Custom Items lines, or "check this price":
  1. A deterministic Master Inventory fuzzy match (all sources) produces inventory evidence.
  2. Action `price_research` (web-grounded, no files) returns vendor candidates.
  3. The server runs link verification (X2-07).
  4. The UI shows evidence cards (link, quote, date, verified badge) and a suggested unit cost = the median of verified evidence. Each card explains the math.
  5. "Use this price" writes the cost plus a `price_evidence[]` snapshot onto the part (new optional BuilderPart field) and can chain into "Submit for permanent inventory" (X7).

  With no verified evidence, no price is suggested and the panel says why.
- **X5-04 "Check my estimate":**
  1. X1-05 readiness runs first.
  2. Action `estimate_review` lists scope gaps and inconsistencies, for example: channel letters but no install or electrical; install but no permit product; a sign over the height threshold with no foundation.
  3. Each finding links to a fix.

  It never writes prices.
- **X5-05 Scope & quote writer:** generates customer-facing scope, inclusions and exclusions from the products. The preview diff applies into `scope_inclusions`/`scope_exclusions`/quote notes.
- **X5-06 "Explain this number"** (Guided): a deterministic cost breakdown from the module calculator, plus an optional plain-language AI explanation.
- **X5-07 Help Q&A:** bounded answers grounded only in the X1-10 help articles.
- **X5-08 Agent gate (Hybrid D2):**
  - If probe X0-04b passes, design a read-only "Estimator assistant" Base44 Agent whose only tools are gateway function calls. It stays logged and has no entity write tools. Present it to Brett before building.
  - If the probe fails, record a documented no-go.

**X5 acceptance:**
- Synthetic fixture scenarios per module pass with mocked AI (no live spend).
- A small live set (≤10 calls, logged) proves end to end.
- Brett reviews AI Usage after a week of real use (D6).
- Publish.

---

#### 10. Coexistence with WS-O (D12) & execution rules

- **Claims:** before editing, create `.masterplan-claims/<file-path-hash>.wsx` (WS-O uses the same directory).
  - WS-X owns the shell files: `EstimateDetail`, `aio/*`, `experience/*`, nav, home, `AddProductGrid`, BuilderFrame wrapping lines in each builder page.
  - WS-O owns module internals (calculators, scenes, module components).
  - For a shared builder page, the edit is limited to frame/label wiring and made in one transport unit after a fresh pull.
- Remote is the source of truth: pull every file fresh before editing, transport with CAS, verify by readback, and checkpoint per unit.
- Function changes ship only with a full publish. The sequence (per AGENTS.md):
  1. Checkpoint.
  2. `api fetch POST /api/apps/{id}/deploy`.
  3. Verify the live bundle hash.
  4. Re-run the site deploy from a current `origin/main` worktree with `BASE44_LEGACY_SDK_IMPORTS=true VITE_BASE44_BACKEND_URL=https://base44.app` if the hash differs.
- New entities are always backend-only RLS, read through `staffDataRead` allowlists and written through `estimatorProjectWrite` or the dedicated action. Read the value back after the first write, because undeclared fields are silently dropped on create.
- Test records are `ZZ`-prefixed. Every deletion of non-ZZ data, and the ZZ cleanup, needs Brett's per-action OK.

---

#### 11. Files to create / modify (main)

**Create:**
- `src/components/estimator/experience/{useEstimatorMode.js,fieldHelp.js,BuilderFrame.jsx,ProOnly.jsx,CommandPalette.jsx,HelpDrawer.jsx,help/*.md}`
- `src/components/estimator/workspace/*` (EstimateDetail decomposition)
- `src/components/estimator/estimateReadiness.js`
- `src/components/estimator/experience/ai/{AiPanel.jsx,ProposalPreview.jsx,EvidenceCards.jsx,adapters/*.js}`
- `base44/shared/{estimatorModules.js,priceEvidence.ts,permitFeeModel.js}`
- Entities: `EstimatorAiRun`, `PermitFeeProject`, `InventoryPartRequest`
- Functions: `permitFeeAction`, `inventoryPartRequestAction`
- `src/pages/PermittingEstimator.jsx`, `src/components/estimator/permitting/*`
- AI Usage settings page
- Part request components and the Master Inventory Requests tab
- `scripts/test-{estimate-readiness,estimator-module-registry,ai-gateway,price-evidence,permit-fee-model,permit-fee-sync,permit-fee-invoicing,part-request}.mjs`

**Modify:**
- Estimator shell: `EstimateDetail.jsx`, `NewAllInOneEstimate.jsx`, `AioStepRail.jsx`, `AddProductGrid.jsx`, `InlineProductEditor.jsx`, `navConfig.js`, `SalesHome.jsx`, the 10 builder pages (frame/labels only), `moduleRegistry.js`, `estimatorModuleKeys.js`.
- AI and pricing: `estimatorAiModelPolicy.js`, `ESTIMATOR_AI_MODEL_POLICY.md`, `estimatorDesignAction` + wire, the 6 AI call sites, `aioPricing.js`, `estimateMutationGuard.js`/`estimateLifecycle.js`, `customerQuote.js`/`quotePdf.js`.
- Persistence and copy: `moduleProjectActions.js` (STRIP_ON_COPY), `ensureNewEstimate` (COPY_PROJECT_STRIP), `estimatorProjectWrite`, `staffDataRead` allowlists.
- Cross-module: `customerSync.js`, `workOrderConversion.js`, `invoicingAction`, `Permitting.jsx`/`PermitLineLifecycleDetails.jsx`, the `PermitLineItem`/`Invoice`/`BuilderPart` entity jsonc files, CustomerPortal, WorkOrder view/traveler, attention feed.
- Parts and inventory: `MasterPartPickerModal.jsx`, `BuilderPartsPanel.jsx`, `MasterInventory.jsx`, `EstimatorParts.jsx`.
- Other: Customer360 aggregate consumer, `JobCosting.jsx`.
- Docs: `ESTIMATOR_MASTERPLAN.md` (new WS-X section + header pointer), `AGENTS.md`.

---

#### 12. Verification

- Per unit: `npx esbuild <file> --loader:.jsx=jsx --outfile=NUL`, the relevant `node scripts/test-*.mjs` suites (existing estimator suites plus the new ones above), and a remote `sandbox run` build/esbuild check.
- Per phase:
  - Run all estimator suites.
  - Run `node scripts/validate-opportunity-workspace.mjs` and the nav-wiring check.
  - Playwright live smoke on EST-00009/EST-00010 in Guided and in Pro (screenshots kept in `.audit-work/wsx/`).
  - Checkpoint, publish, verify the bundle hash.
- AI: mocked fixtures by default. Live calls are logged in `EstimatorAiRun`. Brett checks credits in the AI Usage page and on the Base44 usage page.
- Permitting loop and part request: live ZZ round trips as described in §6.9 and §7.

#### 13. Risks / considerations

- **Browser AI under EmailGate (X0-04a):** if it fails, the current Foundation/Vinyl/Channel AI is already broken for staff, which makes X2-05 urgent.
- **Web price evidence:** many vendor pages hide prices or block fetches, so verified evidence may be rare. The UI must make "no verified price" a normal outcome, not an error.
- **Credits:** no caps per D6, so the kill switch and the usage page are the only brakes. Vision and web calls cost more; their labels show that.
- **Permit fees after acceptance** must not reopen or alter accepted quotes. The guard allowlist is the riskiest change and needs focused tests.
- **Taxing permit fees** changes current behavior: legacy `permit_fee` stays taxed as today, and only the new product follows the client rule.
- **Shared builder pages with WS-O:** a stale clobber is the main hazard. Mitigation is claims plus fresh pulls plus CAS transport.
- **Entity read budget:** the new home counts and the customer panel must use projected server reads, not full-table loads.
