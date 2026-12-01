import { jsx, jsxs } from "react/jsx-runtime";
import { format } from "date-fns";
import { EstimatorModeToggle } from "@/components/estimator/experience/EstimatorMode";
export default function EstimatorBrandBar() {
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border-b border-gray-200 px-3 py-1.5 flex items-center justify-between", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 min-w-0", children: [
      /* @__PURE__ */ jsx("div", { className: "w-6 h-6 rounded bg-red-600 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0", children: "SE" }),
      /* @__PURE__ */ jsx("span", { className: "text-[13px] font-bold text-gray-800", children: "SignEstimate Pro" }),
      /* @__PURE__ */ jsx("span", { className: "text-[11px] text-gray-400 truncate hidden sm:inline", children: "Professional Estimating" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 text-[11px] text-gray-500 flex-shrink-0", children: [
      /* @__PURE__ */ jsx(EstimatorModeToggle, {}),
      /* @__PURE__ */ jsx("span", { className: "hidden sm:inline", children: format(/* @__PURE__ */ new Date(), "MMMM d, yyyy") }),
      /* @__PURE__ */ jsx("span", { className: "font-bold text-red-600 tracking-wide", children: "SALES MODULE" })
    ] })
  ] });
}
