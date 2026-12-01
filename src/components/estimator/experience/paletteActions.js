// X1-09 — tiny registry for page-scoped command-palette actions. Pages
// register { id, label, hint?, run } actions while mounted; the palette merges
// them with its global actions. Module-level so any page can register without
// prop drilling or provider placement.

const scopes = new Map(); // scopeId -> Map(actionId -> action)
const listeners = new Set();
// Cached flat list — useSyncExternalStore needs a stable snapshot reference
// between change events or it re-renders forever (React #185).
let actionsCache = [];

function rebuild() {
  const out = [];
  for (const map of scopes.values()) out.push(...map.values());
  actionsCache = out;
}

function notify() {
  rebuild();
  for (const fn of listeners) {
    try { fn(); } catch { /* listener errors must not break callers */ }
  }
}

export function registerPaletteActions(scopeId, actions = []) {
  const id = String(scopeId || "default");
  const map = new Map();
  for (const a of actions) {
    if (a && a.id && a.label && typeof a.run === "function") map.set(String(a.id), a);
  }
  scopes.set(id, map);
  notify();
  return () => {
    if (scopes.delete(id)) notify();
  };
}

export function getPaletteActions() {
  return actionsCache;
}

export function subscribePaletteActions(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
