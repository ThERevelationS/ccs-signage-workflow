import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { loadGlobalSettingSingleton, saveGlobalSettingFromSnapshot } from '../../shared/globalSettingSingleton.ts';
import { ESTIMATOR_AI_ACTIONS } from '../../shared/estimatorAiGatewayWire.ts';

// Admin-only estimator AI kill-switch settings. The row is the same singleton
// estimatorDesignAction reads (GlobalSettings setting_key "estimatorAi"):
//   setting_value = { enabled?: boolean, actions?: { [action]: false } }
// The gateway treats a missing row as enabled and caches the row for roughly
// 30 seconds per isolate. This action deliberately does no AI work; it only
// reads/writes that settings row through the service role so the singleton can
// be bootstrapped safely on the first admin toggle.
const SETTING_KEY = 'estimatorAi';
const LABEL = 'Estimator AI settings';
const REGISTERED_ACTIONS = new Set(ESTIMATOR_AI_ACTIONS.map((def: any) => String(def?.action || '')));

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });

function normalizeAiSettings(value: any, { strict = false }: any = {}) {
  if (value == null) return { enabled: true, actions: {} };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw bad('Estimator AI settings must be an object.');
  }
  const rawActions = value.actions == null ? {} : value.actions;
  if (!rawActions || typeof rawActions !== 'object' || Array.isArray(rawActions)) {
    throw bad('Estimator AI action settings must be an object.');
  }
  const disabledActions: Record<string, false> = {};
  for (const [rawKey, rawValue] of Object.entries(rawActions)) {
    const key = String(rawKey || '').trim();
    if (!REGISTERED_ACTIONS.has(key)) {
      // A stored row must remain readable even if it carries a stale/manual key;
      // writes are stricter so the UI cannot save a typo into the kill switch.
      if (strict) throw bad(`Unknown estimator AI action "${key}".`);
      continue;
    }
    if (rawValue === false) {
      disabledActions[key] = false;
    } else if (rawValue !== true) {
      throw bad(`Estimator AI action "${key}" must be true or false.`);
    }
  }
  const actions: Record<string, false> = {};
  for (const key of Object.keys(disabledActions).sort()) actions[key] = false;
  return {
    // Only an explicit false disables the master switch; a missing row/key is
    // enabled, matching the gateway exactly.
    enabled: value.enabled !== false,
    actions,
  };
}

function recordView(record: any) {
  if (!record?.id) return null;
  return {
    id: record.id,
    setting_key: record.setting_key,
    setting_value: record.setting_value,
    updated_date: record.updated_date,
  };
}

function errorStatus(error: any) {
  const explicit = Number(error?.status || 0);
  if ([400, 401, 403, 404, 409, 429].includes(explicit)) return explicit;
  const message = String(error?.message || error || '');
  if (/changed|created concurrently|simultaneous|duplicate|ambiguous|preserved/i.test(message)) return 409;
  return 500;
}

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 1 });
    const body = await req.json().catch(() => ({}));
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (!actor?.email) return Response.json({ error: 'Authentication required' }, { status: 401 });
    if (actor?.role !== 'admin') {
      return Response.json({ error: 'Admin access is required.' }, { status: 403 });
    }

    const Settings = base44.asServiceRole.entities.GlobalSettings;
    const action = String(body?.action || 'get').trim();

    if (action === 'get') {
      const record = await loadGlobalSettingSingleton({ entity: Settings, settingKey: SETTING_KEY, label: LABEL });
      return Response.json({
        success: true,
        settings: normalizeAiSettings(record?.setting_value),
        record: recordView(record),
        exists: !!record?.id,
      });
    }

    if (action === 'save') {
      const settings = normalizeAiSettings(body?.value ?? body?.setting_value, { strict: true });
      if (JSON.stringify(settings).length > 4000) throw bad('Estimator AI settings payload is too large.');
      const result = await saveGlobalSettingFromSnapshot({
        entity: Settings,
        settingKey: SETTING_KEY,
        settingValue: settings,
        expectedId: String(body?.expected_id || '').trim(),
        expectedUpdatedDate: String(body?.expected_updated_date || '').trim(),
        label: LABEL,
      });
      return Response.json({
        success: true,
        settings: normalizeAiSettings(result?.record?.setting_value),
        status: result?.status || 'updated',
        record: recordView(result?.record),
        exists: !!result?.record?.id,
      });
    }

    return Response.json({ error: 'Invalid estimator AI settings action.' }, { status: 400 });
  } catch (error: any) {
    const status = errorStatus(error);
    if (status === 500) console.error('estimatorAiSettingsAction error:', error?.message || error);
    return Response.json({
      error: status === 500 ? 'Estimator AI settings could not be saved safely.' : error?.message,
    }, { status });
  }
});
