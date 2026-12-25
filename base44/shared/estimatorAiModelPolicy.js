import { KNOWN_ESTIMATOR_MODULE_KEYS } from "./estimatorModules.js";
// X2-02 (WS-X, D8): estimator inference is pinned server-side. Policy
// version bumps with the pin. As of devin-v1 the transport is the authenticated
// Devin relay and the pinned model is swe-2-1-medium.
// X5-03 defect fix (2026-12-23): the former Base44 flagship pin could not
// execute web-grounded invocations, leaving the price_research path structurally
// dead. The resolution stays server-owned: the transport is a pure function of
// whether the invocation carries web context — never client-supplied, never
// per-action arbitrary. Under devin-v1 both model constants intentionally match.

export const ESTIMATOR_AI_MODEL = "swe-2-1-medium";
export const ESTIMATOR_AI_WEB_MODEL = "swe-2-1-medium";
export const ESTIMATOR_AI_TRANSPORT = "devin.acp";
export const ESTIMATOR_AI_POLICY_VERSION = "devin-v1";

export const ESTIMATOR_AI_MODULE_KEYS = KNOWN_ESTIMATOR_MODULE_KEYS;

export function estimatorAiModelFor(moduleKey) {
  if (!ESTIMATOR_AI_MODULE_KEYS.includes(moduleKey)) {
    throw new Error("Unsupported estimator AI module.");
  }
  return ESTIMATOR_AI_MODEL;
}

// The model for one invocation, decided by context kind alone. Web-grounded
// invocations (price_research only, per the registry invariant) keep a distinct
// server-owned constant even though both pins currently resolve to the same
// Devin model.
export function estimatorAiModelForInvocation(useWeb) {
  return useWeb === true ? ESTIMATOR_AI_WEB_MODEL : ESTIMATOR_AI_MODEL;
}