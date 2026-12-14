import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSync } from "esbuild";
import { runInventoryPartRequest } from "../base44/shared/inventoryPartRequest.mjs";
import { normalizePartPriceEvidence } from "../src/components/estimator/experience/ai/priceEvidencePreview.js";

// Run the actual marker, Part plan and revision sequence over a JSON store.
const compile = path => buildSync({
  entryPoints: [`src/components/estimator/${path}.js`], format: "cjs", platform: "node", write: false,
}).outputFiles[0].text;
const recovery = compile("builder/builderMutationRecovery");
const sync = compile("builder/partSync");
const service = compile("parts/customProductService");
const copy = value => JSON.parse(JSON.stringify(value));
const evidence = normalizePartPriceEvidence([1000, 1401].map((unit_cost_cents, i) => ({
  source_type: "inventory_record", inventory_entity: "SignHardwareInventory", inventory_part_id: `source-${i}`,
  url: "/MasterInventory?src=sign_hardware", quoted_text: `Bracket ${unit_cost_cents} cents`,
  unit_label: "ea", currency: "USD", verification_status: "verified", unit_cost_cents,
  checked_at: "2026-01-15T12:00:00Z",
})), "each", 12.01);
const draft = { frozen_unit_cost: 12.01, price_evidence: evidence };

function fixture(interrupt) {
  const part = { id: "part", part_key: "p", builder_product_id: "product", updated_date: "p1",
    part_name: "Bracket", unit: "each", quantity: 2, builder_sync_state: "manual_addon",
    inventory_link_state: "manual", builder_data: { catalog_category: "sign_hardware" },
    frozen_unit_cost: 9, frozen_extended_cost: 18, current_unit_cost: 10, current_extended_cost: 20 };
  const product = { id: "product", estimate_id: "estimate", frozen_cost: 18, current_recalculated_cost: 20,
    frozen_customer_price: 18, updated_date: "b1" };
  const estimate = { id: "estimate", updated_date: "e1", line_items: [{
    line_id: "line", builder_product_id: "product", total_snapshot: 18, live_customer_price_snapshot: 20,
  }] };
  const writes = [], requests = [], revisions = new Map();
  function after(stage) {
    writes.push(stage);
    if (stage === interrupt) {
      interrupt = null;
      throw Error(`Lost ${stage} response`);
    }
  }
  const entity = row => ({ get: async id => {
    assert.equal(id, row.id);
    return copy(row);
  } });
  const entities = {
    BuilderPart: entity(part), BuilderProduct: entity(product), AllInOneEstimate: entity(estimate),
    SignHardwareInventory: { list: async () => [], get: async id => ({ id, cost: 13 }) },
    InventoryPartRequest: {
      get: async id => copy(requests.find(row => row.id === id)),
      filter: async query => copy(requests.filter(r => Object.keys(query).every(k => r[k] === query[k]))),
      create: async data => { requests.push(copy({ ...data, id: "request" })); return copy(requests.at(-1)); },
    },
  };
  const deps = {
    partCatalog: { inventoryRowName: () => "Fixture", inventoryUnitCost: (_, row) => row.cost },
    staffEntities: { staffEntities: entities },
    loadAllEntityRows: { loadAllEntityRows: async () => [copy(part)] },
    customerPricing: { liveCustomerUnitPrice: line => line.live_customer_price_snapshot },
    estimateMutationGuard: { assertEstimateProductMutationAllowed: async () => {} },
    priceEvidencePreview: { normalizePartPriceEvidence },
    EmailGate: { getSessionToken: () => "fixture" },
    base44Client: { base44: { functions: { invoke: async (name, { idempotency_key, revision }) => {
      assert.equal(name, "ensureBuilderPriceRevisionV2");
      if (revisions.has(idempotency_key)) assert.deepEqual(revisions.get(idempotency_key), revision);
      revisions.set(idempotency_key, copy(revision));
      after("revision");
      return { revision: { id: "revision" } };
    } } } },
    estimatePersistence: {
      expectedEstimateFields: row => ({ updated_date: row.updated_date }),
      replaceEstimateFieldsIfUnchanged: async ({ expectedFields, nextFields }) => {
        assert.equal(estimate.updated_date, expectedFields.updated_date);
        Object.assign(estimate, copy(nextFields), { updated_date: `e${writes.length + 2}` });
        after(estimate.line_items[0].price_acceptance_pending.key ? "marker" : "completion");
        return copy(estimate);
      },
    },
    builderEntityPersistence: {
      expectedBuilderEntityFields: () => ({}),
      replaceBuilderEntityFieldsIfUnchanged: async ({ id, expectedUpdatedAt, nextFields }) => {
        const row = id === part.id ? part : product;
        assert.equal(row.updated_date, expectedUpdatedAt);
        Object.assign(row, copy(nextFields), { updated_date: `${id}-updated` });
        after(id);
        return copy(row);
      },
    },
  };
  const load = source => {
    const module = { exports: {} };
    new Function("module", "require", source)(module, name => deps[name.split("/").at(-1)] || {});
    return module.exports;
  };
  deps.builderMutationRecovery = load(recovery);
  deps.partSync = load(sync);
  const { updateManualProductPart, switchManualProductPart } = load(service);
  const switchTo = inventoryId => switchManualProductPart(part.id, {
    entity: "SignHardwareInventory", inventoryId, unit: "each", categoryKey: "sign_hardware",
  });
  const save = (changes = draft) => updateManualProductPart("part", changes, { expectedPartUpdatedAt: "p1" });
  const submit = () => runInventoryPartRequest({ entities, user: { email: "staff@example.test", role: "user" },
    body: { action: "submit", source_builder_part_id: "part", estimate_id: "estimate",
      request_id: "synthetic-request-01", price_evidence: [], proposed: { cost_per_unit: 1 } } });
  const admin = body => runInventoryPartRequest({ entities, user: { email: "admin@example.test", role: "admin" }, body });
  return { save, submit, switchTo, admin, part, product, estimate, requests, revisions, writes };
}

for (const stage of ["marker", "part", "revision", "product", "completion"]) {
  test(`lost ${stage} response preserves one price and evidence through handoff`, async () => {
    const f = fixture(stage);
    await assert.rejects(f.save(), new RegExp(`Lost ${stage} response`));
    await f.save();
    assert.deepEqual(f.estimate.line_items[0].price_acceptance_pending, {});
    assert.equal(f.product.frozen_cost, 24.02);
    assert.equal(f.estimate.line_items[0].live_customer_price_snapshot, 24.02);
    assert.equal(f.revisions.size, 1);
    for (const step of ["marker", "part", "product", "completion"]) {
      assert.equal(f.writes.filter(s => s === step).length, 1, step);
    }
    const before = copy(f.part);
    const { request } = await f.submit();
    assert.equal(request.proposed.cost_per_unit, 12.01);
    assert.deepEqual(request.price_evidence, evidence);
    assert.equal((await f.submit()).request.id, request.id);
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.part, before);
  });
}

test("a different draft cannot be acknowledged by completing a previous save", async () => {
  const f = fixture("part");
  await assert.rejects(f.save(), /Lost part/);
  await assert.rejects(f.save({ ...draft, quantity: 3 }), /prior Part edit/i);
  assert.equal(f.part.quantity, 2);
  assert.deepEqual(f.estimate.line_items[0].price_acceptance_pending, {});
});

test("a partial Part write is not a completed inventory request source", async () => {
  const f = fixture("revision");
  await assert.rejects(f.save(), /Lost revision/);
  await assert.rejects(f.submit(), { status: 409 });
  assert.equal(f.requests.length, 0);
  await f.save();
  assert.deepEqual((await f.submit()).request.price_evidence, evidence);
});

test("another Product does not block submission; an existing request remains recoverable", async () => {
  const f = fixture();
  const pending = { key: "unfinished" };
  f.estimate.line_items.push({ builder_product_id: "unrelated", price_acceptance_pending: pending });
  const { request } = await f.submit();
  f.estimate.line_items[0].price_acceptance_pending = pending;
  f.part.frozen_unit_cost = 15;
  const retry = await f.submit();
  assert.equal(retry.reused, true);
  assert.deepEqual(retry.request, request);
  assert.equal(f.requests.length, 1);
});

test("same price but different evidence cannot pass as the recovered edit", async () => {
  const f = fixture("marker");
  await assert.rejects(f.save(), /Lost marker/);
  const replacement = copy(evidence);
  replacement[0].inventory_part_id = "different-source";
  await assert.rejects(f.save({ ...draft, price_evidence: replacement }), /prior Part edit/i);
  assert.deepEqual(f.part.price_evidence, evidence);
  assert.equal(f.revisions.size, 1);
});

test("a prior switch cannot confirm a different catalog selection", async () => {
  const f = fixture("part");
  f.part.price_evidence = evidence;
  await assert.rejects(f.switchTo("first"), /Lost part/);
  await assert.rejects(f.switchTo("second"), /prior Part switch/i);
  assert.equal(f.part.inventory_item_id, "first");
  assert.deepEqual(f.part.price_evidence, []);
  assert.equal(f.revisions.size, 1);
});

test("a pending edit blocks approval even after an earlier successful preview", async () => {
  const f = fixture("product");
  const { request } = await f.submit();
  const preview = { action: "preview_approval", id: request.id, proposed: { product_type: "bracket" } };
  const { catalog } = await f.admin(preview);
  await assert.rejects(f.save(), /Lost product/);
  await assert.rejects(f.admin(preview), { status: 409 });
  await assert.rejects(f.admin({ ...preview, action: "approve", expected_catalog: catalog }), { status: 409 });
  assert.deepEqual(f.requests, [request]);
  assert.equal(f.part.inventory_item_id, undefined);
});

test("concurrent Part change stops recovery before revision or Product write", async () => {
  const f = fixture("marker");
  await assert.rejects(f.save(), /Lost marker/);
  Object.assign(f.part, { updated_date: "other", frozen_unit_cost: 14 });
  await assert.rejects(f.save(), /changed while a Builder mutation was pending/);
  assert.deepEqual(f.writes, ["marker"]);
  assert.equal(f.part.frozen_unit_cost, 14);
});
