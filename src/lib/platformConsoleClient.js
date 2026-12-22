import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";

// Platform console client — every call carries the verified staff session and
// the backend decides the tier (platform owner / elevated team / refused).
export async function platformConsole(action, payload = {}) {
  const response = await base44.functions.invoke("platformConsoleAction", {
    action,
    session_token: getSessionToken(),
    ...payload,
  });
  return response?.data || response;
}

export function consoleError(error) {
  return String(
    error?.response?.data?.error ||
      error?.data?.error ||
      error?.message ||
      "That request could not be completed.",
  );
}

// Public owner registration — no session required.
export async function submitOwnerRegistration(payload) {
  const response = await base44.functions.invoke("companyOnboardingRequest", {
    action: "submit",
    ...payload,
  });
  return response?.data || response;
}

export const ONBOARDING_STATUS_LABELS = {
  requested: "Requested",
  reviewing: "Reviewing",
  approved: "Approved",
  data_collection: "Collecting data",
  importing: "Importing",
  live: "Live",
  declined: "Declined",
};

export const PACKAGE_STATUS_LABELS = {
  pending: "Not requested",
  requested: "Requested",
  received: "Received",
  imported: "Imported",
  not_applicable: "N/A",
};

export const SOURCE_LABELS = {
  new_company: "New company",
  corebridge: "CoreBridge",
  signagent: "SignAgent",
  smartsheet: "Smartsheet",
  cyrious: "Cyrious",
  other: "Other software",
};

export const TICKET_STATUS_LABELS = {
  open: "Open",
  in_progress: "In progress",
  waiting_on_customer: "Waiting on company",
  resolved: "Resolved",
  closed: "Closed",
};

export const TICKET_CATEGORY_LABELS = {
  bug: "Bug",
  question: "Question",
  feature_request: "Feature request",
  data_import: "Data import",
  billing: "Billing",
  access: "Access",
};