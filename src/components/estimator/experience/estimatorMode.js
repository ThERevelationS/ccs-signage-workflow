// Guided/Pro estimator experience mode — pure resolution (no React/SDK), so it
// bundles under Node for tests. useEstimatorMode.js wraps it with the
// workspace-prefs blob + session identity.
//
// prefs.estimator.mode: "" = role default, "guided", "pro".
export function resolveEstimatorMode(prefs, user) {
  const pick = prefs?.estimator?.mode;
  if (pick === "guided" || pick === "pro") return pick;
  return user?.role === "admin" || user?.is_full_admin === true ? "pro" : "guided";
}
