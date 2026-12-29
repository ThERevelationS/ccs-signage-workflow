// One place that answers "may this app spend AI credits right now?".
//
// The owner controls it from the estimator AI settings row (GlobalSettings
// setting_key "estimatorAi", shape { enabled?: boolean, actions?: {...} }).
// ABSENT row => enabled, so nothing breaks before the row is seeded; only an
// explicit enabled:false stops the app. The read is cached per isolate for 30s
// (same trade the estimator gateway makes) so a toggle takes up to ~30s per
// isolate to engage and no entity read is spent on every AI call.
//
// A read failure never becomes a fake "disabled" state: the last known value is
// served and the next window retries.

const SETTING_KEY = "estimatorAi";
const CACHE_MS = 30_000;

let cache: { at: number; enabled: boolean } = { at: 0, enabled: true };

export async function aiSpendingEnabled(base44: any): Promise<boolean> {
  const now = Date.now();
  if (now - cache.at < CACHE_MS) return cache.enabled;
  let enabled = cache.enabled;
  try {
    const rows = await base44.asServiceRole.entities.GlobalSettings.filter({ setting_key: SETTING_KEY }, "-updated_date", 1);
    const value = rows?.[0]?.setting_value;
    enabled = !(value && typeof value === "object" && (value as any).enabled === false);
  } catch {
    // Keep the cached value; retry on the next window.
  }
  cache = { at: now, enabled };
  return enabled;
}

export const AI_DISABLED_MESSAGE = "AI is temporarily turned off. You can keep working manually and try again later.";