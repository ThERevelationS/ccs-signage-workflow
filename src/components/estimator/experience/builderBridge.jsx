import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

// Builder ⇄ frame bridge (X1-03). InlineProductEditor renders
// BuilderBridgeProvider + BuilderFrame around the embedded builder; a migrated
// builder calls useBuilderBridge(spec) once and the frame renders its
// save/status/menu actions in the shared sticky header.
//
// Function fields live in a ref and only primitives are published into
// provider state — otherwise a new spec object each render would loop
// setState → render → setState (the update-depth bug class this app has hit).

export const BuilderBridgeContext = createContext(null);

// X1-09 — page-level keyboard shortcut support. While a bridged builder is
// mounted its save fn is reachable here so EstimateDetail's Ctrl+S saves the
// open builder instead of the estimate. Returns null when nothing is bridged.
let activeBridgeSave = null;
export function callActiveBridgeSave() {
  return typeof activeBridgeSave === "function" ? activeBridgeSave() : null;
}

export function BuilderBridgeProvider({ children }) {
  const [actions, setActions] = useState(null);
  const register = useRef({
    set: (a) => setActions(a),
    clear: () => setActions(null),
  }).current;
  const value = useMemo(() => ({ actions, register }), [actions, register]);
  return (
    <BuilderBridgeContext.Provider value={value}>
      {children}
    </BuilderBridgeContext.Provider>
  );
}

// spec = { save: async () => boolean, saving, saveError, total, totalLabel?,
//          issueCount?, lastSavedAt?, menu?: [{ id, label, onSelect, proOnly?, danger? }] }
// Returns { bridged } — true only inside an estimate embed (provider present).
// Standalone builder pages get bridged:false and render exactly as before.
export function useBuilderBridge(spec) {
  const ctx = useContext(BuilderBridgeContext);
  const register = ctx?.register;
  const fns = useRef({ save: null, done: null, back: null, menu: [] });
  fns.current.save = spec?.save || null;
  fns.current.done = spec?.done || null;
  fns.current.back = spec?.back || null;
  fns.current.menu = spec?.menu || [];

  const menuKey = (spec?.menu || []).map((m) => `${m.id}|${m.label}|${m.proOnly ? 1 : 0}|${m.danger ? 1 : 0}`).join(";");
  const breakdownKey = JSON.stringify(spec?.costBreakdown ?? null);

  useEffect(() => {
    if (!register) return undefined;
    const menu = (spec?.menu || []).map((m) => ({
      id: m.id,
      label: m.label,
      proOnly: !!m.proOnly,
      danger: !!m.danger,
      onSelect: () => fns.current.menu.find((x) => x.id === m.id)?.onSelect?.(),
    }));
    register.set({
      save: () => fns.current.save?.(),
      done: fns.current.done ? () => fns.current.done?.() : null,
      back: fns.current.back ? () => fns.current.back?.() : null,
      saving: !!spec?.saving,
      saveError: spec?.saveError || "",
      total: spec?.total ?? null,
      totalLabel: spec?.totalLabel || "Builder cost",
      costBreakdown: JSON.parse(breakdownKey),
      issueCount: spec?.issueCount || 0,
      lastSavedAt: spec?.lastSavedAt || "",
      menu,
    });
    const bridgeSave = () => fns.current.save?.();
    activeBridgeSave = bridgeSave;
    return () => {
      if (activeBridgeSave === bridgeSave) activeBridgeSave = null;
      register.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register, spec?.saving, spec?.saveError, spec?.total, spec?.totalLabel, spec?.issueCount, spec?.lastSavedAt, menuKey, breakdownKey]);

  return { bridged: !!ctx };
}