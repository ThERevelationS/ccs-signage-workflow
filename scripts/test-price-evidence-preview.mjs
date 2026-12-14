import assert from "node:assert/strict";
import { createServer } from "node:http";
import path from "node:path";
import { build, buildSync } from "esbuild";
import { normalizePartPriceEvidence, previewEvidenceMedian, priceEvidenceKey, safeEvidenceLink } from "../src/components/estimator/experience/ai/priceEvidencePreview.js";
import { customItemEvidenceBasis, stageCustomItemPrice } from "../src/components/estimator/customItems/customItemsPriceEvidence.js";

const inventory = { source_type: "inventory_record", inventory_entity: "Inventory", inventory_part_id: "fixture",
  url: "/MasterInventory?src=equipment", verification_status: "verified", currency: "USD", unit_label: "ea",
  unit_cost_cents: 1000, quoted_text: "Bracket $10 each", checked_at: "2026-01-15T12:00:00Z" };
const vendor = { ...inventory, source_type: "vendor_page", url: "https://vendor.example.test/bracket",
  unit_cost_cents: 1401, quoted_text: "Bracket $14.01 each" };
const mismatch = { ...vendor, url: "https://vendor.example.test/unverified", verification_status: "mismatch", unit_cost_cents: 1 };
const wrongUnit = { ...vendor, url: "https://vendor.example.test/pack", unit_label: "pack", unit_cost_cents: 9900 };
const confirmed = new Set([inventory, vendor, mismatch, wrongUnit].map(priceEvidenceKey));
assert.deepEqual(previewEvidenceMedian([inventory, vendor, mismatch, wrongUnit, { ...vendor, url: `${vendor.url}#dup` }], confirmed, "ea"),
  { amounts: [1000, 1401], cents: 1201 });
assert.equal(previewEvidenceMedian([inventory], new Set(), "ea").cents, null);
assert.equal(safeEvidenceLink({ ...vendor, url: "javascript:alert(1)" }), undefined);
assert.equal(normalizePartPriceEvidence([inventory, vendor], "each", 12.01).length, 2);
assert.throws(() => normalizePartPriceEvidence([inventory, vendor], "pack", 12.01));
assert.throws(() => normalizePartPriceEvidence([inventory, vendor], "ea", 12));
assert.throws(() => normalizePartPriceEvidence([mismatch], "ea", 0.01));

const service = buildSync({
  entryPoints: ["src/components/estimator/parts/customProductService.js"],
  format: "cjs", bundle: true, write: false, platform: "node",
  external: ["@/*", "./partCatalog"],
}).outputFiles[0].text;
let part = {
  id: "part", builder_product_id: "builder", builder_sync_state: "manual", part_name: "Bracket",
  quantity: 2, unit: "each", frozen_unit_cost: 9, frozen_extended_cost: 18, current_extended_cost: 20, updated_date: "v1",
};
const line = { builder_product_id: "builder", line_id: "line", live_customer_price_snapshot: 20 };
const estimate = { id: "estimate", line_items: [line] };
const builder = { id: "builder", estimate_id: "estimate", frozen_cost: 18, current_recalculated_cost: 20 };
let plan;
let pendingAdd;
let failAddOnce = false;
let createdParts = [];
const inventorySources = [{ key: "sign_hardware", label: "Hardware" }];
const dependencies = {
  partCatalog: { inventoryRowName: () => "Replacement", inventoryUnitCost: () => 12 },
  partSync: { pricingSnapshot: () => ({}) },
  priceEvidencePreview: { normalizePartPriceEvidence },
  inventorySources: { INVENTORY_SOURCES: inventorySources },
  loadAllEntityRows: { loadAllEntityRows: async () => createdParts },
  staffEntities: { staffEntities: { BuilderPart: { get: async () => part }, BuilderProduct: { get: async () => builder },
    AllInOneEstimate: { get: async () => estimate } } },
  customerPricing: { liveCustomerUnitPrice: (record) => record.live_customer_price_snapshot },
  estimateMutationGuard: { assertEstimateProductMutationAllowed: async () => {} },
  builderMutationRecovery: {
    pendingBuilderMutation: () => pendingAdd, builderMutationHash: (input) => JSON.stringify(input),
    markBuilderMutationPending: async ({ pending }) => {
      plan = pending;
      return { markedEstimate: estimate, currentBuilder: builder, markedLine: line, canonicalPending: pending };
    },
    resumeBuilderMutation: async ({ pending }) => {
      const update = pending.part_acceptance_plan.part_updates[0];
      if (update.operation === "create") {
        if (failAddOnce) {
          failAddOnce = false;
          pendingAdd = pending;
          throw new Error("Synthetic interrupted add");
        }
        createdParts.push(update.data);
        pendingAdd = null;
      } else {
        part = { ...part, ...update.patch };
      }
    },
  },
};
const serviceModule = { exports: {} };
new Function("module", "require", service)(serviceModule, (name) => dependencies[name.split("/").at(-1)] || {});
const { updateManualProductPart, addOneOffPartToProduct, switchManualProductPart } = serviceModule.exports;
const evidence = normalizePartPriceEvidence([inventory, vendor], "each", 12.01);
await updateManualProductPart(part.id, { frozen_unit_cost: 12.01, price_evidence: evidence }, { expectedPartUpdatedAt: "v1" });
assert.deepEqual(part.price_evidence, evidence);
assert.equal(part.frozen_extended_cost, 24.02);
assert.equal(plan.builder_patch.current_recalculated_cost, 24.02);
await updateManualProductPart(part.id, { quantity: 3 });
assert.deepEqual(part.price_evidence, evidence);
await updateManualProductPart(part.id, { frozen_unit_cost: 13 });
assert.deepEqual(part.price_evidence, []);

// A catalog refresh has moved the current price from $9 to $10, but the
// estimate still carries the frozen $9. Each total must use its own baseline.
dependencies.staffEntities.staffEntities.Inventory = { get: async () => ({ id: "replacement" }) };
// Keep a second Part ($5 frozen, $8 current) and a $4 customer markup.
builder.frozen_cost = 23;
builder.current_recalculated_cost = 28;
builder.frozen_customer_price = 27;
line.live_customer_price_snapshot = 32;
for (const [edit, frozen, current] of [
  [{ quantity: 3 }, 27, 30],
  [{ quantity: 0 }, 0, 0],
  [{ frozen_unit_cost: 12 }, 24, 24],
  [{ frozen_unit_cost: 10, price_evidence: [inventory] }, 20, 20],
  ["switch", 24, 24],
]) {
  part = { id: "part", builder_product_id: "builder", builder_sync_state: "manual_addon",
    part_name: "Bracket", unit: "each", quantity: 2, frozen_unit_cost: 9, frozen_extended_cost: 18,
    current_unit_cost: 10, current_extended_cost: 20, price_delta: 2, price_state: "changed", updated_date: "v2" };
  if (edit === "switch") {
    await switchManualProductPart(part.id, { entity: "Inventory", inventoryId: "replacement", unit: "each" });
  } else {
    await updateManualProductPart(part.id, edit);
  }
  assert.equal(part.frozen_extended_cost, frozen);
  assert.equal(part.current_extended_cost, current);
  assert.equal(plan.builder_patch.frozen_cost, frozen + 5);
  assert.equal(plan.builder_patch.current_recalculated_cost, current + 8);
  assert.equal(plan.line_patch.live_total_snapshot, current + 8);
  assert.equal(plan.line_patch.customer_price_snapshot, frozen + 9);
  assert.equal(plan.line_patch.live_customer_price_snapshot, current + 12);
  assert.equal(part.price_delta, current - frozen);
  assert.equal(plan.builder_patch.price_delta, current - frozen + 3);
}
const lastPlan = plan;
await assert.rejects(updateManualProductPart(part.id, { quantity: 4 }, { expectedPartUpdatedAt: "v1" }), /changed in another session/);
assert.equal(plan, lastPlan);
builder.frozen_cost = 18;
builder.current_recalculated_cost = 20;
delete builder.frozen_customer_price;
line.live_customer_price_snapshot = 20;

const addOneOff = (patch = {}) => addOneOffPartToProduct({
  builderProductId: builder.id, expectedEstimateUpdatedAt: "v1",
  draft: { name: "Custom bracket", quantity: "2", cost_per_unit: "7.50", unit_type: "each",
    target_source_key: "sign_hardware", supplier: "Fixture", ...patch },
});
assert.throws(() => addOneOff({ cost_per_unit: "" }), /unit cost/);
assert.throws(() => addOneOff({ image_url: "javascript:alert(1)" }), /HTTPS/);
failAddOnce = true;
await assert.rejects(addOneOff(), /interrupted add/);
assert.equal(pendingAdd.kind, "builder_manual_part_add");
const oneOff = await addOneOff();
assert.equal(await addOneOff(), oneOff);
assert.equal(createdParts.length, 1);
assert.equal(oneOff.inventory_link_state, "manual");
assert.equal(oneOff.inventory_item_id, undefined);
assert.equal(oneOff.builder_sync_state, "manual_addon");
assert.equal(oneOff.builder_data.one_off_part.supplier, "Fixture");
assert.equal(oneOff.frozen_extended_cost, 15);
assert.equal(plan.builder_patch.frozen_cost, 33);
assert.equal((await addOneOff({ name: "No-charge fitting", cost_per_unit: "0" })).frozen_extended_cost, 0);

const customLine = stageCustomItemPrice({ description: "Bracket", quantity: 1.5, unit: "each" }, 12.01, evidence);
assert.equal(customLine.item_total_cost, 18.02);
assert.throws(() => stageCustomItemPrice({ quantity: 0, unit: "each" }, 12.01, evidence));
assert.equal(customItemEvidenceBasis({ ...customLine, item_total_cost: 19 }), null);

const syncModule = { exports: {} };
const sync = buildSync({
  entryPoints: ["src/components/estimator/builder/partSync.js"], bundle: false, format: "cjs", platform: "node", write: false,
}).outputFiles[0].text;
new Function("module", "require", sync)(syncModule, (name) =>
  name.endsWith("/customItemsPriceEvidence") ? { customItemEvidenceBasis } : {});
const { syncBuilderParts, acceptBuilderPartPrices } = syncModule.exports;
const currentBuilder = { id: "custom", module_key: "custom_items", price_state: "current" };
const project = { items: [customLine] };
const inputs = {
  builderProduct: currentBuilder, sourceProject: project, catalogsOverride: {}, existingPartsOverride: [],
  inventoryRowsOverride: {}, planOnly: true,
};
const initial = await syncBuilderParts(inputs);
assert.equal(initial.parts[0].current_unit_cost, 12.01);
assert.equal(initial.parts[0].current_extended_cost, 18.02);
assert.equal(initial.parts[0].frozen_unit_cost, 0);
assert.equal(initial.parts[0].price_evidence, undefined);
const accepted = await acceptBuilderPartPrices("custom", { builderOverride: currentBuilder, partsOverride: initial.parts, apply: false });
assert.deepEqual(accepted.acceptancePlan.part_updates[0].patch.price_evidence, evidence);
assert.equal(accepted.acceptancePlan.part_updates[0].patch.frozen_unit_cost, 12.01);
const seeded = await syncBuilderParts({ ...inputs, builderProduct: { ...currentBuilder, price_state: "unchecked" } });
assert.deepEqual(seeded.parts[0].price_evidence, evidence);
const changed = await syncBuilderParts({ ...inputs, existingPartsOverride: seeded.parts,
  sourceProject: { items: [{ ...customLine, item_total_cost: 19 }] } });
assert.deepEqual(changed.parts[0].price_evidence, []);
assert.equal(changed.parts[0].frozen_extended_cost, 18.02);

if (process.argv.includes("--browser")) {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { createRoot } from "react-dom/client";
      import Modal from "./src/components/estimator/aio/DetachedPartOverrideModal.jsx";
      import Picker from "./src/components/estimator/parts/MasterPartPickerModal.jsx";
      window.calls = [];
      const root = createRoot(document.querySelector("#root"));
      window.renderFixture = (props = {}) => root.render(location.pathname === "/one-off"
        ? <Picker open onAddOneOff={async (draft) => window.calls.push({ name: "one-off", payload: draft })} />
        : <Modal open mode="manual"
        part={window.loadedPart}
        {...props}
        onSave={async (changes) => {
          window.calls.push({ name: "save", payload: changes });
          await window.saveFixture(changes);
        }} />);
      window.loadFixture().then(part => { window.loadedPart = part; window.renderFixture(); });
    ` },
    bundle: true, write: false, jsx: "automatic", alias: { "@": path.resolve("src") },
    plugins: [{
      name: "fixture-io",
      setup(b) {
        b.onResolve({ filter: /(?:base44Client|EmailGate|partCatalog|aioPricing|staffEntities|inventorySources|inventoryPersistence)$/ }, ({ path }) => ({ path, namespace: "fixture" }));
        b.onLoad({ filter: /partCatalog$/, namespace: "fixture" }, () => ({ contents: `
          export const typeEditFields = () => [];
          export const typeDetails = () => [];
          export const loadMasterPartCatalog = async () => [];` }));
        b.onLoad({ filter: /staffEntities$/, namespace: "fixture" }, () => ({ contents: `export const staffEntities = {};` }));
        b.onLoad({ filter: /inventorySources$/, namespace: "fixture" }, () => ({ contents: `export const INVENTORY_SOURCES = ${JSON.stringify(inventorySources)};` }));
        b.onLoad({ filter: /inventoryPersistence$/, namespace: "fixture" }, () => ({ contents: `
          export const createInventoryRecordWithRecovery = async () => window.calls.push({ name: "inventory-write" });` }));
        b.onLoad({ filter: /aioPricing$/, namespace: "fixture" }, () => ({ contents: `export const money = (n) => "$" + n.toFixed(2);` }));
        b.onLoad({ filter: /EmailGate$/, namespace: "fixture" }, () => ({
          contents: `export const getSessionToken = () => "fixture";`,
        }));
        b.onLoad({ filter: /base44Client$/, namespace: "fixture" }, () => ({
          contents: `export const base44 = { functions: { invoke: async (name, payload) => {
            window.calls.push({ name, payload });
            if (name === "estimatorPriceEvidenceAction") return { data: { success: true, evidence: ${JSON.stringify([inventory])} } };
            return { data: { ok: true, result: { evidence: ${JSON.stringify([vendor, mismatch])} } } };
          } } };`,
        }));
      },
    }],
  });
  const server = createServer((req, res) => {
    if (req.url === "/fixture.js") {
      res.setHeader("content-type", "text/javascript");
      return res.end(bundle.outputFiles[0].text);
    }
    res.setHeader("content-type", "text/html");
    res.end('<div id="root"></div><script src="/fixture.js"></script>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.JOB_INTAKE_CHROMIUM });
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    // Cross the browser boundary into the real mutation service. Only entity
    // storage, the mutation coordinator and external calls are fixtures.
    part = { id: "part", builder_product_id: "builder", builder_sync_state: "manual",
      part_name: "Bracket", quantity: 2, unit: "each", frozen_unit_cost: 9,
      frozen_extended_cost: 18, current_unit_cost: 10, current_extended_cost: 20, updated_date: "v1" };
    let writes = 0;
    await page.exposeFunction("loadFixture", () => part);
    await page.exposeFunction("saveFixture", async changes => {
      await updateManualProductPart(part.id, changes, { expectedPartUpdatedAt: part.updated_date });
      Object.assign(builder, plan.builder_patch);
      Object.assign(line, plan.line_patch);
      part.updated_date = `v${++writes + 1}`;
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.route("**/*", (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(origin);
    await page.getByText("Check price evidence").click();
    await page.getByRole("button", { name: "Search inventory" }).click();
    await page.getByText("Bracket $10 each").waitFor();
    assert.deepEqual((await page.evaluate(() => window.calls)).map(({ payload }) => payload.action), ["search_inventory"]);
    await page.getByRole("button", { name: "Research web prices with AI" }).click();
    await page.getByText("Not verified", { exact: false }).waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 2);
    await page.getByText("No price suggested", { exact: false }).waitFor();
    await page.getByRole("checkbox", { name: /10\.00/ }).check();
    await page.getByRole("checkbox", { name: /14\.01/ }).check();
    await page.getByText("Suggested unit cost: $12.01 per ea").waitFor();
    const cost = page.getByLabel("FROZEN UNIT COST", { exact: true });
    assert.equal(await cost.inputValue(), "9");
    await page.getByRole("button", { name: "Use this price" }).click();
    assert.equal(await cost.inputValue(), "12.01");
    assert.equal(writes, 0);
    assert.equal(await page.evaluate(() => window.calls.length), 2);
    await page.getByLabel("Compare prices per").selectOption("pack");
    await page.getByText("No price suggested", { exact: false }).waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 0);
    const [, { payload }] = await page.evaluate(() => window.calls);
    assert.equal(payload.add_context_from_internet, true);
    assert.equal(payload.file_urls, undefined);
    await page.getByRole("button", { name: "Save Part" }).click();
    const saved = await page.evaluate(() => window.calls.find(({ name }) => name === "save").payload);
    assert.equal(saved.frozen_unit_cost, 12.01);
    assert.deepEqual(saved.price_evidence.map(({ unit_cost_cents }) => unit_cost_cents), [1000, 1401]);
    assert.deepEqual(saved.price_evidence, evidence);
    await page.waitForFunction(async () => (await window.loadFixture()).updated_date === "v2");
    assert.equal(writes, 1);
    assert.deepEqual(part.price_evidence, evidence);
    await page.reload();
    await page.getByText("Evidence for last saved price").click();
    assert.equal(await cost.inputValue(), "12.01");
    assert.deepEqual(await page.locator("blockquote:visible").allTextContents(), [inventory.quoted_text, vendor.quoted_text]);
    await page.getByText("Inventory / fixture", { exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Open inventory category" }).getAttribute("href"), inventory.url);
    assert.equal(await page.getByRole("link", { name: "vendor.example.test" }).getAttribute("href"), vendor.url);
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    const quantity = page.getByLabel("QUANTITY", { exact: true });
    await quantity.fill("0");
    await page.getByRole("button", { name: "Save Part" }).click();
    await page.waitForFunction(async () => (await window.loadFixture()).quantity === 0);
    assert.equal(writes, 2);
    assert.equal(builder.current_recalculated_cost, 0);
    assert.equal(line.live_customer_price_snapshot, 0);
    assert.deepEqual(part.price_evidence, evidence);
    await page.reload();
    await page.getByText("$0.00", { exact: true }).waitFor({ timeout: 3000 });
    assert.equal(await quantity.inputValue(), "0");
    for (const change of ["part", "estimate", "readOnly"]) {
      await cost.fill("17");
      await page.evaluate(kind => {
        const part = { ...window.loadedPart };
        if (kind === "part") part.updated_date = "newer";
        window.renderFixture({ part, readOnly: kind === "readOnly", expectedEstimateUpdatedAt: kind === "estimate" ? "newer" : "" });
      }, change);
      await page.getByRole("alert").waitFor({ timeout: 3000 });
      assert.equal(await cost.inputValue(), "17");
      assert.ok(await page.getByRole("button", { name: "Save Part" }).isDisabled());
      await page.locator("form").evaluate(form => form.requestSubmit());
      assert.deepEqual(await page.evaluate(() => window.calls), []);
      assert.equal(writes, 2);
      await page.reload();
      await page.getByText("Evidence for last saved price").waitFor();
      assert.equal(await cost.inputValue(), "12.01");
    }
    await cost.fill("17");
    await page.getByRole("button", { name: "Save Part" }).click();
    await page.waitForFunction(async () => (await window.loadFixture()).frozen_unit_cost === 17);
    assert.deepEqual(part.price_evidence, []);
    await page.reload();
    await page.getByText("Check price evidence").waitFor();
    assert.equal(await cost.inputValue(), "17");
    assert.equal(await page.getByText("Evidence for last saved price").count(), 0);
    await page.goto(`${origin}/one-off`);
    await page.getByRole("button", { name: /Create a one-off part/ }).click();
    await page.getByLabel("Part name").fill("Custom bracket");
    await page.getByLabel("Inventory category").selectOption("sign_hardware");
    await page.getByRole("button", { name: "Add one-off Part" }).click();
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    await page.getByLabel("Unit cost (USD)").fill("0");
    await page.getByRole("button", { name: "Add one-off Part" }).click();
    assert.deepEqual(await page.evaluate(() => window.calls), [{ name: "one-off", payload: {
      name: "Custom bracket", target_source_key: "sign_hardware", quantity: "1", unit_type: "each", cost_per_unit: "0",
    } }]);
  } finally {
    await browser?.close();
    server.close();
  }
}
console.log("PASS price evidence preview");
