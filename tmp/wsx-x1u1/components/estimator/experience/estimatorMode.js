export function resolveEstimatorMode(prefs, user) {
  const pick = prefs?.estimator?.mode;
  if (pick === "guided" || pick === "pro") return pick;
  return user?.role === "admin" || user?.is_full_admin === true ? "pro" : "guided";
}
