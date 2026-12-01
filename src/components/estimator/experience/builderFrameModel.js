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