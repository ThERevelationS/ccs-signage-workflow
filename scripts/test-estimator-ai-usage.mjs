// X2-04 — static guard for the estimator AI usage/admin surface. Pins the
// EstimatorAiRun admin-only read tier, the estimatorAi staff-write denylist,
// the Settings → AI Usage page contract, and the wire-backed kill-switch
// toggle coverage. Run: node scripts/test-estimator-ai-usage.mjs → prints
// "PASS estimator-ai-usage".

import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, '..', rel), 'utf8');
let assertions = 0;
const check = (cond, message) => { assert.ok(cond, message); assertions += 1; };
const equal = (actual, expected, message) => { assert.equal(actual, expected, message); assertions += 1; };
const deepEqual = (actual, expected, message) => { assert.deepEqual(actual, expected, message); assertions += 1; };

const setEntries = (src, name) => {
  const start = src.indexOf(`const ${name}`);
  check(start >= 0, `${name} declaration exists`);
  const open = src.indexOf('[', start);
  const end = src.indexOf(']);', open);
  check(open >= 0 && end > open, `${name} literal block found`);
  return [...src.slice(open, end).matchAll(/'([^']+)'/g)].map((m) => m[1]);
};

// 1. EstimatorAiRun is admin-tier only in staffDataRead — never general staff.
const staffRead = read('base44/functions/staffDataRead/entry.ts');
const staffReadable = setEntries(staffRead, 'STAFF_READABLE');
const adminReadable = setEntries(staffRead, 'ADMIN_READABLE');
check(adminReadable.includes('EstimatorAiRun'), 'EstimatorAiRun is in ADMIN_READABLE');
check(!staffReadable.includes('EstimatorAiRun'), 'EstimatorAiRun is not in STAFF_READABLE');
check(
  staffRead.includes('ADMIN_READABLE.has(entityName) && user.role !== \'admin\''),
  'staffDataRead re-checks admin role for ADMIN_READABLE entities',
);

// 2. estimatorAi is denied to non-admin staff writes; the generic gateway is
// not broadened into an open GlobalSettings create/write path.
const staffWrite = read('base44/functions/staffEntityWrite/entry.ts');
const deniedMatch = staffWrite.match(/const STAFF_DENIED_SETTING_KEYS = \/\^\(([^)]+)\)\/i;/);
check(!!deniedMatch, 'STAFF_DENIED_SETTING_KEYS regex found');
check(deniedMatch[1].split('|').includes('estimatorAi'), 'estimatorAi is in denied staff settings keys');
check(
  staffWrite.includes("entityName === 'GlobalSettings' && user.role !== 'admin'"),
  'GlobalSettings denied-key enforcement remains role-aware',
);
check(staffWrite.includes("GlobalSettings: new Set(['updateMany'])"), 'generic GlobalSettings writes remain updateMany-only');
check(staffWrite.includes('Only administrators can change a setting key.'), 'non-admin staff cannot re-key a writable setting into a denied key');
check(!staffWrite.includes('EstimatorAiRun'), 'EstimatorAiRun has no generic staff write lane');

// 3. The dedicated admin settings action bootstraps/updates the singleton
// through the existing service-role CAS helper and never invokes AI.
const settingsActionPath = 'base44/functions/estimatorAiSettingsAction/entry.ts';
check(existsSync(resolve(here, '..', settingsActionPath)), 'estimatorAiSettingsAction exists');
const settingsAction = read(settingsActionPath);
check(settingsAction.includes("const SETTING_KEY = 'estimatorAi'"), 'settings action uses the estimatorAi key');
check(settingsAction.includes('authenticateSignShopSession'), 'settings action authenticates the EmailGate session');
check(settingsAction.includes("actor?.role !== 'admin'"), 'settings action is admin-only');
check(settingsAction.includes('asServiceRole.entities.GlobalSettings'), 'settings action uses service-role GlobalSettings');
check(settingsAction.includes('loadGlobalSettingSingleton'), 'settings action reads the singleton verifier');
check(settingsAction.includes('saveGlobalSettingFromSnapshot'), 'settings action writes through the CAS singleton helper');
check(settingsAction.includes("action === 'save'"), 'settings action exposes a save action');
check(settingsAction.includes('ESTIMATOR_AI_ACTIONS'), 'settings action validates against the wire registry');
check(!settingsAction.includes('InvokeLLM'), 'settings action never invokes AI');

// 4. The page exists, reads through the staff gateway, renders the required
// audit fields/filters/summary, and uses the admin role gate.
const pagePath = 'src/pages/SettingsAiUsage.jsx';
check(existsSync(resolve(here, '..', pagePath)), 'SettingsAiUsage page exists');
const page = read(pagePath);
check(page.includes('staffEntities.EstimatorAiRun.filter'), 'page reads EstimatorAiRun through staffEntities');
check(page.includes('"-created_at"'), 'usage rows sort newest first');
check(page.includes('WINDOW_LIMIT = 200'), 'usage window is capped at the last 200 rows');
for (const needle of [
  'created_at', 'user_email', 'action', 'module_key', 'model', 'status',
  'latency_ms', 'input_chars', 'output_chars', 'credits_estimated',
  'actionFilter', 'statusFilter', 'userFilter', 'blocked_killswitch', 'blocked_validation',
]) {
  check(page.includes(needle), `page references ${needle}`);
}
check(page.includes('default: enabled'), 'page labels a missing settings row as default enabled');
check(page.includes('~30 seconds per isolate'), 'page labels the per-isolate kill-switch cache delay');
check(page.includes('getSessionUser'), 'page reads the session user');
check(page.includes('role === "admin"'), 'page gates the admin surface by role');
check(page.includes('Non-admin users do not see the toggles'), 'page explicitly hides toggles from non-admin users');
check(page.includes('estimatorAiSettingsAction'), 'page uses the dedicated admin settings action');
check(page.includes('action: "save"'), 'page saves through estimatorAiSettingsAction');
check(page.includes('expected_updated_date'), 'page sends the singleton CAS version');
check(!page.includes('InvokeLLM'), 'page never invokes browser AI');

// 5. Toggle coverage is the wire registry itself — no duplicated partial list.
const wireOut = resolve(here, '.tmp-ai-usage-wire.mjs');
buildSync({
  entryPoints: [resolve(here, '../base44/shared/estimatorAiGatewayWire.ts')],
  bundle: true,
  format: 'esm',
  outfile: wireOut,
  logLevel: 'silent',
});
const { ESTIMATOR_AI_ACTIONS } = await import(pathToFileURL(wireOut).href);
rmSync(wireOut, { force: true });
const expectedActions = [
  'address_lookup',
  'artwork_extract',
  'engineering_assist',
  'estimate_review',
  'estimator_help_qa',
  'explain_estimate_number',
  'install_scope_write',
  'job_brief',
  'job_plan',
  'module_draft',
  'next_questions',
  'photo_estimate',
  'price_research',
  'propose',
  'quote_scope_draft',
  'reference_analysis',
  'revise',
  'scope_write',
];
deepEqual(
  ESTIMATOR_AI_ACTIONS.map((def) => def.action).sort(),
  expectedActions.sort(),
  'wire registry contains exactly the expected actions, including job intake',
);
check(page.includes('import { ESTIMATOR_AI_ACTIONS } from "../../base44/shared/estimatorAiGatewayWire.ts"'), 'page imports the wire registry directly');
check(page.includes('ESTIMATOR_AI_ACTIONS.map((def)'), 'page renders toggles by mapping the wire registry');
check(page.includes('saveAction(def.action'), 'each registry row wires its toggle to the action key');
check(page.includes('{ESTIMATOR_AI_ACTIONS.length} registered actions'), 'page displays the registry action count');
for (const action of expectedActions) {
  check(!page.includes(`"${action}"`) && !page.includes(`'${action}'`), `${action} is not hard-coded outside the registry`);
}

// 6. Routing and navigation integration.
const app = read('src/App.jsx');
check(app.includes("const SettingsAiUsage = lazyPage(() => import('./pages/SettingsAiUsage'))"), 'App lazy-loads SettingsAiUsage');
check(/ESTIMATOR_PAGES\s*=\s*\{[\s\S]*\n\s*SettingsAiUsage,/.test(app), 'SettingsAiUsage is in ESTIMATOR_PAGES');
const nav = read('src/components/estimator/navConfig.js');
check(nav.includes('{ label: "AI Usage", to: "/SettingsAiUsage" }'), 'estimator Settings dropdown links AI Usage');
const settingsHub = read('src/pages/EstimatorSettings.jsx');
equal((settingsHub.match(/to: "\/SettingsAiUsage"/g) || []).length >= 2, true, 'Estimator Settings hub links AI Usage in the grid and link list');
const palette = read('src/components/CommandPalette.jsx');
check(palette.includes('SettingsAiUsage'), 'command palette knows the AI Usage page');
const frontendShared = read('scripts/frontend-shared-modules.mjs');
check(frontendShared.includes("'estimatorAiGatewayWire.ts'"), 'frontend shared-module allowlist includes the AI wire');

console.log(`PASS estimator-ai-usage assertions=${assertions}`);