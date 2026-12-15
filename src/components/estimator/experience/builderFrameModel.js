// Pure builder-frame helpers (no React/SDK imports) — kept in a model file so
// Node test suites can bundle them without JSX, and so the filename never
// case-collides with BuilderFrame.jsx on Windows.

// Header status chip. "saved" means the source project has a persisted
// updated_date; "unsaved" means this product has never been written.
export function frameStatus({ saving = false, saveError = "", lastSavedAt = "" } = {}) {
  if (saving) return "saving";
  if (saveError) return "error";
  if (lastSavedAt) return "saved";
  return "unsaved";
}

// "Done — back to estimate": close only when save() resolves true. A false or
// thrown result leaves the editor open; the caller shows the failure message.
export async function runDone({ save, onClose } = {}) {
  try {
    const ok = await save();
    if (ok === true) {
      onClose?.();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// "← Products": a builder-registered back handler (e.g. Foundation's
// unsaved-changes confirm) takes precedence; otherwise plain onClose.
export function runBack({ back, onClose } = {}) {
  if (back) return back();
  return onClose?.();
}

// ⋯ menu filtering: Pro sees everything; Guided hides proOnly items.
export function visibleMenuItems(menu, isPro) {
  return (menu || []).filter((item) => isPro || !item?.proOnly);
}

// Manual add-on parts are priced on the estimate side, outside the module
// calculator. frozen_extended_cost is authoritative; the unit-cost x quantity
// fallback covers legacy rows written before the extended snapshot existed.
export function sumAddedPartCost(parts) {
  return (parts || []).reduce((sum, part) => {
    const extended = Number(part?.frozen_extended_cost);
    if (Number.isFinite(extended)) return sum + extended;
    const unit = Number(part?.frozen_unit_cost);
    const qty = Number.isFinite(Number(part?.quantity)) ? Number(part.quantity) : 1;
    return sum + (Number.isFinite(unit) ? unit * qty : 0);
  }, 0);
}

// When a product carries manual parts, the explain panel reconciles to the full
// product cost (module calculator + parts) so staff never see a partial number
// explained as if it were the whole — e.g. a parts-only product showing $0.
export function breakdownWithAddedParts(rows, total, totalLabel, partsTotal, partsCount) {
  if (!Array.isArray(rows) || !rows.length || !Number.isFinite(total) || !partsCount) {
    return { rows, total, totalLabel };
  }
  return {
    rows: [...rows, { category: "added_parts", label: "Added parts", amount: partsTotal }],
    total: total + partsTotal,
    totalLabel: "Builder cost + added parts",
  };
}
