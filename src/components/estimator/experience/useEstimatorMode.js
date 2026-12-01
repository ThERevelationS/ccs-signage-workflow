import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";
import { getSessionUser } from "@/components/auth/EmailGate";
import { resolveEstimatorMode } from "./estimatorMode";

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
