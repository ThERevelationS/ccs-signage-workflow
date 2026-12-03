import React, { useEffect, useState } from "react";
import { staffEntities } from "@/components/staff/staffEntities";
import { DollarSign } from "lucide-react";

const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// X3-07: read-only panel listing the work order's PermitLineItem rows with
// their jurisdiction fee status/amount. Staff-readable entity — no backend
// function needed. Fee entry and payment stay in Permitting; this panel is
// the WO-side visibility surface (§6.7).
export default function WorkOrderPermitFeesPanel({ workOrderId }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!workOrderId) { setRows([]); return undefined; }
    staffEntities.PermitLineItem.filter({ work_order_id: workOrderId })
      .then((list) => { if (!cancelled) setRows(Array.isArray(list) ? list : []); })
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [workOrderId]);

  if (!rows || rows.length === 0) return null;

  return (
    <div className="clay-card p-4 mb-6">
      <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
        <DollarSign className="w-4 h-4 text-sky-600" /> Permit Fees
      </h3>
      <div className="divide-y divide-gray-100 dark:divide-slate-800">
        {rows.map((row) => {
          const status = String(row.jurisdiction_fee_status || "").trim();
          const fee = row.jurisdiction_fee_amount;
          const hasFee = typeof fee === "number" && Number.isFinite(fee);
          return (
            <div key={row.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-medium">{row.row_name || "Permit"}</span>
              {row.locality_name ? <span className="text-gray-500 dark:text-slate-400">· {row.locality_name}</span> : null}
              <span className="ml-auto flex items-center gap-2">
                {status === "waived" ? (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-300">waived</span>
                ) : hasFee ? (
                  <>
                    <span className="tabular-nums">{money(fee)}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${status === "paid"
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
                      {status === "paid" ? "paid" : "due"}
                    </span>
                  </>
                ) : (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">TBD at filing</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
