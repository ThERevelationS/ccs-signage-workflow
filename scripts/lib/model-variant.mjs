// Devin ACP models effort as a separate config option: `--model swe-2-flash-max`
// resolves to model swe-2-flash-medium + thought_level max (+ speed standard).
// These helpers compare the requested variant id against what the session
// actually resolved so a variant resolution is not treated as a mismatch.
import { modelEffort } from './model-catalog.mjs';

export function modelVariant(id) {
  const value = String(id || '');
  const fast = /-(?:lightning|ultrafast)$/i.test(value);
  const withoutSpeed = value.replace(/-(?:lightning|ultrafast)$/i, '');
  const match = withoutSpeed.match(/^(.*?)(?:-(minimal|low|medium|high|xhigh|max))?$/i);
  const base = match?.[1] || withoutSpeed;
  const effort = modelEffort(withoutSpeed, base);
  return { base, effort: effort === 'default' ? null : effort, fast };
}

export function resolveConfigModel({ requested, configOptions, fallbackModel, resolvedModel: flatModel, thoughtLevel: flatThought, speed: flatSpeed }) {
  const options = Array.isArray(configOptions) ? configOptions : [];
  const modelOption = options.find((option) => option?.id === 'model');
  const thoughtOption = options.find((option) => option?.id === 'thought_level');
  const speedOption = options.find((option) => option?.id === 'speed');
  const resolvedModel = modelOption?.currentValue || flatModel || fallbackModel || requested;
  const req = modelVariant(requested);
  const res = modelVariant(resolvedModel);
  // Two input shapes: ACP configOptions entries (session creation) or flat
  // fields (introspecting an existing session: model/thought_level/speed).
  const hasThoughtLevel = Boolean(thoughtOption) || flatThought != null;
  const hasSpeed = Boolean(speedOption) || flatSpeed != null;
  const effortSource = thoughtOption ? thoughtOption.currentValue : flatThought;
  const effort = hasThoughtLevel
    ? String(effortSource || res.effort || '').toLowerCase() || null
    : res.effort;
  const fast = hasSpeed
    ? (speedOption ? speedOption.currentValue === 'ultrafast' : /ultrafast|lightning/i.test(String(flatSpeed || '')))
    : res.fast;
  const effectiveModel = `${res.base}${effort ? `-${effort}` : ''}${fast ? '-lightning' : ''}`;
  // Effort is pinned only when the request carries a suffix — a bare model id
  // accepts any thought level. Speed is strict both ways: lightning variants
  // cost more, so an unpinned request must not silently reuse a fast session.
  const matches = hasThoughtLevel || hasSpeed
    ? res.base === req.base && (req.effort == null || effort === req.effort) && fast === req.fast
    : resolvedModel === requested;
  return {
    resolvedModel,
    effectiveModel,
    thoughtLevel: thoughtOption?.currentValue || flatThought || null,
    speed: speedOption?.currentValue || flatSpeed || null,
    matches,
  };
}

export function sessionMatchesRequest(options) {
  return resolveConfigModel(options).matches;
}
