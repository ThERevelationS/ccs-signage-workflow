// Validates v6-x7-bagged.cjs expectations against the real shared module (offline dry-run).
// Run: node v6-dryrun.mjs — expects the deploy worktree at D:/DevinProjects/ccs-deploy-tip.
// One-off dry-run: drives runInventoryPartRequest with the EXACT action sequence
// and payload shapes v6-x7-bagged.cjs uses live, validating its expectations
// against the real shared module.
// Staleness guard (2026-12-18): the module must be the X7-publish build — a stale
// or recreated deploy worktree would silently validate the wrong behavior.
import { readFileSync } from "node:fs";
const MODULE_PATH = "D:/DevinProjects/ccs-deploy-tip/base44/shared/inventoryPartRequest.mjs";
{
  let text = "";
  try { text = readFileSync(MODULE_PATH, "utf8"); } catch { /* missing worktree */ }
  if (!text.includes("bagged_concrete")) {
    console.error("v6-dryrun: " + MODULE_PATH + " is missing or predates the X7 bagged-concrete change.");
    console.error("Recreate the deploy worktree at current origin/main before trusting this dry-run.");
    process.exit(1);
  }
}
const { runInventoryPartRequest } = await import("file:///" + MODULE_PATH);

const staff = { email: "staff@example.test", role: "user" };
const admin = { email: "admin@example.test", role: "admin" };

const rows = [];
let version = 0;
const matches = (row, query) => Object.entries(query).every(([k, v]) => row[k] === v);
const requests = {
  create: async (data) => {
    const row = { ...structuredClone(data), id: `r${rows.length}`, updated_date: String(++version) };
    rows.push(row); return structuredClone(row);
  },
  get: async (id) => structuredClone(rows.find((r) => r.id === id)),
  filter: async (query, sort, limit, offset = 0) =>
    structuredClone(rows.filter((r) => matches(r, query)).slice(offset, offset + limit)),
  updateMany: async (query, { $set }) => {
    const row = rows.find((item) => matches(item, query));
    if (!row) return { updated: 0 };
    Object.assign(row, $set, { updated_date: String(++version) });
    return { updated: 1 };
  },
};
// bag-unit concrete part — v6's target fixture shape
const part = {
  id: "part", part_name: "Concrete", unit: "bag", frozen_unit_cost: 6.25, builder_product_id: "product",
  builder_sync_state: "manual_addon", inventory_link_state: "manual",
  builder_data: { one_off_part: { categoryKey: "concrete_stone" } },
  price_evidence: [], updated_date: "initial",
};
const byId = (row) => ({
  get: async (id) => id === row.id ? structuredClone(row) : undefined,
  updateMany: async () => ({ updated: 0 }),
});
const foundationRows = [];
const foundation = {
  list: async (sort, limit, offset) => structuredClone(foundationRows.slice(offset, offset + limit)),
  filter: async (query) => structuredClone(foundationRows.filter((r) => matches(r, query))),
  create: async (data) => {
    const row = { ...structuredClone(data), id: `f${foundationRows.length}` };
    foundationRows.push(row); return structuredClone(row);
  },
  get: async (id) => structuredClone(foundationRows.find((r) => r.id === id)),
};
const entities = {
  InventoryPartRequest: requests, BuilderPart: byId(part), FoundationInventory: foundation,
  BuilderProduct: byId({ id: "product", estimate_id: "estimate" }),
  AllInOneEstimate: byId({ id: "estimate", line_items: [{ builder_product_id: "product" }] }),
};
const run = (body, user = staff) => runInventoryPartRequest({ entities, user, body });
const fails = [];

// 1. submit exactly as v6 does
const submitted = await run({ action: "submit", request_id: "zzbaggedx7test01", source_builder_part_id: part.id, estimate_id: "estimate" });
const rid = submitted.request?.id;
console.log("submit: request id", rid, "| partLinked:", !!submitted.request?.source_builder_part_id);
if (!rid) fails.push("no request id");

// 2. review — v6 expects types to include bagged_concrete and inputs type-restricted
const review = await run({ action: "review", id: rid }, admin);
const opts = review.options?.concrete_stone || {};
console.log("review: unit_mode =", JSON.stringify(review.unit_mode));
console.log("review: types =", JSON.stringify(opts.types));
console.log("review: inputs =", JSON.stringify(opts.inputs));
const baggedOffered = (opts.types || []).includes("bagged_concrete");
const brickRestricted = (opts.inputs || []).every((i) => Array.isArray(i[4]) && i[4].includes("brick_stone"));
console.log("v6 expectation — baggedTypeOffered:", baggedOffered, "| brickInputsRestricted:", brickRestricted);
if (!baggedOffered) fails.push("bagged not offered");
if (!brickRestricted) fails.push("brick inputs not restricted");

// 3. preview with v6's exact proposed payload
const proposed = { ...(review.request?.proposed || {}), material_type: "bagged_concrete", unit_type: "per_piece", cost_per_unit: 6.25 };
console.log("v6 proposed payload:", JSON.stringify(proposed));
const preview = await run({ action: "preview_approval", id: rid, proposed }, admin);
const cat = preview.catalog || {};
console.log("preview catalog:", JSON.stringify({
  material_type: cat.material_type, unit: cat.unit, cost_per_unit: cat.cost_per_unit,
  show_in_foundation: cat.show_in_foundation,
  brickKeys: Object.keys(cat).filter((k) => k.startsWith("brick_")),
  material_name: cat.material_name,
}));
const previewOk = cat.unit === "bag" && cat.show_in_foundation === true && cat.material_type === "bagged_concrete"
  && Object.keys(cat).filter((k) => k.startsWith("brick_")).length === 0;
console.log("v6 expectation — previewOk:", previewOk);
if (!previewOk) fails.push("preview mismatch");

// 4. negatives exactly as v6 does
for (const [label, prop] of [
  ["brick-no-dims", { ...proposed, material_type: "brick_stone" }],
  ["rebar-unsupported", { ...proposed, material_type: "rebar" }],
]) {
  try {
    await run({ action: "preview_approval", id: rid, proposed: prop }, admin);
    console.log(label, ": NOT-REJECTED — v6 would FAIL"); fails.push(label + " not rejected");
  } catch (e) { console.log(label, ": rejected", e.status || "?", "—", e.message.slice(0, 60)); if (e.status !== 400) fails.push(label + " wrong status"); }
}

// 5. withdraw exactly as v6 default mode does
const wd = await run({ action: "withdraw", id: rid });
console.log("withdraw: status =", (wd.request || wd).status);
if ((wd.request || wd).status !== "withdrawn") fails.push("withdraw failed");

// 6. standalone fallback path — v6 uses this when no ZZ bag part exists on the estimate
rows.length = 0;
const standalone = await run({ action: "submit", request_id: "zzbaggedx7test02", proposed: {
  name: "ZZ QA bagged concrete 80lb", target_source_key: "concrete_stone",
  unit_type: "bag", cost_per_unit: 6.25, description: "ZZ synthetic verification request",
} });
const rid2 = standalone.request?.id;
console.log("standalone submit: id", rid2, "| status", standalone.request?.status);
if (!rid2) fails.push("standalone submit failed");
else {
  const review2 = await run({ action: "review", id: rid2 }, admin);
  console.log("standalone review: unit_mode =", JSON.stringify(review2.unit_mode), "| types:", JSON.stringify(review2.options?.concrete_stone?.types));
  const proposed2 = { ...(review2.request?.proposed || {}), material_type: "bagged_concrete", unit_type: "per_piece", cost_per_unit: 6.25 };
  try {
    const pv2 = await run({ action: "preview_approval", id: rid2, proposed: proposed2 }, admin);
    const c2 = pv2.catalog || {};
    console.log("standalone preview: unit =", c2.unit, "| show_in_foundation =", c2.show_in_foundation);
    if (c2.unit !== "bag" || c2.show_in_foundation !== true) fails.push("standalone preview mismatch");
  } catch (e) { console.log("standalone preview REJECTED:", e.message.slice(0, 80)); fails.push("standalone preview rejected"); }
  await run({ action: "withdraw", id: rid2 });
}

console.log(fails.length ? "DRY-RUN FAILURES: " + fails.join("; ") : "DRY-RUN PASS — v6 expectations align with the real module");
process.exitCode = fails.length ? 1 : 0;
