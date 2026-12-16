// Job intake draft persistence (2026-12-15): the draft rides the blank-Product
// recovery marker so an interrupted creation still delivers it to the Builder
// after Resume Product Add, lands on the completed line as intake_draft, and is
// consumed by the first successful Builder save. Behavioral coverage bundles
// the real blankProductService against a fake entity store; static assertions
// pin the EstimateDetail/InlineProductEditor/builderService wiring.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

// --- Fake entity store -------------------------------------------------------
const store = {
  estimate: null,
  projects: new Map(),
  builderProducts: new Map(),
};

const stubs = {
  '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({ data: {} }) } };',
  '@/components/auth/EmailGate': 'export const getSessionToken = () => "token";',
  '@/components/estimator/builder/builderService': `export const ensureBuilderProductForLine = async (args) => {
    if (globalThis.__draftTest.failFirstEnsure) {
      globalThis.__draftTest.failFirstEnsure = false;
      throw new Error("simulated browser crash mid-insertion");
    }
    const id = "bp-" + (args.line.project_id || "custom");
    globalThis.__draftTest.builderProducts.set(id, { id, estimate_id: args.estimate.id });
    return { builderProduct: { id }, line: { ...args.line, builder_product_id: id } };
  };`,
  '@/components/estimator/builder/builderMutationRecovery': `
    export const builderMutationHash = (value) => "h" + JSON.stringify(value).length + "_" + Object.keys(value).length;
    export const pendingBuilderMutation = (line) => (line && line.price_acceptance_pending && typeof line.price_acceptance_pending === "object" && line.price_acceptance_pending.key) ? line.price_acceptance_pending : null;
    export const recoveryPatchDiffers = () => true;`,
  '@/components/estimator/estimateMutationGuard': 'export const assertEstimateProductMutationAllowed = async () => {};',
  '@/components/estimator/estimatePersistence': `
    export const expectedEstimateFields = () => ({});
    export const replaceEstimateFieldsIfUnchanged = async ({ estimateId, nextFields }) => {
      const current = globalThis.__draftTest.store.estimate;
      if (!current || current.id !== estimateId) throw new Error("estimate missing: " + estimateId);
      globalThis.__draftTest.store.estimate = { ...current, ...nextFields, updated_date: "u" + Date.now() + Math.random() };
      return globalThis.__draftTest.store.estimate;
    };`,
  '@/components/estimator/builder/builderEntityPersistence': `
    export const expectedBuilderEntityFields = () => ({});
    export const expectedEntityFields = () => ({});
    export const replaceBuilderEntityFieldsIfUnchanged = async ({ nextFields, id }) => ({ id, ...nextFields });
    export const replaceEntityFieldsIfUnchanged = async ({ entity, id, nextFields }) => {
      const row = globalThis.__draftTest.store.projects.get(id);
      const next = { ...row, ...nextFields };
      globalThis.__draftTest.store.projects.set(id, next);
      return next;
    };`,
  '@/components/staff/staffEntities': `export const staffEntities = new Proxy({}, { get: (target, name) => {
    if (name === "AllInOneEstimate") return { get: async () => globalThis.__draftTest.store.estimate };
    if (name === "BuilderProduct") return { get: async (id) => globalThis.__draftTest.builderProducts.get(id) || null };
    return {
      get: async (id) => globalThis.__draftTest.store.projects.get(id) || null,
      create: async (data) => {
        const id = "proj-" + globalThis.__draftTest.store.projects.size + "-" + Math.random().toString(36).slice(2, 8);
        const row = { id, ...data, updated_date: "p1" };
        globalThis.__draftTest.store.projects.set(id, row);
        return row;
      },
      filterFresh: async (query) => [...globalThis.__draftTest.store.projects.values()].filter((row) => row.notes === query.notes),
      filter: async (query) => [...globalThis.__draftTest.store.projects.values()].filter((row) => row.notes === query.notes),
      update: async () => ({}),
    };
  } });`,
};

const bundle = await build({
  entryPoints: ['src/components/estimator/products/blankProductService.js'], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
  plugins: [{ name: 'draft-test-stubs', setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'stub' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: stubs[args.path], loader: 'js' }));
  } }],
});
globalThis.__draftTest = { store, builderProducts: store.builderProducts, failFirstEnsure: false };
const { addBlankProduct, resumeBlankProductInsertion } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const draft = {
  edit: { install_environment: 'exterior', items: [{ sign_type: 'flush_channel', size: 'medium', qty: 4, installation_height_feet: 10, actions: ['clean', 'reseal'] }] },
  preview: [['Service environment', 'exterior']],
  issues: [],
  warnings: ['Review working access.'],
};
const freshEstimate = () => {
  store.estimate = { id: 'est-1', updated_date: 'v1', client_name: 'ZZ', customer_id: 'c1', estimate_number: 'EST-00017', status: 'draft', line_items: [] };
  store.projects.clear();
  store.builderProducts.clear();
};
const baseArgs = { estimateId: 'est-1', moduleKey: 'maintenance', sourceEntity: 'MaintenanceProject', productName: 'ZZ — Sign Maintenance', builderName: 'Sign Maintenance' };

// 1. Happy path: the completed line carries intake_draft and a cleared marker.
{
  freshEstimate();
  const result = await addBlankProduct({ ...baseArgs, jobDraft: draft });
  assert.ok(result.line.intake_draft, 'completed line carries intake_draft');
  assert.deepEqual(result.line.intake_draft, draft, 'draft round-trips exactly');
  assert.deepEqual(result.line.price_acceptance_pending, {}, 'marker cleared on completion');
  assert.ok(result.line.builder_product_id, 'builder product assigned');
  const persisted = store.estimate.line_items.find((l) => l.line_id === result.line.line_id);
  assert.deepEqual(persisted.intake_draft, draft, 'draft persisted in the estimate document');
}

// 2. Interrupted creation: the draft survives in the pending marker and the
//    resume delivers it — the exact gap found live on 2026-12-15.
{
  freshEstimate();
  globalThis.__draftTest.failFirstEnsure = true;
  await assert.rejects(addBlankProduct({ ...baseArgs, jobDraft: draft }), /simulated browser crash/);
  const interrupted = store.estimate.line_items[0];
  assert.equal(interrupted.price_acceptance_pending.kind, 'builder_blank_product_insert', 'marker pending after crash');
  assert.deepEqual(interrupted.price_acceptance_pending.job_draft, draft, 'draft rides the recovery marker');
  assert.equal(interrupted.intake_draft, undefined, 'no intake_draft before completion');

  const resumed = await resumeBlankProductInsertion({ estimateId: 'est-1', lineId: interrupted.line_id });
  assert.deepEqual(resumed.line.intake_draft, draft, 'resumed completion delivers the draft');
  assert.deepEqual(resumed.line.price_acceptance_pending, {}, 'marker cleared after resume');
}

// 3. No draft: nothing is written, keys absent entirely.
{
  freshEstimate();
  const result = await addBlankProduct({ ...baseArgs });
  assert.equal('intake_draft' in result.line, false, 'no intake_draft key without a draft');
  assert.equal('job_draft' in (result.line.price_acceptance_pending || {}), false);
}

// 4. Unserializable / oversized drafts degrade gracefully: creation succeeds.
{
  freshEstimate();
  const huge = { edit: { blob: 'x'.repeat(30 * 1024) }, preview: [], issues: [] };
  const result = await addBlankProduct({ ...baseArgs, jobDraft: huge });
  assert.equal('intake_draft' in result.line, false, 'oversized draft dropped, creation unaffected');
  const circular = {};
  circular.self = circular;
  freshEstimate();
  const result2 = await addBlankProduct({ ...baseArgs, jobDraft: circular });
  assert.equal('intake_draft' in result2.line, false, 'unserializable draft dropped, creation unaffected');
}

// 5. Empty-object drafts are not persisted (nothing to apply).
{
  freshEstimate();
  const result = await addBlankProduct({ ...baseArgs, jobDraft: {} });
  assert.equal('intake_draft' in result.line, false, 'empty draft skipped');
}

// --- Static wiring assertions ------------------------------------------------
const detail = readFileSync('src/pages/EstimateDetail.jsx', 'utf8');
assert.match(detail, /addBlankProduct\(\{[\s\S]*?jobDraft,[\s\S]*?\}\)/, 'addSection passes jobDraft into addBlankProduct');

const inline = readFileSync('src/components/estimator/aio/InlineProductEditor.jsx', 'utf8');
assert.match(inline, /jobDraft=\{line\.jobDraft \|\| line\.intake_draft \|\| undefined\}/, 'editor falls back to the persisted intake draft');

const service = readFileSync('src/components/estimator/builder/builderService.js', 'utf8');
assert.match(service, /\.\.\.consumeLineIntakeDraft\(item\),/, 'builder save consumes the draft through the helper');
assert.match(service, /export const consumeLineIntakeDraft = /, 'the consumption helper is exported for coverage');
// The consumption must be inside recordBuilderSave's line sync — the universal
// save path — not a recovery or reconciliation write.
const saveStart = service.indexOf('async function recordBuilderSaveOnce');
const saveEnd = service.indexOf('export async function deleteBuilderProductCascade');
assert.ok(saveStart > 0 && saveEnd > saveStart, 'recordBuilderSaveOnce located');
const saveBody = service.slice(saveStart, saveEnd);
assert.match(saveBody, /consumeLineIntakeDraft\(item\)/, 'consumption lives in the builder save line sync');

console.log('PASS blank-product-draft');
