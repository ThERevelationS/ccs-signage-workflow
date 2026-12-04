import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { staffEntities } from "@/components/staff/staffEntities";
import { analyzeMaterialsShortage, groupShortagesByVendor } from "@/components/estimator/materialsShortage";
import { loadEstimateConversionParts } from "@/components/estimator/workOrderConversion";
import { Package, ChevronDown, ChevronRight, AlertTriangle, Loader2 } from "lucide-react";

const clean = (v) => String(v ?? "").trim();

// X4-05: materials availability check on the estimate's Products step. Sums
// inventory-linked BuilderPart quantities per item and compares them against
// live stock. On approved estimates, "Draft PO for shortages" creates one
// DRAFT purchase order per vendor through purchaseOrderAction — never sent,
// never received, just queued for staff review. Rows whose inventory record
// is missing are reported separately rather than counted as zero stock.
export function MaterialsShortageView({ rows, missing, open, setOpen, canDraftPo, drafting, draftMessage, onDraftPo }) {
  const shortageCount = rows.filter((r) => r.shortage > 0).length;
  const warningCount = rows.filter((r) => r.shortage === 0 && r.below_reorder).length;
  return (
    <div className="clay-card p-3 text-sm">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-2 font-semibold text-left">
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <Package className="w-4 h-4 text-emerald-600" />
        Materials
        {shortageCount > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {shortageCount} short
          </span>
        )}
        {shortageCount === 0 && warningCount > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            {warningCount} below reorder
          </span>
        )}
        {shortageCount === 0 && warningCount === 0 && rows.length > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            covered
          </span>
        )}
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {rows.length === 0 && missing.length === 0 && (
            <p className="text-xs text-gray-400 dark:text-slate-500 italic">No inventory-linked parts on this estimate.</p>
          )}
          {rows.map((row) => (
            <div key={row.inventory_item_id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs py-1 border-b border-gray-50 dark:border-slate-800 last:border-0">
              <span className="font-medium">{row.item_name}</span>
              <span className="text-gray-400 dark:text-slate-500">need {row.needed} · on hand {row.on_hand}</span>
              <span className="ml-auto flex items-center gap-2">
                {row.shortage > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300 font-semibold">
                    short {row.shortage}
                  </span>
                ) : row.below_reorder ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    below reorder point
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    covered
                  </span>
                )}
                {row.supplier && <span className="text-gray-400 dark:text-slate-500">{row.supplier}</span>}
              </span>
            </div>
          ))}
          {missing.length > 0 && (
            <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300 pt-1">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                {missing.length} linked inventory record{missing.length === 1 ? "" : "s"} could not be read — stock for {missing.length === 1 ? "it" : "them"} is unknown, not zero.
              </span>
            </div>
          )}
          {canDraftPo && shortageCount > 0 && (
            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={onDraftPo}
                disabled={drafting}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800"
              >
                {drafting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Draft PO for shortages
              </button>
              {draftMessage && <span className="text-xs text-gray-500 dark:text-slate-400">{draftMessage}</span>}
            </div>
          )}
          {!canDraftPo && shortageCount > 0 && (
            <p className="text-[11px] text-gray-400 dark:text-slate-500 pt-1">Draft POs become available once the estimate is approved.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function MaterialsShortagePanel({ estimate }) {
  const [rows, setRows] = useState([]);
  const [missing, setMissing] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Same loader conversion uses — stamped parts first, legacy
      // product-linked rows as fallback, so the check matches what the
      // job will actually consume.
      const parts = await loadEstimateConversionParts(estimate, { entity: staffEntities.BuilderPart }).catch(() => []);
      const linked = (Array.isArray(parts) ? parts : []).filter(
        (p) => p && p.is_active !== false && clean(p.inventory_item_id)
      );
      if (linked.length === 0) {
        if (!cancelled) { setRows([]); setMissing([]); setLoaded(true); }
        return;
      }
      const ids = [...new Set(linked.map((p) => clean(p.inventory_item_id)))];
      const inventoryRows = (
        await Promise.all(ids.map((id) => staffEntities.Inventory.get(id).catch(() => null)))
      ).filter((row) => row?.id);
      if (cancelled) return;
      const analysis = analyzeMaterialsShortage(parts, inventoryRows);
      setRows(analysis.rows);
      setMissing(analysis.missing);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [estimate?.id, estimate?.updated_date]);

  const draftPo = useCallback(async () => {
    setDrafting(true);
    setDraftMessage("");
    try {
      const groups = groupShortagesByVendor(rows);
      if (groups.length === 0) {
        setDraftMessage("No shortages to order.");
        return;
      }
      const sessionToken = getSessionToken() || undefined;
      const results = [];
      for (const group of groups) {
        const res = await base44.functions.invoke("purchaseOrderAction", {
          session_token: sessionToken,
          action: "create_purchase_order",
          creation_request_key: "po-shortage:" + estimate.id + ":" + (group.vendor_name || "unassigned").toLowerCase(),
          fields: {
            vendor_name: group.vendor_name || "Unassigned vendor",
            estimate_id: estimate.id,
            work_order_id: estimate.work_order_id || "",
            line_items: group.lines,
            notes: "Drafted from materials shortage check on estimate #" + (estimate.estimate_number || estimate.id) + ".",
          },
        });
        const payload = res?.data ?? res;
        if (!payload?.success) throw new Error(payload?.error || ("PO for " + (group.vendor_name || "unassigned vendor") + " failed."));
        results.push(group.vendor_name || "Unassigned vendor");
      }
      setDraftMessage("Draft PO" + (results.length === 1 ? "" : "s") + " created for: " + results.join(", ") + ".");
    } catch (error) {
      setDraftMessage(error?.message || "Draft POs could not be created.");
    } finally {
      setDrafting(false);
    }
  }, [rows, estimate]);

  if (!loaded) return null;
  if (rows.length === 0 && missing.length === 0) return null;
  return (
    <MaterialsShortageView
      rows={rows}
      missing={missing}
      open={open}
      setOpen={setOpen}
      canDraftPo={clean(estimate?.status) === "approved"}
      drafting={drafting}
      draftMessage={draftMessage}
      onDraftPo={draftPo}
    />
  );
}
