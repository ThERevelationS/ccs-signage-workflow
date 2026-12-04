import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { ClipboardList, ChevronDown, ChevronRight } from "lucide-react";

const clean = (v) => String(v ?? "").trim();

const REQUIREMENT_LABELS = [
  ["survey_requirement", "Survey"],
  ["permit_requirement", "Permit"],
  ["installation_requirement", "Install"],
  ["removal_requirement", "Removal"],
  ["electrical_requirement", "Electrical"],
];

// X4-02: the estimating-request handoff brief in the estimate's Step 1.
// Sales wrote these notes/requirements when submitting the request — the
// estimator should see them without leaving the estimate. Read-only; loads
// through the backend-only entity's workspace action. Renders nothing when
// the estimate has no linked request.
export function EstimatingRequestBriefView({ brief, open, setOpen }) {
  const requirements = REQUIREMENT_LABELS
    .map(([key, label]) => [label, clean(brief[key])])
    .filter(([, v]) => v && v !== "unknown" && v !== "na");
  return (
    <div className="clay-card p-3 text-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 font-semibold text-left"
      >
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <ClipboardList className="w-4 h-4 text-sky-600" />
        Estimating request brief
        {clean(brief.priority) && clean(brief.priority) !== "normal" && (
          <span className={`text-xs px-2 py-0.5 rounded-full ${clean(brief.priority) === "rush"
            ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300"
            : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
            {clean(brief.priority)}
          </span>
        )}
        {clean(brief.opportunity_title) && (
          <span className="ml-auto text-xs font-normal text-gray-500 dark:text-slate-400 truncate max-w-[40%]">
            {clean(brief.opportunity_title)}
          </span>
        )}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {requirements.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {requirements.map(([label, value]) => (
                <span
                  key={label}
                  className={`text-xs px-2 py-0.5 rounded-full ${value === "yes"
                    ? "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                    : "bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400"}`}
                >
                  {label}: {value}
                </span>
              ))}
            </div>
          )}
          {clean(brief.desired_install_date) && (
            <div className="text-xs">
              <span className="text-gray-500 dark:text-slate-400">Desired install:</span> {clean(brief.desired_install_date)}
            </div>
          )}
          {clean(brief.request_notes) ? (
            <div className="text-xs whitespace-pre-line rounded border border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/40 px-2 py-1.5">
              {clean(brief.request_notes)}
            </div>
          ) : (
            <div className="text-xs text-gray-400 dark:text-slate-500 italic">No notes recorded on the handoff.</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function EstimatingRequestBrief({ estimatingRequestId, estimateId }) {
  const [brief, setBrief] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!estimatingRequestId) { setBrief(null); return undefined; }
    setBrief(null);
    setFailed(false);
    (async () => {
      try {
        const res = await base44.functions.invoke("opportunityWorkspaceAction", {
          session_token: getSessionToken() || undefined,
          action: "get_estimating_request_brief",
          estimating_request_id: estimatingRequestId,
          estimate_id: estimateId || "",
        });
        const payload = res?.data ?? res;
        if (!cancelled) {
          if (payload?.success && payload?.brief) setBrief(payload.brief);
          else setFailed(true);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [estimatingRequestId, estimateId]);

  if (!estimatingRequestId || failed || !brief) return null;
  return <EstimatingRequestBriefView brief={brief} open={open} setOpen={setOpen} />;
}
