import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";

// Every photo request carries the staff session; the server decides what this
// person's company may see or change.
export async function mediaCall(action, payload = {}) {
  const response = await base44.functions.invoke("mediaAction", { action, session_token: getSessionToken(), ...payload });
  return response?.data ?? response;
}

export const errorStatus = (error) =>
  Number(error?.response?.status ?? error?.status ?? error?.originalError?.response?.status) || 0;

export const errorCode = (error) => String(error?.response?.data?.code || error?.data?.code || error?.code || "");

export const errorText = (error, fallback = "That didn't go through. Try again.") =>
  String(error?.response?.data?.error || error?.data?.error || error?.message || fallback);