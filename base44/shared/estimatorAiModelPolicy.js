import { KNOWN_ESTIMATOR_MODULE_KEYS } from "./estimatorModules.js";
//
// X2-02 (WS-X, D8): the pinned shared flagship is gpt_6_2_sol, superseding the
// 2026-11-06 gpt_6_sol pin. Policy version bumps with the pin.
//
// X5-03 defect fix (2026-12-23): gpt_6_2_sol cannot execute web-grounded
// invocations — the platform rejects add_context_from_internet for it and
// reports gemini_3_8_flash as the compatible model. price_research is the
// registry's sole web action by design, so the pin made the entire X5-03
// web path structurally dead. The resolution stays server-owned: the model
// is a pure function of whether the invocation carries web context — never
// client-supplied, never per-action arbitrary.

export const ESTIMATOR_AI_MODEL = "gpt_6_2_sol";
export const ESTIMATOR_AI_WEB_MODEL = "gemini_3_8_flash";
export const ESTIMATOR_AI_TRANSPORT = "base44.integrations.Core.InvokeLLM";
export const ESTIMATOR_AI_POLICY_VERSION = "2026-12-23.sol62.v3";

export const ESTIMATOR_AI_MODULE_KEYS = KNOWN_ESTIMATOR_MODULE_KEYS;

export function estimatorAiModelFor(moduleKey) {
  if (!ESTIMATOR_AI_MODULE_KEYS.includes(moduleKey)) {
    throw new Error("Unsupported estimator AI module.");
  }
  return ESTIMATOR_AI_MODEL;
}

// The model for one invocation, decided by context kind alone. Web-grounded
// invocations (price_research only, per the registry invariant) ride the
// web-capable pin; everything else rides the flagship pin.
export function estimatorAiModelForInvocation(useWeb) {
  return useWeb === true ? ESTIMATOR_AI_WEB_MODEL : ESTIMATOR_AI_MODEL;
}
