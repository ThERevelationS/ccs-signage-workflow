// estimatorAiModelPolicy — the estimator AI model pin. Pure data + pure
// functions: ZERO imports (the frontend-shared-modules bundling is picky), so
// the module-key list below is a copy of the canonical registry — kept in sync
// by scripts/test-estimator-ai-gateway.mjs, which asserts it exactly equals
// base44/shared/estimatorModules.js MODULE_KEYS + PERMITTING_MODULE.key.
//
// X2-02 (WS-X, D8): the pinned shared flagship is gpt_6_2_sol, superseding the
// 2026-11-06 gpt_6_sol pin. Policy version bumps with the pin.

export const ESTIMATOR_AI_MODEL = "gpt_6_2_sol";
export const ESTIMATOR_AI_TRANSPORT = "base44.integrations.Core.InvokeLLM";
export const ESTIMATOR_AI_POLICY_VERSION = "2026-12-01.sol62.v2";

// Canonical module keys: the ten project-backed estimator modules in registry
// order, plus the forward-registered permitting product. Do not hand-edit one
// entry without the other — the gateway test enforces the sync.
export const ESTIMATOR_AI_MODULE_KEYS = Object.freeze([
  "foundation",
  "channel_letters",
  "vinyl",
  "cnc",
  "laser",
  "metal",
  "brick_stone",
  "maintenance",
  "painting",
  "custom_items",
  "permitting",
]);

export function estimatorAiModelFor(moduleKey) {
  if (!ESTIMATOR_AI_MODULE_KEYS.includes(moduleKey)) {
    throw new Error("Unsupported estimator AI module.");
  }
  return ESTIMATOR_AI_MODEL;
}
