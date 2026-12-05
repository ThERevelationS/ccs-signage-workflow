// X2-05 — browser client for the single estimator AI gateway. The client
// sends structured action input plus the EmailGate session token; prompts,
// schemas and the model pin stay server-side in estimatorDesignAction.
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";

export const ESTIMATOR_AI_DISABLED_MESSAGE = "AI is temporarily disabled. You can keep working manually and try again later.";

export function estimatorAiErrorPayload(error) {
  const payload = error?.response?.data ?? error?.payload ?? null;
  return payload && typeof payload === "object" ? payload : {};
}

export function isEstimatorAiDisabled(error) {
  return estimatorAiErrorPayload(error)?.error === "ai_disabled";
}

export function estimatorAiErrorMessage(error, fallback = "AI request failed") {
  if (isEstimatorAiDisabled(error)) return ESTIMATOR_AI_DISABLED_MESSAGE;
  const payload = estimatorAiErrorPayload(error);
  const detail = payload.error_detail || payload.error || error?.message || "";
  return detail ? `${fallback}: ${detail}` : fallback;
}

export async function invokeEstimatorAiAction({
  action,
  module_key,
  input,
  file_urls,
  estimate_id,
  project_id,
  related_ids,
  add_context_from_internet,
}) {
  const payload = {
    action,
    session_token: getSessionToken(),
  };
  if (module_key) payload.module_key = module_key;
  if (input !== undefined) payload.input = input;
  if (Array.isArray(file_urls) && file_urls.length) payload.file_urls = file_urls;
  if (estimate_id) payload.estimate_id = estimate_id;
  if (project_id) payload.project_id = project_id;
  if (related_ids && typeof related_ids === "object") payload.related_ids = related_ids;

  if (action === "price_research" && add_context_from_internet === true) payload.add_context_from_internet = true;

  const response = await base44.functions.invoke("estimatorDesignAction", payload);
  const data = response?.data;
  if (!data?.ok) {
    const err = new Error(data?.error_detail || data?.error || "estimatorDesignAction failed");
    err.payload = data && typeof data === "object" ? data : { error: "invalid_response" };
    throw err;
  }
  return data;
}
