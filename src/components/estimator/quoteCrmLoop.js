// X4-02 CRM loop helpers — pure, dependency-free so they bundle under esbuild
// for tests. The send-time wiring lives in CustomerQuotePanel/EstimateDetail.

// The estimate's sales follow-up date = quote issue date + rules.quote1 days
// (the same cadence the follow-up automation uses for its first nudge).
// Settings supply quote1; the default is 3 days (DEFAULT_FOLLOWUP_RULES).
export function computeEstimateFollowUpDate(quoteIssueDate, quote1Days = 3) {
  const stamp = String(quoteIssueDate || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return "";
  const days = Math.max(0, Math.floor(Number(quote1Days)));
  const base = new Date(`${stamp}T00:00:00`);
  if (Number.isNaN(base.getTime())) return "";
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Field overrides that turn a fresh CRM event row into a completed record of
// the send that already happened — the event is a contact log, not a task.
export function quoteSendEventCompletion({ sentAt } = {}) {
  const stamp = String(sentAt || new Date().toISOString()).trim();
  return { completedAt: stamp, outcome: "completed", dueAt: stamp };
}

export function quoteSendEventNotes({ estimateNumber, recipientEmail, projectName } = {}) {
  const num = String(estimateNumber || "").trim();
  const project = String(projectName || "").trim();
  const to = String(recipientEmail || "").trim();
  return `Quote ${num ? `#${num} ` : ""}emailed to ${to || "the customer"}${project ? ` — ${project}` : ""}.`;
}
