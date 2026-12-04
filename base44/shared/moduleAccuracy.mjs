// X4-06: estimate-accuracy aggregation, shared by the jobCostingAction backend
// and the synthetic tests. Pure and dependency-free.
//
// Per work order the flattened materials manifest (`work_order.materials`)
// carries each planned part's frozen cost and module provenance. Committed
// purchase-order cost is attributed back to modules through the PO lines'
// inventory_item_id: when several modules consume the same item, the line's
// cost splits across them in proportion to planned quantities. PO spend on
// items the estimate never planned lands in the explicit "unplanned" bucket —
// never silently averaged into a module, so an estimate that forgot materials
// reads as inaccurate instead of the cost vanishing.
//
// Per D3 this data is reporting-only: nothing here may feed AI price
// suggestions.

const clean = (v) => String(v ?? "").trim();
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const money = (n) => Math.round(n * 100) / 100;

export const UNPLANNED_MODULE_KEY = "__unplanned__";

// manifestRows: work_order.materials entries (active conversion provenance).
// Returns Map moduleKey -> { estimated_cost, items: Map itemId -> qty }.
export function manifestByModule(manifestRows) {
  const modules = new Map();
  for (const row of Array.isArray(manifestRows) ? manifestRows : []) {
    if (!row || typeof row !== "object") continue;
    const key = clean(row.module_key) || "unknown";
    if (!modules.has(key)) modules.set(key, { estimated_cost: 0, items: new Map() });
    const bucket = modules.get(key);
    const qty = num(row.quantity);
    const extended = num(row.extended_cost) || qty * num(row.unit_cost);
    bucket.estimated_cost += extended;
    const item = clean(row.inventory_item_id);
    if (item) bucket.items.set(item, (bucket.items.get(item) || 0) + qty);
  }
  return modules;
}

// Attribute one WO's committed PO cost across modules.
// poLines: flattened lines from non-cancelled POs linked to the WO, each with
// inventory_item_id + line_total (or quantity/unit_cost).
// Returns { byModule: Map key -> committed cost, unplanned }.
export function attributeCommittedCost(moduleMap, poLines) {
  const byModule = new Map();
  let unplanned = 0;
  for (const line of Array.isArray(poLines) ? poLines : []) {
    if (!line || typeof line !== "object") continue;
    const cost = num(line.line_total) || num(line.quantity) * num(line.unit_cost);
    if (!(cost > 0)) continue;
    const item = clean(line.inventory_item_id);
    // Total planned quantity of this item across every module on the job.
    let totalQty = 0;
    const consumers = [];
    for (const [key, bucket] of moduleMap) {
      const qty = bucket.items.get(item) || 0;
      if (qty > 0) {
        consumers.push([key, qty]);
        totalQty += qty;
      }
    }
    if (!item || consumers.length === 0) {
      unplanned += cost;
      continue;
    }
    for (const [key, qty] of consumers) {
      byModule.set(key, (byModule.get(key) || 0) + cost * (qty / totalQty));
    }
  }
  return { byModule, unplanned };
}

// Aggregate one job's module rows, then roll many jobs into per-module rows:
// { module_key, jobs, estimated_cost, committed_cost, variance, variance_pct }.
// accuracy_pct = how close committed came to estimated — 100 when exact,
// degrading symmetrically in either direction. Labor is deliberately absent:
// labor segments are not module-attributed, so splitting them would invent
// precision the data does not have.
export function aggregateModuleAccuracy(jobs) {
  const totals = new Map();
  for (const job of Array.isArray(jobs) ? jobs : []) {
    const moduleMap = manifestByModule(job?.materials);
    if (moduleMap.size === 0) continue; // pre-conversion or non-estimate jobs
    const { byModule, unplanned } = attributeCommittedCost(moduleMap, job?.po_lines);
    const keys = new Set([...moduleMap.keys(), ...byModule.keys()]);
    for (const key of keys) {
      if (!totals.has(key)) {
        totals.set(key, { module_key: key, jobs: 0, estimated_cost: 0, committed_cost: 0 });
      }
      const t = totals.get(key);
      t.jobs += 1;
      t.estimated_cost += moduleMap.get(key)?.estimated_cost || 0;
      t.committed_cost += byModule.get(key) || 0;
    }
    if (unplanned > 0) {
      if (!totals.has(UNPLANNED_MODULE_KEY)) {
        totals.set(UNPLANNED_MODULE_KEY, { module_key: UNPLANNED_MODULE_KEY, jobs: 0, estimated_cost: 0, committed_cost: 0 });
      }
      const t = totals.get(UNPLANNED_MODULE_KEY);
      t.jobs += 1;
      t.committed_cost += unplanned;
    }
  }
  return [...totals.values()].map((t) => {
    const variance = money(t.committed_cost - t.estimated_cost);
    const estimated = money(t.estimated_cost);
    const variancePct = estimated !== 0 ? Math.round((variance / estimated) * 1000) / 10 : null;
    return {
      module_key: t.module_key,
      jobs: t.jobs,
      estimated_cost: estimated,
      committed_cost: money(t.committed_cost),
      variance,
      variance_pct: variancePct,
      accuracy_pct: variancePct === null ? null : Math.max(0, Math.round((100 - Math.abs(variancePct)) * 10) / 10),
    };
  }).sort((a, b) => (b.estimated_cost + b.committed_cost) - (a.estimated_cost + a.committed_cost));
}
