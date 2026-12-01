import { jsx, jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, CircleAlert, Lightbulb } from "lucide-react";
import { useEstimatorMode } from "./experience/useEstimatorMode";
const LEVEL_STYLE = {
  blocker: { icon: CircleAlert, cls: "text-red-600", label: "Fix" },
  warning: { icon: AlertTriangle, cls: "text-amber-600", label: "Check" },
  tip: { icon: Lightbulb, cls: "text-slate-500", label: "Tip" }
};
export default function ReadinessChecklist({ readiness, onFix }) {
  const { isPro } = useEstimatorMode();
  const [open, setOpen] = useState(false);
  const items = readiness?.items || [];
  const counts = readiness?.counts || { blocker: 0, warning: 0, tip: 0 };
  const expanded = !isPro || open;
  if (!items.length) {
    return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-slate-300 rounded-sm px-3 py-2 flex items-center gap-2", children: [
      /* @__PURE__ */ jsx(CheckCircle2, { className: "w-4 h-4 text-emerald-600", "aria-hidden": "true" }),
      /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-800", children: "Ready to send \u2713" })
    ] });
  }
  const summary = [
    counts.blocker ? `${counts.blocker} to fix` : null,
    counts.warning ? `${counts.warning} to check` : null,
    counts.tip ? `${counts.tip} tip${counts.tip === 1 ? "" : "s"}` : null
  ].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-slate-300 rounded-sm overflow-hidden", children: [
    /* @__PURE__ */ jsxs(
      "button",
      {
        type: "button",
        onClick: () => setOpen((v) => !v),
        "aria-expanded": expanded,
        className: "w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100 border-b border-slate-200 text-left",
        children: [
          /* @__PURE__ */ jsxs("span", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx("span", { className: "text-[11px] font-bold uppercase tracking-wide text-slate-700", children: "Before you send" }),
            /* @__PURE__ */ jsx("span", { className: `text-[11px] font-semibold ${counts.blocker ? "text-red-600" : "text-amber-700"}`, children: summary })
          ] }),
          expanded ? /* @__PURE__ */ jsx(ChevronUp, { className: "w-4 h-4 text-slate-400", "aria-hidden": "true" }) : /* @__PURE__ */ jsx(ChevronDown, { className: "w-4 h-4 text-slate-400", "aria-hidden": "true" })
        ]
      }
    ),
    expanded && /* @__PURE__ */ jsx("ul", { className: "divide-y divide-slate-100", children: items.map((item, i) => {
      const style = LEVEL_STYLE[item.level] || LEVEL_STYLE.tip;
      const Icon = style.icon;
      return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs(
        "button",
        {
          type: "button",
          onClick: () => onFix?.(item.fix),
          className: "w-full flex items-start gap-2 px-3 py-1.5 text-left hover:bg-slate-50",
          title: `Go to step ${item.fix?.step}`,
          children: [
            /* @__PURE__ */ jsx(Icon, { className: `w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${style.cls}`, "aria-hidden": "true" }),
            /* @__PURE__ */ jsx("span", { className: "flex-1 min-w-0", children: /* @__PURE__ */ jsx("span", { className: "text-[11px] text-slate-700", children: item.message }) }),
            /* @__PURE__ */ jsx("span", { className: `text-[9px] font-bold uppercase tracking-wide flex-shrink-0 mt-0.5 ${style.cls}`, children: style.label })
          ]
        }
      ) }, `${item.id}-${item.lineId || i}`);
    }) })
  ] });
}
