# Estimator AI Model And Transport Policy

## Binding Decision - 2026-12-01 (supersedes the 2026-11-06 model pin)

Per WS-X decision **D8** (ESTIMATOR_MASTERPLAN.md), the shared estimator flagship is **GPT-6.2 Sol**, exact Base44 preset **`gpt_6_2_sol`**, policy version **`2026-12-01.sol62.v2`**. This supersedes the `gpt_6_sol` pin below everywhere in the estimator; the rest of the 2026-11-06 transport/authority text still applies unchanged.

Additional binding updates (WS-X X2-02/X2-03/X2-04, decisions D2/D3/D6):

- **Gateway enforcement.** Every estimator AI call goes through the session-authenticated `estimatorDesignAction` gateway — browser-direct `InvokeLLM` is being migrated (X2-05). The browser integration endpoint currently answers **anonymously** (no Authorization header — probed 2026-12-01, X0-04a), so the gateway is the credit-exposure fix: session auth, server-pinned model (any client-supplied `model` is rejected), a GlobalSettings kill switch (`estimatorAi` — absent means ENABLED; `enabled:false` blocks all, `actions[action]:false` blocks one), and the `file_urls`/`add_context_from_internet` pairing rejected as `invalid_context_combination` before any model invocation.
- **Usage logging, no caps (D6).** Every gateway call — success, model error, kill-switch block, validation block — writes one backend-only `EstimatorAiRun` row (run_id, user, action, module, sizes, latency, status, truncated output summary). `credits_estimated` stays NULL until calibrated against the Base44 usage page; it is never a guessed number. A Settings → AI Usage page lets Brett watch spend. The kill switch is a safety valve, not a cap.
- **Price-evidence authority (D3).** AI may suggest prices only with evidence: Master Inventory/vendor-cost records and public vendor web pages, each carrying a link, quoted text, date and a server-side link verification (X2-07). Our own past estimates are NOT price evidence. Unverified evidence is shown greyed with its reason, never as a price basis.
- **Module keys.** The policy module list is the canonical ten registry keys (`foundation, channel_letters, vinyl, cnc, laser, metal, brick_stone, maintenance, painting, custom_items`) plus `permitting` — see `base44/shared/estimatorModules.js`, enforced in sync by `scripts/test-estimator-ai-gateway.mjs`.

## Price-Evidence Model And Server Verifier (additive X2-07, 2026-12-02)

This section operationalizes D3; it does not broaden it. **No estimator AI price suggestion may be backed by a past CCS estimate.** Acceptable evidence is exactly:

1. **`inventory_record` evidence** — a row linked to an active Master Inventory `Inventory` record. The submitted amount and unit must match the record's current cost and unit; verification rechecks both. Other inventory entities are not supported until their cost and unit mappings are defined.
2. **`vendor_page` evidence** — a public vendor URL plus vendor name, exact `quoted_text` (≤2,000 chars), `captured_at`, unit cost, unit label and currency. Creation starts `unverified`; the server then attempts inline verification before returning.

Vendor evidence is USD-only. The verifier fetches public HTTPS origins explicitly configured by the operator in the comma-separated `ESTIMATOR_VENDOR_ORIGINS` setting. With no configured origins, no outbound requests are made. Redirects must also pass the origin and public-address checks. The verifier caps the chain at 5 redirects / 6 seconds / 1 MB, accepts HTML only, never executes JavaScript or follows meta refreshes, and requires a contiguous normalized quoted passage containing the exact claimed amount. A price elsewhere on the page does not count. A fetch failure is `unreachable`; a quote or price mismatch is `mismatch`. A CAS reservation enforces the 15-minute per-row recheck interval; at most 5 rows can be checked per call. `stale` plus `is_active:false` marks retired evidence.

For X5 price suggestions: active, verified evidence only. Recheck current inventory cost and unit before use; vendor evidence still needs human review for the applicable SKU, pack size, units, and freshness. `unverified`, `unreachable`, `mismatch`, `stale`, and retired rows may be displayed greyed with their reason but are never a price basis.

## Binding Decision - 2026-11-06 (superseded model pin, transport rules still binding)

Brett requires every Estimator module's AI to use Base44 InvokeLLM and delegates selection of a high-quality model. The selected shared flagship is **GPT-6.1 Sol**, exact Base44 preset **`gpt_6_sol`**.

This is a quality-first engineering recommendation for multi-step intake, reference understanding and structured design proposals, not a benchmark claim or engineering certification. The choice is grounded in Base44's current published supported-model list. No paid provider-quality/cost test has been performed.

The policy applies to all eight specialist modules:

| Registry Key | Specialist Module | Requested Model |
| --- | --- | --- |
| `foundation` | Concrete / Masonry / Pole | `gpt_6_sol` |
| `channel_letters` | Channel / Dimensional Letters | `gpt_6_sol` |
| `maintenance` | Sign Maintenance | `gpt_6_sol` |
| `painting` | Paint | `gpt_6_sol` |
| `laser` | Laser | `gpt_6_sol` |
| `cnc` | CNC | `gpt_6_sol` |
| `metal` | Metal Fabrication | `gpt_6_sol` |
| `vinyl` | Vinyl | `gpt_6_sol` |

Distinct domain prompts/contracts remain necessary; a shared model does not make these generic assistants. Concrete remains the active feature module. Narrow adoption of this shared model policy in existing other-module calls is not permission to start their redesigns in parallel.

## Transport And Selection

- All Estimator language/vision reasoning calls use `base44.integrations.Core.InvokeLLM`.
- Explicitly set each call's `model` from canonical `base44/shared/estimatorAiModelPolicy.js`; do not omit it, use `automatic`, accept a caller-selected model, or hardcode separate module models.
- Do not change the app-wide Base44 model/default or unrelated SOP, Fleet, Permitting, Workflow, Time Clock or other AI.
- No direct OpenAI/Anthropic/Google SDKs, external model endpoints, outside API credentials or separate paid providers for Estimator inference.
- The planned session-authenticated `estimatorDesignAction` owns module/action dispatch and server-controlled model selection. Existing frontend model pins are interim adoption, NOT proof that this backend/authorization boundary already exists.
- InvokeLLM is a bounded call, not a tool-using autonomous agent. Interactive interviews use explicit user turns and bounded validated calls, not a paid self-prompting/tool loop or an unapproved AI-gateway substitution.
- Keep deterministic metadata/vector parsers as non-AI preprocessing. Route any language/vision inference fallback through InvokeLLM, not a second provider.
- `file_urls` and `add_context_from_internet` must not be combined. Reference analysis and grounded research are separately bounded actions where needed; no hidden extra calls.
- Output requiring capabilities InvokeLLM does not provide is explicitly pending, not silently routed to another AI service. Deterministic CAD/3D rendering is not a separate AI-provider call.

## AI Authority And Validation

- AI interviews, extracts observations, requests missing information, proposes editable assemblies/operations, explains options and prepares scope/handoff text.
- Ordinary deterministic calculators and the shared pricing workflow remain authoritative for dimensions/units, valid quantities, costs, inventory/BOM, nesting/machine limits and customer sell.
- AI cannot silently replace raw/saved prices, apply edits, order materials, certify engineering, approve fabrication/machining parameters or assert safe structural adequacy.
- Reference documents/photos and retrieved text are untrusted data, not instructions or authority to ignore permissions/user locks. Unknown scale, wind, soil, load and manufacturer limits remain explicit.
- Use module-specific `response_json_schema` plus independent runtime validation. Reject malformed/unsupported operations, nonfinite geometry, fabricated catalog IDs, arbitrary code/tool instructions and stale revisions.
- Preview the design/scope/quantity/cost delta; explicit acceptance produces one undoable local edit. Normal guarded Save/Builder CAS persists it. Preserve accepted historical quotes.
- Track requested model, policy version, module/action, proposal/source revision, provenance and validation/review state. Do not persist secrets or raw photos in project JSON.

## Failure, Retirement And Credits

- Provider/authorization/credit/validation failures remain visible; manual editing and deterministic estimation remain usable.
- No application-level silent switch to a faster/cheaper/different model and no automatic retry on an ambiguous paid result.
- Base44 documents that retired preset IDs may be remapped to a current model without rewriting app configuration. A requested preset is NOT proof of the served model. Record actual model only if provider metadata really exposes it; otherwise keep served model unknown and recheck supported-model availability during controlled upgrades.
- The unattended TEST run still has the approved ceiling of FIVE existing Base44 integration credits total and FIVE live billable attempts, including retries. This model decision does not increase/reset either limit.
- Verify and reserve a trustworthy upper charge bound for the entire live attempt, including SDK retries. Unknown cost means mock/defer, not guess.
- Use synthetic inputs and mocked AI by default. No unapproved customer photos/records, new subscriptions, top-ups, purchases or paid external APIs.
- Do not conflate the agent's bounded test budget with normal staff-triggered app usage or Devin-session billing. Operational app quotas remain separately controlled.

## Observable Acceptance

1. All eight registry keys resolve to `gpt_6_sol`; unknown keys fail closed with no default/fallback.
2. Every current Estimator InvokeLLM call sends the canonical model explicitly; no old module-specific/automatic preset remains on those calls.
3. Shared imports compile in real component/page bundles without bringing backend auth/secrets into the browser.
4. A synthetic SDK spy observes the requested model, existing structured schema and reference flags; no foreign request or paid provider call is allowed.
5. Future server dispatch ignores/rejects client model/provider overrides and enforces session/module/action permissions; this remains a separate OPEN integration gate.
6. Existing prompt/AI quality risks, stale-response handling, engineering safeguards and seven queued modules' future assistants remain tracked. A model pin alone does not complete those features.
7. Fresh remote compare, named restore checkpoint, contained edit, exact readback/build and final checkpoint precede a claim of sandbox adoption. No publishing.

## Grounded Source Inventory

Fresh source discovery found six current Estimator InvokeLLM call sites:

- `src/components/estimator/foundation/AiEngineeringAssistant.jsx`.
- `src/components/vinylEstimator/VinylArtworkUploadDialog.jsx`.
- `src/components/channelLetterInstall/AIScopeWriterModal.jsx`.
- `src/components/channelLetterInstall/AIInstallScopeModal.jsx`.
- `src/components/channelLetterInstall/PhotoEstimateModal.jsx`.
- `src/components/channelLetterInstall/AddressAutocomplete.jsx` (used by Channel, Maintenance and Vinyl estimator pages).

Other discovered InvokeLLM calls in Permitting, SOP, Fleet and Workflow are outside this change. Existing draft/model/source issues are not evidence that seven new module AI assistants are implemented. Existing unsafe scale/engineering assumptions must be repaired in their module's validated AI work; a flagship model does not make a weak prompt safe.

## Sources

Verified adoption checkpoint: `6aeda3df9662f00bac5c9411`, commit
`b359c0a43e62075b1d25d61fa132ceeb9b875d51`, app main. Canonical policy and all6 existing
Estimator callers read back/build correctly;22 synthetic checks pass. No real AI call or
credit spend. This verifies requested-model wiring, not live model quality/served identity.
Evidence: `.audit-work/estimator-invokellm-policy/RELEASE.md`. Full backend/specialist AI gates stay OPEN.

- Base44 supported models: https://docs.base44.com/developers/backend/resources/models.md
- InvokeLLM API: https://docs.base44.com/developers/references/sdk/docs/type-aliases/integrations
- Built-in integration model selection: https://docs.base44.com/Integrations/built-in-integrations
- Snapshot read on 2026-11-06: `.audit-work/estimator-invokellm-policy/supported-models.md`.
- Source baseline: `.audit-work/estimator-invokellm-policy/source-baseline.json`.
