import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";
import { getSessionUser } from "@/components/auth/EmailGate";
import { resolveEstimatorMode } from "./estimatorModeModel";

export { resolveEstimatorMode };

// Per-user estimator experience mode. Resolution: the user's explicit
// prefs.estimator.mode when set; otherwise the role default — Pro for admins,
// Guided for everyone else — so Brett lands in Pro with no data write.
// setMode("") returns to the role default.
export function useEstimatorMode() {
  const { prefs, patchPrefs, loaded } = useWorkspacePreferences();
  const user = getSessionUser();
  const stored = prefs?.estimator?.mode;
  const explicit = stored === "guided" || stored === "pro";
  const mode = resolveEstimatorMode(prefs, user);
  const setMode = (m) =>
    patchPrefs({ estimator: { mode: ["guided", "pro", ""].includes(m) ? m : "" } });
  return { mode, isPro: mode === "pro", isGuided: mode === "guided", setMode, explicit, loaded };
}

// Per-user Step-2 products-list density. The key is optional in the prefs
// blob so older rows (and the K-03 prefs fixture shape) need no migration;
// anything other than the explicit "dense" opt-in resolves to the default
// card layout. Writes ride the same workspace-prefs patch mechanism as
// estimator.mode/recentProducts — no second persistence path.
export function useEstimatorProductsView() {
  const { prefs, patchPrefs, loaded } = useWorkspacePreferences();
  const productsView = prefs?.estimator?.productsView === "dense" ? "dense" : "cards";
  const setProductsView = (view) =>
    patchPrefs({ estimator: { productsView: view === "dense" ? "dense" : "cards" } });
  return { productsView, isDense: productsView === "dense", setProductsView, loaded };
}