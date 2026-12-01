import { jsx, jsxs } from "react/jsx-runtime";
const SECTIONS = [
  { n: 1, key: "details", label: "Details", description: "Customer & job information" },
  { n: 2, key: "build", label: "Products & Parts", description: "Build, price & organize products" },
  { n: 3, key: "customer", label: "Pricing & Finalize", description: "Review, quote, approve & convert" }
];
export default function AioStepRail({
  activeStep = 1,
  onStepClick,
  estimateNumber,
  clientName,
  description,
  taxPercent = 0,
  summary,
  stepDone = {},
  onSaveProgress,
  saving,
  dirty,
  readOnly = false,
  onEdit = null,
  editStarting = false,
  readiness = null
}) {
  const money = (n) => `$${Number(n || 0).toFixed(2)}`;
  const s = summary || {};
  const done = {
    1: stepDone.details ?? !!(clientName && description),
    2: stepDone.build ?? false,
    3: stepDone.customer ?? false
  };
  return /* @__PURE__ */ jsxs("div", { className: "w-60 flex-shrink-0 space-y-3", children: [
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-slate-300 rounded-sm overflow-hidden", children: [
      /* @__PURE__ */ jsx("div", { className: "px-3 py-2 bg-slate-800 border-b border-slate-300", children: /* @__PURE__ */ jsxs("p", { className: "text-xs font-bold text-lime-400 uppercase tracking-wide truncate", children: [
        "Estimate",
        estimateNumber ? ` \u2014 ${estimateNumber}` : " \u2014 New"
      ] }) }),
      SECTIONS.map((section) => {
        const active = section.n === activeStep;
        const badge = section.n === 3 && readiness ? readiness.blocker > 0 ? { text: `${readiness.blocker} to fix`, cls: "bg-red-100 text-red-700 border-red-300" } : readiness.warning > 0 ? { text: `${readiness.warning} check${readiness.warning === 1 ? "" : "s"}`, cls: "bg-amber-100 text-amber-700 border-amber-300" } : null : null;
        return /* @__PURE__ */ jsxs(
          "button",
          {
            type: "button",
            onClick: () => onStepClick?.(section.n),
            "aria-current": active ? "step" : void 0,
            className: `w-full text-left px-3 py-2.5 border-b border-slate-200 last:border-b-0 transition-colors ${active ? "bg-lime-100 border-l-4 border-l-lime-600" : "bg-slate-50 hover:bg-slate-100 border-l-4 border-l-transparent"}`,
            children: [
              /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2", children: [
                /* @__PURE__ */ jsx("p", { className: `text-[13px] font-bold ${active ? "text-slate-950" : "text-slate-800"}`, children: section.label }),
                badge && /* @__PURE__ */ jsx("span", { className: `text-[9px] font-bold px-1.5 py-0.5 rounded-sm border ${badge.cls}`, children: badge.text }),
                done[section.n] && /* @__PURE__ */ jsx("span", { className: "text-lime-700 text-xs", title: "Section complete", children: "\u2714" })
              ] }),
              /* @__PURE__ */ jsx("p", { className: "text-[10px] leading-4 text-slate-500 mt-0.5", children: section.description })
            ]
          },
          section.key
        );
      })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-slate-300 rounded-sm overflow-hidden text-xs", children: [
      /* @__PURE__ */ jsx("div", { className: "px-3 py-1.5 bg-zinc-700 text-white font-semibold text-sm", children: "Order Summary" }),
      /* @__PURE__ */ jsxs("div", { className: "px-3 py-2 border-b border-slate-200", children: [
        /* @__PURE__ */ jsx("p", { className: "font-bold text-slate-900 truncate", children: clientName || "No customer set" }),
        /* @__PURE__ */ jsxs("p", { className: "text-slate-500 truncate", children: [
          "Description: ",
          description || "\u2014"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "px-3 py-2", children: [
        [
          ["Subtotal:", s.subtotal],
          ["Discount:", s.discount],
          ...Number(s.contingency) > 0 ? [[`Contingency${s.contingencyPct != null ? ` (${s.contingencyPct}%)` : ""}:`, s.contingency]] : [],
          ["Shipping:", s.shipping],
          ["Permits:", s.permits],
          ["New Subtotal:", s.newSubtotal],
          [`Tax (${Number(taxPercent || 0)}%):`, s.tax]
        ].map(([label, val]) => /* @__PURE__ */ jsxs("div", { className: "flex justify-between gap-2 py-0.5 text-slate-700", children: [
          /* @__PURE__ */ jsx("span", { children: label }),
          /* @__PURE__ */ jsx("span", { className: "tabular-nums", children: money(val) })
        ] }, label)),
        /* @__PURE__ */ jsxs("div", { className: "flex justify-between gap-2 py-0.5 font-bold text-slate-900 border-t border-slate-300 mt-1 pt-1.5", children: [
          /* @__PURE__ */ jsx("span", { children: "Total:" }),
          /* @__PURE__ */ jsx("span", { className: "tabular-nums", children: money(s.total) })
        ] }),
        s.deposit != null && Number(s.deposit) > 0 && /* @__PURE__ */ jsxs("div", { className: "flex justify-between gap-2 py-0.5 text-slate-700", children: [
          /* @__PURE__ */ jsxs("span", { children: [
            "Deposit",
            s.depositPct != null ? ` (${s.depositPct}%)` : "",
            ":"
          ] }),
          /* @__PURE__ */ jsx("span", { className: "tabular-nums", children: money(s.deposit) })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "button",
      {
        type: "button",
        onClick: readOnly && onEdit ? onEdit : onSaveProgress,
        disabled: saving || editStarting || readOnly && !onEdit,
        className: "w-full bg-lime-200 hover:bg-lime-300 disabled:opacity-60 border border-lime-500 text-slate-900 font-semibold py-2 rounded-sm text-sm transition-colors",
        children: readOnly ? onEdit ? editStarting ? "Opening revision\u2026" : "Edit \u2014 open a revision" : "Protected" : saving ? "Saving\u2026" : `Save Estimate Progress${dirty ? " *" : ""}`
      }
    )
  ] });
}
