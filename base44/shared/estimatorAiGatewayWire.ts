// estimatorAiGateway dispatch wire
// (WS-X X2-03a) — pure TS, ZERO imports, NO IO. Bundles clean for the Deno
// base44 functions runtime and the Vite frontend (frontend-shared-modules
// allowlist), same style as estimatorDesignActionWire.ts.
//
// What this does: `estimatorDesignAction` is the SINGLE estimator AI gateway —
// every estimator AI call (the four legacy design actions AND the generalized
// actions the browser InvokeLLM call sites migrate to in X2-05) dispatches
// through the action registry below. The registry is the type/doc-level
// contract: which actions exist, whether they are module-scoped, and which
// context kinds they may carry. The server (entry.ts) owns prompts, schemas,
// the pinned model, the kill switch and the EstimatorAiRun log — this wire
// never invents those.
//
// ---------------------------------------------------------------------------
// The file/web rule (binding)
// ---------------------------------------------------------------------------
// An action may allow file_urls OR web context (add_context_from_internet) but
// NEVER both in one call — the model policy doc forbids the pairing because
// reference analysis and grounded research are separately bounded actions.
// The registry enforces it structurally: no action definition may set both
// allowFileUrls and allowWebContext (the gateway test asserts this), and the
// server rejects any single CALL that carries both, before any model
// invocation, with { ok:false, error:"invalid_context_combination" }.
//
// ---------------------------------------------------------------------------
// Registry grounding (2026-12-02 — read from the live browser call sites)
// ---------------------------------------------------------------------------
//   action                call site / reality
//   --------------------  --------------------------------------------------
//   reference_analysis    legacy estimatorDesignAction lane — reference photo
//                         urls ARE passed to the model as file_urls.
//   next_questions        legacy lane — text only.
//   propose               legacy lane — text only.
//   revise                legacy lane — text only.
//   module_draft          estimator/foundation/FoundationAiIntake.jsx —
//                         free-text foundation/pole draft parse (text plus
//                         structured scene/catalog/prior-draft context; no
//                         files — reference photos remain inert evidence refs).
//   artwork_extract       vinylEstimator/VinylArtworkUploadDialog.jsx —
//                         UploadFile then InvokeLLM with file_urls:[file_url]
//                         (artwork dimension extraction).
//   photo_estimate        channelLetterInstall/PhotoEstimateModal.jsx —
//                         file_urls:[file_url] (site-photo takeoff).
//   install_scope_write   channelLetterInstall/AIInstallScopeModal.jsx —
//                         rawText and/or mockup file_urls (files optional,
//                         web-less). NEVER web.
//   scope_write           channelLetterInstall/AIScopeWriterModal.jsx —
//                         rawText only, no files, no web.
//   address_lookup        channelLetterInstall/AddressAutocomplete.jsx —
//                         LLM fallback behind the placesAutocomplete proxy;
//                         query text only, no files, no web.
//   engineering_assist    estimator/foundation/AiEngineeringAssistant.jsx —
//                         the request is built by foundationAiReview.js with
//                         NO file_urls today: reference photo urls ride inside
//                         the prompt JSON as inert text (the model cannot see
//                         image bytes that way). allowFileUrls is true so the
//                         X2-05 migration MAY promote reference photos to real
//                         file_urls (vision input) without a contract change;
//                         files remain optional, never required.
//
// Reality deviations from the original X2-03 brief, documented:
//   - install_scope_write is "web-less" but NOT file-less: mockup images ride
//     file_urls in the live call site, so allowFileUrls is true.
//   - engineering_assist does not send file_urls in the live call site (see
//     above); the capability is allowed, not required.
//   - price_research is the only web action. The no-files-plus-web invariant
//     is structural and enforced before dispatch.

export type EstimatorAiActionName =
  | "reference_analysis"
  | "next_questions"
  | "propose"
  | "revise"
  | "module_draft"
  | "artwork_extract"
  | "photo_estimate"
  | "install_scope_write"
  | "scope_write"
  | "address_lookup"
  | "engineering_assist"
  | "job_brief"
  | "job_plan"
  | "price_research"
  | "estimate_review"
  | "quote_scope_draft"
  | "explain_estimate_number"
  | "estimator_help_qa";

export type EstimatorAiActionDef = {
  action: EstimatorAiActionName;
  /** True when the call must carry a module_key that resolves to a canonical
   *  estimator module (resolution happens server-side via estimatorModules —
   *  this wire is zero-import and never duplicates the alias map). False when
   *  the action is module-agnostic (module_key optional, still validated when
   *  supplied). */
  moduleScoped: boolean;
  /** True when the call MAY carry file_urls (urls, never bytes). Files are
   *  never required unless the action prompt is meaningless without them —
   *  that input rule lives server-side, not here. */
  allowFileUrls: boolean;
  /** True when the call MAY request add_context_from_internet. NEVER true on
   *  the same action as allowFileUrls. */
  allowWebContext: boolean;
  description: string;
};

export const ESTIMATOR_AI_ACTIONS: readonly EstimatorAiActionDef[] = Object.freeze([
  Object.freeze({
    action: "reference_analysis",
    moduleScoped: true,
    allowFileUrls: true, // legacy lane passes reference_photos urls as file_urls
    allowWebContext: false,
    description: "Analyze module reference photos/notes into advisory observations + questions. Advisory only — never certification, never applied automatically.",
  }),
  Object.freeze({
    action: "next_questions",
    moduleScoped: true,
    allowFileUrls: false,
    allowWebContext: false,
    description: "Bounded follow-up questions for the module intake lane, grouped by topic, from the draft project + notes.",
  }),
  Object.freeze({
    action: "propose",
    moduleScoped: true,
    allowFileUrls: false,
    allowWebContext: false,
    description: "Draft a structured module proposal (advisory; the client's explicit apply path owns the merge). Server stamps base_project_revision from the live record.",
  }),
  Object.freeze({
    action: "revise",
    moduleScoped: true,
    allowFileUrls: false,
    allowWebContext: false,
    description: "Revise a prior proposal against operator feedback. Same advisory/apply split as propose.",
  }),
  Object.freeze({
    action: "module_draft",
    moduleScoped: true, // foundation intake parse
    allowFileUrls: false,
    allowWebContext: false,
    description: "Parse free-text foundation intake into a structured draft with contradictions, catalog-grounded suggestions, alternatives, and follow-up questions. Advisory only; the client apply path owns the merge.",
  }),
  Object.freeze({
    action: "artwork_extract",
    moduleScoped: true, // vinyl
    allowFileUrls: true,
    allowWebContext: false,
    description: "Vinyl artwork upload analysis: extract printable bounding-box width/height in inches from an artwork file (fallback behind the free SVG/PDF/raster metadata parsers).",
  }),
  Object.freeze({
    action: "photo_estimate",
    moduleScoped: true, // channel_letters
    allowFileUrls: true,
    allowWebContext: false,
    description: "Channel-letter site-photo takeoff: install height, wall material, recommended install type, site-condition flags, confidence.",
  }),
  Object.freeze({
    action: "install_scope_write",
    moduleScoped: true, // channel_letters install
    allowFileUrls: true, // optional sign-mockup images ride file_urls in the live call site
    allowWebContext: false,
    description: "Parse rough install notes and/or sign mockup images into structured installation line items with site-condition flags.",
  }),
  Object.freeze({
    action: "scope_write",
    moduleScoped: true, // channel_letters
    allowFileUrls: false,
    allowWebContext: false,
    description: "Parse rough client request text into structured channel-letter purchase line items.",
  }),
  Object.freeze({
    action: "address_lookup",
    moduleScoped: false, // generic utility — used by channel/maintenance/vinyl pages
    allowFileUrls: false,
    allowWebContext: false,
    description: "US street-address autocomplete completions (LLM fallback behind the real places proxy). Fast, no web search.",
  }),
  Object.freeze({
    action: "engineering_assist",
    moduleScoped: true, // foundation
    allowFileUrls: true, // optional — see header note; the live client sends none today
    allowWebContext: false,
    description: "Foundation preliminary review: missing inputs, inconsistencies, questions for a qualified engineer. Never structural calculations, never adequacy/certification claims, never prices.",
  }),
  Object.freeze({
    action: "job_brief",
    moduleScoped: false, // whole-estimate intake — module keys are an OUTPUT, not an input
    allowFileUrls: true, // site photos ride file_urls; vision is the point of this action
    allowWebContext: false,
    description: "X5-01 describe-the-job intake, step 1: free text + photos into observations, facts, unknowns, and bounded follow-up questions. Advisory only; never prices.",
  }),
  Object.freeze({
    action: "job_plan",
    moduleScoped: false,
    allowFileUrls: false, // the brief already captured the photos; only text answers ride this turn
    allowWebContext: false,
    description: "X5-01 describe-the-job intake, step 2: brief + explicit user answers into draft products by module_key with assumptions. Server canonicalizes module keys and strips every price/cost field — D3.",
  }),
  Object.freeze({
    action: "price_research",
    moduleScoped: false,
    allowFileUrls: false,
    allowWebContext: true,
    description: "X5-03 vendor price evidence for an item and unit. Web only, with server-side quote verification; no price writes.",
  }),
  Object.freeze({
    action: "estimate_review",
    moduleScoped: false,
    allowFileUrls: false,
    allowWebContext: false,
    description: "X5-04 advisory review of estimate scope after readiness; no edits, pricing, or external context.",
  }),
  Object.freeze({
    action: "quote_scope_draft",
    moduleScoped: false,
    allowFileUrls: false,
    allowWebContext: false,
    description: "X5-05 drafts customer-facing quote intro, inclusions and exclusions for explicit review; no writes.",
  }),
  Object.freeze({
    action: "explain_estimate_number",
    moduleScoped: true,
    allowFileUrls: false,
    allowWebContext: false,
    description: "X5-06 explains existing builder cost categories without amounts, pricing suggestions or writes.",
  }),
  Object.freeze({
    action: "estimator_help_qa",
    moduleScoped: false,
    allowFileUrls: false,
    allowWebContext: false,
    description: "X5-07 selects verbatim excerpts from the estimator help articles without using estimate records.",
  }),
] as const);

// The four legacy design actions — entry.ts keeps their exact pre-gateway
// InvokeLLM behavior (prompts, schemas, response shapes, base-revision
// stamping) and routes them through the same auth/kill-switch/validation/log
// path as the generalized actions.
export const ESTIMATOR_AI_LEGACY_ACTIONS: readonly EstimatorAiActionName[] = Object.freeze([
  "reference_analysis",
  "next_questions",
  "propose",
  "revise",
] as const);

export type EstimatorAiRunStatus =
  | "success"
  | "error"
  | "blocked_killswitch"
  | "blocked_validation";

/** Look up the registry definition for an action name — null when unknown
 *  (fail-closed: the server never guesses a handler for a misspelled action). */
export function getEstimatorAiActionDef(action: unknown): EstimatorAiActionDef | null {
  if (typeof action !== "string" || !action) return null;
  return ESTIMATOR_AI_ACTIONS.find((d) => d.action === action) || null;
}

export function isEstimatorAiLegacyAction(action: unknown): boolean {
  return typeof action === "string" && (ESTIMATOR_AI_LEGACY_ACTIONS as readonly string[]).includes(action);
}

/** Structural invariant — true for every registered action by construction;
 *  the gateway test asserts it over the live registry so a future edit cannot
 *  silently break the file/web rule. */
export function estimatorAiActionViolatesContextRule(def: EstimatorAiActionDef): boolean {
  return def.allowFileUrls === true && def.allowWebContext === true;
}

/** Validate one CALL's context combination against the action definition.
 *  Returns the error code the server must respond with, or null when clean.
 *  Ordering matters: the both-present combination is its own error even when
 *  one of the kinds is not permitted at all — it is the explicitly banned
 *  pairing from the model policy. */
export function estimatorAiContextError(
  def: EstimatorAiActionDef,
  ctx: { fileCount?: number; useWeb?: boolean },
): "invalid_context_combination" | "files_not_permitted" | "web_context_not_permitted" | null {
  const fileCount = Number(ctx?.fileCount) || 0;
  const useWeb = ctx?.useWeb === true;
  if (fileCount > 0 && useWeb) return "invalid_context_combination";
  if (fileCount > 0 && !def.allowFileUrls) return "files_not_permitted";
  if (useWeb && !def.allowWebContext) return "web_context_not_permitted";
  return null;
}

// ---------------------------------------------------------------------------
// Request/response contract (generalized actions)
// ---------------------------------------------------------------------------
// The legacy four keep the estimatorDesignActionWire request shape
// (project/proposal/feedback/reference_photos/notes). The generalized actions
// use the shape below. Both ride the same envelope: every response carries
// run_id, model and policy_version; every call is logged.

export type EstimatorAiGatewayRequest = {
  action: EstimatorAiActionName;
  /** Canonical or legacy/alias module spelling — the server resolves it
   *  through canonicalModuleKey (estimatorModules). Required when the action
   *  is moduleScoped; optional otherwise. Never a client-selected model. */
  module_key?: string;
  /** Structured action input — the client sends DATA ONLY; prompt text is
   *  server-owned. Per action:
   *    module_draft:        { text: string, revision?: boolean,
   *                         prior_draft?: { items?: unknown, poles?: unknown },
   *                         scene_summary?: string,
   *                         catalog_stock?: string[] | string } — foundation
   *                         intake text plus structured context; server builds
   *                         the parse prompt.
   *    artwork_extract:     {} (the artwork rides file_urls)
   *    photo_estimate:      {} (the photo rides file_urls)
   *    install_scope_write: { text?: string } — notes and/or mockup file_urls
   *    scope_write:         { text: string } — raw client request
   *    address_lookup:      { query: string } — partial address
   *    engineering_assist:  { context: unknown } — the prepared design data;
   *                         server serializes it into the review prompt. */
  input?: unknown;
  /** Context kind 1 of 2 — file urls (never bytes). Only when the action
   *  allows it, never combined with add_context_from_internet. */
  file_urls?: string[];
  /** Context kind 2 of 2 — web grounding. Only when the action allows it,
   *  never combined with file_urls. No registered action allows it yet. */
  add_context_from_internet?: boolean;
  /** Optional scoping ids — logged on the EstimatorAiRun row for the usage
   *  view and cross-surface tracing. Never trusted as authorization. */
  estimate_id?: string;
  project_id?: string;
  related_ids?: Record<string, unknown>;
  /** EmailGate session token — the same auth every staff function uses. */
  session_token?: string;
};

export type EstimatorAiGatewayResponse =
  | {
      ok: true;
      action: EstimatorAiActionName;
      module_key?: string;
      run_id: string;
      model: string;
      policy_version: string;
      result: unknown;
    }
  | {
      ok: false;
      error:
        | "unauthenticated"
        | "unknown_action"
        | "unknown_module"
        | "module_not_implemented"
        | "model_not_client_configurable"
        | "ai_disabled"
        | "invalid_context_combination"
        | "files_not_permitted"
        | "web_context_not_permitted"
        | "invalid_input"
        | string;
      run_id?: string;
      known?: readonly string[];
    };
