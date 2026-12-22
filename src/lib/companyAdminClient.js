import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";

// Single client for the company administration gateway. Every call carries the
// verified staff session token — the backend decides what the caller may do.
export async function companyAdmin(action, payload = {}) {
  const response = await base44.functions.invoke("companyAdminAction", {
    action,
    session_token: getSessionToken(),
    ...payload,
  });
  return response?.data || response;
}

export function companyAdminError(error) {
  return String(
    error?.response?.data?.error ||
      error?.data?.error ||
      error?.message ||
      "That company change could not be completed.",
  );
}

export const COMPANY_ROLE_LABELS = {
  owner: "Company Owner",
  admin: "Company Admin",
  manager: "Manager",
  member: "Staff",
};

export function companyRoleLabel(role) {
  return COMPANY_ROLE_LABELS[String(role || "").toLowerCase()] || "Staff";
}