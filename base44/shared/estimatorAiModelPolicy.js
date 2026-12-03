import { KNOWN_ESTIMATOR_MODULE_KEYS } from "./estimatorModules.js";
//
// X2-02 (WS-X, D8): the pinned shared flagship is gpt_6_2_sol, superseding the
// 2026-11-06 gpt_6_sol pin. Policy version bumps with the pin.

export const ESTIMATOR_AI_MODEL = "gpt_6_2_sol";
export const ESTIMATOR_AI_TRANSPORT = "base44.integrations.Core.InvokeLLM";
export const ESTIMATOR_AI_POLICY_VERSION = "2026-12-01.sol62.v2";

export const ESTIMATOR_AI_MODULE_KEYS = KNOWN_ESTIMATOR_MODULE_KEYS;

export function estimatorAiModelFor(moduleKey) {
  if (!ESTIMATOR_AI_MODULE_KEYS.includes(moduleKey)) {
    throw new Error("Unsupported estimator AI module.");
  }
  return ESTIMATOR_AI_MODEL;
}
