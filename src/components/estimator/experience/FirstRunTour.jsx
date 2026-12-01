import React, { useEffect, useMemo, useState } from "react";
import { useEstimatorMode } from "./useEstimatorMode";
import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";

const STOPS = [
  { anchor: "mode-toggle", title: "Guided vs Pro", body: "This toggle switches between the simplified Guided view and the full Pro view. You can flip it any time." },
  { anchor: "home-buckets", title: "Your work buckets", body: "Home groups your estimates by what needs attention — drafts, quotes expiring, follow-ups due." },
  { anchor: "new-estimate", title: "Start an estimate", body: "This button starts a new estimate. Guided mode only asks for the essentials up front." },
  { anchor: "add-product", title: "Add what you're selling", body: "On step 2, pick a product type or a Quick Product — the estimate total builds itself." },
  { anchor: "before-you-send", title: "Before you send", body: "Step 3 shows totals and the readiness checklist — anything missing is listed so the quote goes out clean." },
];

// Once per session load — module flag so a route change doesn't re-arm it.
let shownThisSession = false;

export default function FirstRunTour() {
  const { isGuided } = useEstimatorMode();
  const { prefs, patchPrefs } = useWorkspacePreferences();
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState(null);
  const dismissed = prefs?.estimator?.tourDismissed === true;
  const active = isGuided && !dismissed && !shownThisSession;

  const stop = STOPS[index];

  // Find the anchor; if it isn't on this page, skip to the next stop.
  useEffect(() => {
    if (!active) return;
    let i = index;
    let el = null;
    while (i < STOPS.length) {
      el = document.querySelector(`[data-tour="${STOPS[i].anchor}"]`);
      if (el) break;
      i++;
    }
    if (i !== index) setIndex(i);
    if (i >= STOPS.length) { finish(); return; }
    const r = el.getBoundingClientRect();
    setPos({ top: Math.min(r.bottom + 8, window.innerHeight - 180), left: Math.max(8, Math.min(r.left, window.innerWidth - 320)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, active]);

  const finish = () => {
    shownThisSession = true;
    patchPrefs?.({ estimator: { tourDismissed: true } });
  };
  const next = () => { if (index >= STOPS.length - 1) finish(); else setIndex(index + 1); };
  const back = () => setIndex(Math.max(0, index - 1));

  const last = index >= STOPS.length - 1;
  if (!active || !pos) return null;

  return (
    <div className="fixed inset-0 z-[80] pointer-events-none">
      <div
        role="dialog"
        aria-label={`Tour step ${index + 1} of ${STOPS.length}: ${stop.title}`}
        className="absolute pointer-events-auto w-72 rounded-lg border border-gray-200 bg-white shadow-lg p-3"
        style={{ top: pos.top, left: pos.left }}
      >
        <div className="text-[13px] font-semibold text-slate-800">{stop.title}</div>
        <p className="text-xs leading-5 text-slate-600 mt-1">{stop.body}</p>
        <div className="flex items-center justify-between mt-2">
          <span className="text-[10px] text-slate-500">{index + 1} / {STOPS.length}</span>
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" onClick={back} className="text-xs text-slate-600 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none">Back</button>
            )}
            <button type="button" onClick={finish} className="text-xs text-slate-600 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none">Skip</button>
            <button type="button" onClick={next} className="text-xs font-medium px-2 py-1 rounded bg-red-600 text-white focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none">
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
