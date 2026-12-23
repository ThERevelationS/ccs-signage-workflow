// X2-02/X2-03a/X2-04-schema — estimator AI gateway contract test. Bundles the
// pure shared modules under Node and pins:
//   (a) every registry action carries the required fields,
//   (b) no action allows file urls AND web context (the banned pairing),
//   (c) estimatorAiModelPolicy module keys exactly match the canonical
//       estimatorModules registry keys + permitting,
//   (d) the model pin is gpt_6_2_sol, the web pin gemini_3_8_flash, the policy
//       version 2026-12-23.sol62.v3, and web resolution is context-driven,
//   (e) the wire covers every action the browser InvokeLLM call sites need
//       (the migration inventory) plus the four legacy design actions.
// Run: node scripts/test-estimator-ai-gateway.mjs → prints "PASS estimator-ai-gateway"

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const bundle = (rel, out) => {
  const outPath = resolve(here, out);
  buildSync({
    entryPoints: [resolve(here, rel)],
    bundle: true,
    format: 'esm',
    outfile: outPath,
    logLevel: 'silent',
  });
  return outPath;
};

const wirePath = bundle('../base44/shared/estimatorAiGatewayWire.ts', '.tmp-ai-gateway-wire.mjs');
const policyPath = bundle('../base44/shared/estimatorAiModelPolicy.js', '.tmp-ai-policy.mjs');
const modulesPath = bundle('../base44/shared/estimatorModules.js', '.tmp-ai-modules.mjs');

const wire = await import(pathToFileURL(wirePath).href);
const policy = await import(pathToFileURL(policyPath).href);
const modules = await import(pathToFileURL(modulesPath).href);

const {
  ESTIMATOR_AI_ACTIONS,
  ESTIMATOR_AI_LEGACY_ACTIONS,
  getEstimatorAiActionDef,
  isEstimatorAiLegacyAction,
  estimatorAiActionViolatesContextRule,
  estimatorAiContextError,
} = wire;
const { ESTIMATOR_AI_MODEL, ESTIMATOR_AI_WEB_MODEL, ESTIMATOR_AI_POLICY_VERSION, ESTIMATOR_AI_MODULE_KEYS, estimatorAiModelFor, estimatorAiModelForInvocation } = policy;
const { ESTIMATOR_MODULES, PERMITTING_MODULE, MODULE_KEYS } = modules;

// (a) every registry action has the required fields, correctly typed.
assert.ok(Array.isArray(ESTIMATOR_AI_ACTIONS), 'ESTIMATOR_AI_ACTIONS is an array');
assert.ok(ESTIMATOR_AI_ACTIONS.length >= 10, 'registry covers at least the ten actions');
const seen = new Set();
for (const def of ESTIMATOR_AI_ACTIONS) {
  assert.equal(typeof def.action, 'string', 'action name is a string');
  assert.ok(def.action.trim(), 'action name is non-empty');
  assert.equal(seen.has(def.action), false, `${def.action} is not duplicated`);
  seen.add(def.action);
  assert.equal(typeof def.moduleScoped, 'boolean', `${def.action}.moduleScoped is boolean`);
  assert.equal(typeof def.allowFileUrls, 'boolean', `${def.action}.allowFileUrls is boolean`);
  assert.equal(typeof def.allowWebContext, 'boolean', `${def.action}.allowWebContext is boolean`);
  assert.equal(typeof def.description, 'string', `${def.action}.description is a string`);
  assert.ok(def.description.trim().length >= 20, `${def.action}.description is meaningful`);
}

// (b) no action allows both file urls and web context — the banned pairing
// is structurally impossible in the registry.
for (const def of ESTIMATOR_AI_ACTIONS) {
  assert.equal(
    estimatorAiActionViolatesContextRule(def),
    false,
    `${def.action} must not allow both file_urls and web context`,
  );
  assert.equal(
    def.allowFileUrls && def.allowWebContext,
    false,
    `${def.action} raw flags never both true`,
  );
}

// (c) the policy module keys exactly match the canonical registry keys +
// permitting, in registry order.
const canonicalPlusPermitting = [...MODULE_KEYS, PERMITTING_MODULE.key];
assert.equal(MODULE_KEYS.length, 10, 'canonical registry still has ten module keys');
assert.deepEqual(
  [...ESTIMATOR_AI_MODULE_KEYS],
  canonicalPlusPermitting,
  'policy module keys exactly match canonical registry keys + permitting',
);
for (const mod of ESTIMATOR_MODULES) {
  assert.ok(ESTIMATOR_AI_MODULE_KEYS.includes(mod.key), `policy covers ${mod.key}`);
}
assert.ok(ESTIMATOR_AI_MODULE_KEYS.includes('permitting'), 'policy covers permitting');

// (d) model pins + policy version. The flagship pin serves every non-web
// invocation; the web pin serves exactly the web-grounded ones — resolution
// is a pure function of context kind, never client-supplied.
assert.equal(ESTIMATOR_AI_MODEL, 'gpt_6_2_sol', 'model pin is gpt_6_2_sol');
assert.equal(ESTIMATOR_AI_WEB_MODEL, 'gemini_3_8_flash', 'web pin is gemini_3_8_flash');
assert.equal(ESTIMATOR_AI_POLICY_VERSION, '2026-12-23.sol62.v3', 'policy version pin');
for (const key of ESTIMATOR_AI_MODULE_KEYS) {
  assert.equal(estimatorAiModelFor(key), 'gpt_6_2_sol', `estimatorAiModelFor(${key}) returns the pinned model`);
}
assert.throws(() => estimatorAiModelFor('not_a_module'), /Unsupported/, 'unknown module keys still fail closed');
assert.equal(estimatorAiModelForInvocation(true), 'gemini_3_8_flash', 'web invocations ride the web pin');
assert.equal(estimatorAiModelForInvocation(false), 'gpt_6_2_sol', 'non-web invocations ride the flagship pin');
assert.equal(estimatorAiModelForInvocation(undefined), 'gpt_6_2_sol', 'absent web flag rides the flagship pin');
// exactly one registered action is web-permitted — the web pin exists for it alone
const webActions = ESTIMATOR_AI_ACTIONS.filter((d) => def_web(d));
function def_web(d) { return d.allowWebContext === true; }
assert.deepEqual(webActions.map((d) => d.action), ['price_research'], 'price_research remains the sole web action');

// (e) the wire covers every action the browser call sites need — the X2-05
// migration inventory (hardcoded from the live grep of InvokeLLM call sites)
// plus the four legacy design actions.
const REQUIRED_ACTIONS = [
  // generalized — browser call sites migrating in X2-05
  'artwork_extract',      // VinylArtworkUploadDialog
  'photo_estimate',       // channelLetterInstall/PhotoEstimateModal
  'install_scope_write',  // channelLetterInstall/AIInstallScopeModal
  'scope_write',          // channelLetterInstall/AIScopeWriterModal
  'address_lookup',       // channelLetterInstall/AddressAutocomplete
  'engineering_assist',   // foundation/AiEngineeringAssistant
  'module_draft',         // foundation/FoundationAiIntake
  // legacy design actions
  'reference_analysis',
  'next_questions',
  'propose',
  'revise',
];
for (const action of REQUIRED_ACTIONS) {
  const def = getEstimatorAiActionDef(action);
  assert.ok(def, `registry covers ${action}`);
}
assert.deepEqual(
  [...ESTIMATOR_AI_LEGACY_ACTIONS].sort(),
  ['next_questions', 'propose', 'reference_analysis', 'revise'],
  'exactly the four legacy actions are flagged legacy',
);
for (const action of ESTIMATOR_AI_LEGACY_ACTIONS) {
  assert.equal(isEstimatorAiLegacyAction(action), true, `${action} is legacy`);
}
assert.equal(isEstimatorAiLegacyAction('artwork_extract'), false, 'generalized actions are not legacy');
assert.equal(isEstimatorAiLegacyAction('nope'), false, 'unknown actions are not legacy');

// Call-site-grounded capability spot checks (see the wire header inventory).
const caps = Object.fromEntries(ESTIMATOR_AI_ACTIONS.map((d) => [d.action, d]));
assert.equal(caps.artwork_extract.allowFileUrls, true, 'artwork_extract allows files');
assert.equal(caps.photo_estimate.allowFileUrls, true, 'photo_estimate allows files');
assert.equal(caps.install_scope_write.allowFileUrls, true, 'install_scope_write allows mockup files');
assert.equal(caps.engineering_assist.allowFileUrls, true, 'engineering_assist allows optional reference-photo files');
assert.equal(caps.scope_write.allowFileUrls, false, 'scope_write is text-only');
assert.equal(caps.module_draft.allowFileUrls, false, 'module_draft is structured text/context only');
assert.equal(caps.module_draft.moduleScoped, true, 'module_draft is module-scoped');
assert.equal(caps.address_lookup.allowFileUrls, false, 'address_lookup is text-only');
assert.equal(caps.address_lookup.moduleScoped, false, 'address_lookup is module-agnostic');
assert.equal(caps.scope_write.moduleScoped, true, 'scope_write is module-scoped');
for (const def of ESTIMATOR_AI_ACTIONS) {
  assert.equal(def.allowWebContext, def.action === "price_research", `${def.action} — price research alone allows web context`);
}
assert.equal(caps.price_research.allowFileUrls, false, 'price research never accepts files');
assert.equal(estimatorAiContextError(caps.price_research, { fileCount: 0, useWeb: true }), null);

// estimatorAiContextError enforcement truth table.
const filesAction = caps.artwork_extract;
const textAction = caps.scope_write;
assert.equal(estimatorAiContextError(filesAction, { fileCount: 1, useWeb: true }), 'invalid_context_combination', 'files+web in one call is the banned pairing');
assert.equal(estimatorAiContextError(textAction, { fileCount: 1, useWeb: true }), 'invalid_context_combination', 'the pairing error fires even when neither kind is permitted');
assert.equal(estimatorAiContextError(textAction, { fileCount: 2, useWeb: false }), 'files_not_permitted', 'files on a text-only action are rejected');
assert.equal(estimatorAiContextError(textAction, { fileCount: 0, useWeb: true }), 'web_context_not_permitted', 'web on a non-web action is rejected');
assert.equal(estimatorAiContextError(filesAction, { fileCount: 1, useWeb: false }), null, 'files on a file action pass');
assert.equal(estimatorAiContextError(textAction, { fileCount: 0, useWeb: false }), null, 'plain text calls pass');
assert.equal(estimatorAiContextError(filesAction, {}), null, 'empty context passes');

// Registry lookup is fail-closed.
assert.equal(getEstimatorAiActionDef('unknown_action'), null, 'unknown action resolves null');
assert.equal(getEstimatorAiActionDef(''), null, 'empty action resolves null');
assert.equal(getEstimatorAiActionDef(null), null, 'null action resolves null');
assert.equal(getEstimatorAiActionDef(undefined), null, 'undefined action resolves null');

rmSync(wirePath, { force: true });
rmSync(policyPath, { force: true });
rmSync(modulesPath, { force: true });
console.log('PASS estimator-ai-gateway');
