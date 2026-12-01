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

export function resolveConfigModel({ requested, configOptions, fallbackModel }) {
  const options = Array.isArray(configOptions) ? configOptions : [];
  const modelOption = options.find((option) => option?.id === 'model');
  const thoughtOption = options.find((option) => option?.id === 'thought_level');
  const speedOption = options.find((option) => option?.id === 'speed');
  const resolvedModel = modelOption?.currentValue || fallbackModel || requested;
  const req = modelVariant(requested);
  const res = modelVariant(resolvedModel);
  const hasThoughtLevel = Boolean(thoughtOption);
  const hasSpeed = Boolean(speedOption);
  const effort = hasThoughtLevel
    ? String(thoughtOption.currentValue || res.effort || '').toLowerCase() || null
    : res.effort;
  const fast = hasSpeed ? speedOption.currentValue === 'ultrafast' : res.fast;
  const effectiveModel = `${res.base}${effort ? `-${effort}` : ''}${fast ? '-lightning' : ''}`;
  const matches = hasThoughtLevel || hasSpeed
    ? res.base === req.base && effort === req.effort && fast === req.fast
    : resolvedModel === requested;
  return {
    resolvedModel,
    effectiveModel,
    thoughtLevel: thoughtOption?.currentValue || null,
    speed: speedOption?.currentValue || null,
    matches,
  };
}

export function sessionMatchesRequest(options) {
  return resolveConfigModel(options).matches;
}
