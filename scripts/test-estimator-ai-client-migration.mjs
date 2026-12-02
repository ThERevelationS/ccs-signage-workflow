// X2-05 — static migration guard for the estimator browser AI call sites.
// The runtime behavior is covered by the gateway smoke; this inexpensive test
// pins the browser-side contract: no direct InvokeLLM integration call, no
// client-owned prompt/model/schema, uploads still client-side, and each call
// site invokes the intended gateway action with structured input only.
// Run: node scripts/test-estimator-ai-client-migration.mjs → prints
// "PASS estimator-ai-client-migration"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, '..', rel), 'utf8');

const sites = [
  {
    file: 'src/components/estimator/foundation/FoundationAiIntake.jsx',
    action: 'module_draft',
    needles: ['module_key: "foundation"', 'scene_summary', 'catalog_stock', 'prior_draft', 'gateway?.result'],
    error: 'estimatorAiErrorMessage',
  },
  {
    file: 'src/components/estimator/foundation/AiEngineeringAssistant.jsx',
    action: 'engineering_assist',
    needles: ['module_key: "foundation"', 'input: { context: prepared.context }', 'gateway?.result?.review'],
    error: 'isEstimatorAiDisabled',
    forbid: ['file_urls'],
  },
  {
    file: 'src/components/vinylEstimator/VinylArtworkUploadDialog.jsx',
    action: 'artwork_extract',
    needles: ['module_key: "vinyl"', 'UploadFile', 'file_urls: [file_url]', 'gateway?.result?.extraction'],
    error: 'estimatorAiErrorMessage',
  },
  {
    file: 'src/components/channelLetterInstall/PhotoEstimateModal.jsx',
    action: 'photo_estimate',
    needles: ['module_key: "channel_letters"', 'UploadFile', 'file_urls: [file_url]', 'gateway?.result?.analysis'],
    error: 'estimatorAiErrorMessage',
  },
  {
    file: 'src/components/channelLetterInstall/AIInstallScopeModal.jsx',
    action: 'install_scope_write',
    needles: ['module_key: "channel_letters"', 'UploadFile', 'input: { text: rawText }', 'file_urls: mockups.map', 'gateway?.result?.scope'],
    error: 'estimatorAiErrorMessage',
  },
  {
    file: 'src/components/channelLetterInstall/AIScopeWriterModal.jsx',
    action: 'scope_write',
    needles: ['module_key: "channel_letters"', 'input: { text: rawText }', 'gateway?.result?.scope'],
    error: 'estimatorAiErrorMessage',
  },
  {
    file: 'src/components/channelLetterInstall/AddressAutocomplete.jsx',
    action: 'address_lookup',
    needles: ['placesAutocomplete', 'input: { query: q }', 'gateway?.result?.suggestions', 'ESTIMATOR_AI_DISABLED_MESSAGE'],
    error: 'isEstimatorAiDisabled',
  },
];

for (const site of sites) {
  const src = read(site.file);
  assert.equal(src.includes('InvokeLLM'), false, `${site.file}: no InvokeLLM reference remains`);
  assert.equal(src.includes('ESTIMATOR_AI_MODEL'), false, `${site.file}: no client model pin remains`);
  assert.equal(/\bprompt\s*:/.test(src), false, `${site.file}: no client-owned prompt payload remains`);
  assert.equal(src.includes('response_json_schema'), false, `${site.file}: no client-owned response schema remains`);
  assert.ok(src.includes('invokeEstimatorAiAction'), `${site.file}: uses the shared gateway client`);
  assert.ok(src.includes(`action: "${site.action}"`), `${site.file}: invokes ${site.action}`);
  assert.ok(src.includes(site.error), `${site.file}: uses distinct ai_disabled handling`);
  for (const needle of site.needles) assert.ok(src.includes(needle), `${site.file}: missing ${needle}`);
  for (const needle of site.forbid || []) assert.equal(src.includes(needle), false, `${site.file}: must not contain ${needle}`);
}

const helper = read('src/components/estimator/aiGatewayClient.js');
assert.ok(helper.includes('base44.functions.invoke("estimatorDesignAction"'), 'helper invokes estimatorDesignAction');
assert.ok(helper.includes('session_token: getSessionToken()'), 'helper sends the EmailGate session token');
assert.equal(helper.includes('InvokeLLM'), false, 'helper never invokes the browser LLM integration');
assert.ok(helper.includes('ai_disabled'), 'helper recognizes the kill-switch error');

// AddressAutocomplete's non-LLM primary path must remain first; the gateway
// fallback is only reached when the places proxy does not return a list.
const address = read('src/components/channelLetterInstall/AddressAutocomplete.jsx');
assert.ok(address.indexOf('placesAutocomplete') < address.indexOf('llmFallback()'), 'places proxy remains the primary address path');

// The server owns the newly registered module_draft prompt/schema and the
// wire registers it as a module-scoped, file-less action.
const entry = read('base44/functions/estimatorDesignAction/entry.ts');
assert.ok(entry.includes('if (action === "module_draft")'), 'server dispatches module_draft');
assert.ok(entry.includes('MODULE_DRAFT_SCHEMA'), 'server owns the module_draft schema');
assert.ok(entry.includes('moduleDraftPrompt'), 'server owns the module_draft prompt');
const wire = read('base44/shared/estimatorAiGatewayWire.ts');
assert.ok(wire.includes('"module_draft"'), 'wire registers module_draft');

console.log('PASS estimator-ai-client-migration');
