import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, CircleAlert, Lightbulb } from "lucide-react";
import { useEstimatorMode } from "./experience/useEstimatorMode";

const LEVEL_STYLE = {
  blocker: { icon: CircleAlert, cls: "text-red-600", label: "Fix" },
  warning: { icon: AlertTriangle, cls: "text-amber-600", label: "Check" },
  tip: { icon: Lightbulb, cls: "text-slate-500", label: "Tip" },
};

// Deterministic pre-send checklist (estimateReadiness). Display only — it
// advises, never blocks. Guided mode shows it expanded; Pro mode collapses it
// to one summary line that expands on click.
export default function ReadinessChecklist({ readiness, onFix }) {
  const { isPro } = useEstimatorMode();
  const [open, setOpen] = useState(false);
  const items = readiness?.items || [];
  const counts = readiness?.counts || { blocker: 0, warning: 0, tip: 0 };
  const expanded = !isPro || open;

  if (!items.length) {
    return (
      <div className="bg-white border border-slate-300 rounded-sm px-3 py-2 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-800">Ready to send ✓</span>
      </div>
    );
  }

  const summary = [
    counts.blocker ? `${counts.blocker} to fix` : null,
    counts.warning ? `${counts.warning} to check` : null,
    counts.tip ? `${counts.tip} tip${counts.tip === 1 ? "" : "s"}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="bg-white border border-slate-300 rounded-sm overflow-hidden">
      <button type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100 border-b border-slate-200 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">Before you send</span>
          <span className={`text-[11px] font-semibold ${counts.blocker ? "text-red-600" : "text-amber-700"}`}>{summary}</span>
        </span>
        {expanded
          ? <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" />
          : <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />}
      </button>
      {expanded && (
        <ul className="divide-y divide-slate-100">
          {items.map((item, i) => {
            const style = LEVEL_STYLE[item.level] || LEVEL_STYLE.tip;
            const Icon = style.icon;
            return (
              <li key={`${item.id}-${item.lineId || i}`}>
                <button type="button"
                  onClick={() => onFix?.(item.fix)}
                  className="w-full flex items-start gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                  title={`Go to step ${item.fix?.step}`}
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${style.cls}`} aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="text-[11px] text-slate-700">{item.message}</span>
                  </span>
                  <span className={`text-[9px] font-bold uppercase tracking-wide flex-shrink-0 mt-0.5 ${style.cls}`}>
                    {style.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
