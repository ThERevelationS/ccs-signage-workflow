import { useContext, useEffect, useState } from "react";
import { AlertTriangle, Check, MoreHorizontal } from "lucide-react";
import { BuilderBridgeContext } from "./builderBridge";
import { frameStatus, runBack, runDone, visibleMenuItems, breakdownWithAddedParts, sumAddedPartCost } from "./builderFrameModel";
import { loadAllEntityRows } from "@/components/estimator/loadAllEntityRows";
import { staffEntities } from "@/components/staff/staffEntities";
import { useEstimatorMode } from "./useEstimatorMode";
import ExplainBuilderNumber from "./ai/ExplainBuilderNumber";
import { getModuleLabel } from "@/components/estimator/moduleRegistry";
import { money } from "@/components/estimator/aioPricing";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const STATUS_STYLE = {
  saving: "border-sky-200 bg-sky-50 text-sky-700",
  error: "border-red-300 bg-red-50 text-red-700",
  saved: "border-lime-300 bg-lime-50 text-lime-700",
  unsaved: "border-slate-200 bg-slate-50 text-slate-500",
};
const STATUS_TEXT = { saving: "Saving…", error: "Save issue", saved: "Saved", unsaved: "Not saved yet" };

// Sticky frame header rendered around an embedded builder (X1-03). Before a
// migrated builder registers via useBuilderBridge, only "← Products" + the
// product name render — the other 7 builders keep working untouched.
export default function BuilderFrame({ line, onClose }) {
  const ctx = useContext(BuilderBridgeContext);
  const { isPro, isGuided } = useEstimatorMode();
  const [doneError, setDoneError] = useState("");
  const actions = ctx?.actions || null;

  const moduleLabel = getModuleLabel(line?.module_key);
  const name = line?.client_product_name || line?.project_name || moduleLabel || "Product";
  const status = actions ? frameStatus(actions) : "unsaved";
  const menuItems = visibleMenuItems(actions?.menu, isPro);

  // Manual add-on parts are priced on the estimate side, outside the module
  // calculator. Loading them here lets the Guided cost explanation reconcile
  // to the full product cost; a read failure simply keeps the breakdown
  // calculator-only. Parts are never edited inside the builder, so one load
  // per product is enough.
  const [parts, setParts] = useState(null);
  const builderProductId = line?.builder_product_id || "";
  useEffect(() => {
    let cancelled = false;
    if (!builderProductId) { setParts(null); return undefined; }
    loadAllEntityRows({ entity: staffEntities.BuilderPart, query: { builder_product_id: builderProductId }, sort: "sort_order", label: "Builder Parts" })
      .then((rows) => { if (!cancelled) setParts(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!cancelled) setParts([]); });
    return () => { cancelled = true; };
  }, [builderProductId]);

  const partsCount = parts?.length || 0;
  const explainBreakdown = actions?.costBreakdown
    ? breakdownWithAddedParts(actions.costBreakdown, actions.total, actions.totalLabel, sumAddedPartCost(parts), partsCount)
    : null;

  const handleDone = async () => {
    setDoneError("");
    // A builder-provided `done` performs its own close (e.g. Foundation's
    // save_exit path, which applies generation checks before exiting).
    const ok = await runDone({ save: actions.done || actions.save, onClose: actions.done ? undefined : onClose });
    if (!ok) setDoneError(actions.saveError || "Save failed — fix the highlighted values");
  };

  return (
    <div className="sticky top-0 z-40 -mx-1 border-b border-slate-200 bg-white/95 px-3 py-1.5 backdrop-blur">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => runBack({ back: actions?.back, onClose })}
          className="shrink-0 text-[11px] font-semibold text-slate-500 hover:text-slate-900">
          ← Products
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-bold text-slate-900">{name}</div>
          <div className="truncate text-[10px] text-slate-500">{moduleLabel}</div>
        </div>
        {actions && (
          <>
            <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[status]}`}>
              {STATUS_TEXT[status]}
            </span>
            {Number(actions.issueCount) > 0 && (
              <span className="shrink-0 inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {actions.issueCount}
              </span>
            )}
            {actions.total != null && (
              <span className="shrink-0 text-right leading-tight">
                <span className="block text-[9px] uppercase tracking-wide text-slate-500">{actions.totalLabel || "Builder cost"}</span>
                <span className="block text-[13px] font-bold text-slate-900 tabular-nums">{money(actions.total)}</span>
              </span>
            )}
            <button type="button" onClick={() => actions.save?.()} disabled={actions.saving}
              className="h-[28px] shrink-0 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Save
            </button>
            <button type="button" onClick={handleDone} disabled={actions.saving}
              className="h-[28px] shrink-0 rounded bg-lime-600 px-3 text-[11px] font-bold text-white hover:bg-lime-700 disabled:opacity-50">
              <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />Done — back to estimate
            </button>
            {menuItems.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Builder actions" title="Builder actions"
                    className="h-[28px] w-[28px] shrink-0 rounded border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50">
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {menuItems.map((item) => (
                    <DropdownMenuItem key={item.id} onSelect={item.onSelect}
                      className={item.danger ? "text-red-700 focus:text-red-700" : undefined}>
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        )}
      </div>
      {doneError && (
        <div role="alert" className="mt-1 text-[10px] font-semibold text-red-700">{doneError}</div>
      )}
      {isGuided && explainBreakdown && <ExplainBuilderNumber moduleKey={line.module_key}
        total={explainBreakdown.total} totalLabel={explainBreakdown.totalLabel} rows={explainBreakdown.rows} />}
    </div>
  );
}