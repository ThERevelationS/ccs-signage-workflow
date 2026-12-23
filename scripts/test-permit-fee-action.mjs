import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { build, buildSync, transformSync } from "esbuild";
import { resolve } from "node:path";
import { pricePermitFeeProject, mergePermitFeeSectionActuals } from "../base44/shared/permitFeeModel.mjs";
import { copyPermitFeeProject } from "../base44/shared/permitFeeCopy.mjs";

const source = transformSync(readFileSync("base44/functions/permitFeeAction/entry.ts", "utf8"), {
  loader: "ts", format: "cjs",
}).code;
const estimate = { id: "estimate", updated_date: "e1", status: "draft", line_items: [{ module_key: "permitting", project_id: "project" }] };
const fees = [{ status: "paid", locality_id: "city", locality_office_id: "planning", actual_amount: 500, invoiced_invoice_id: "invoice" }];
const project = { id: "project", estimate_id: estimate.id, updated_date: "p1", fee_sections: fees };
const locality = { id: "city", name: "City", offices: [
  { id: "planning", name: "Planning" },
  { id: "building", name: "Building", office_types: ["Building"], fee_structured: { flat: 300 } },
] };
const reads = [];
const writes = [];
let handler;
let casCount = 1;
const provisioned = [];
let loseCreateReceipt = false;
let permitLinks = [];
let workOrder = null;
let losePermitReceipt = false;
let loseStampCas = false;
let permitCreates = 0;
let failPermitBeforeWrite = false;
let failedPermitAttempts = 0;
const estimateWrites = [];
let estimateCasCount = 1;
let persistProjectChanges = false;
runInNewContext(source, {
  Deno: { serve: (fn) => { handler = fn; } },
  Response, console, crypto,
  require: (name) => {
    if (name.startsWith("npm:")) return { createClientFromRequest: () => ({
      asServiceRole: { entities: {
        AllInOneEstimate: {
          get: async () => { reads.push("estimate"); return estimate; },
          updateMany: async (query, { $set }) => {
            estimateWrites.push(structuredClone({ query, patch: $set }));
            if (estimateCasCount === 1) Object.assign(estimate, structuredClone($set));
            return { updated: estimateCasCount };
          },
        },
        PermitLocality: { get: async () => locality },
        WorkOrder: { get: async () => workOrder },
        PermitLineItem: {
          get: async (id) => structuredClone(permitLinks.find((row) => row.id === id)),
          updateMany: async (query, patch) => {
            const row = permitLinks.find((row) => row.id === query.id && row.work_order_id === query.work_order_id &&
              row.updated_date === query.updated_date);
            if (!row) return { updated: 0 };
            Object.assign(row, patch.$set, { updated_date: "row-next" });
            return { updated: 1 };
          },
          filter: async (query) => {
            if (query.work_order_id) return permitLinks.filter((row) => row.work_order_id === query.work_order_id);
            assert.equal(query.permit_fee_project_id, project.id);
            return query.permit_fee_section_id
              ? permitLinks.filter((row) => row.permit_fee_section_id === query.permit_fee_section_id)
              : permitLinks;
          },
          create: async (payload) => {
            if (failPermitBeforeWrite) {
              failedPermitAttempts++;
              throw new Error("Unknown create outcome");
            }
            const row = { ...payload, id: `permit-line-${++permitCreates}` };
            permitLinks.push(row);
            if (losePermitReceipt) throw new Error("Permit create receipt lost");
            return row;
          },
        },
        PermitFeeProject: {
          filter: async ({ creation_request_key }) => provisioned.filter((row) => row.creation_request_key === creation_request_key),
          create: async (data) => {
            const row = { ...data, id: "provisioned" };
            provisioned.push(row);
            if (loseCreateReceipt) throw new Error("Create receipt lost");
            return row;
          },
          get: async () => { reads.push("project"); return structuredClone(project); },
          updateMany: async (query, patch) => {
            writes.push(structuredClone({ query, patch }));
            if (loseStampCas && patch?.$set?.fee_sections?.some((section) => section.permit_line_item_id)) return { updated: 0 };
            if (persistProjectChanges) {
              if (casCount !== 1 || query.updated_date !== project.updated_date) return { updated: 0 };
              Object.assign(project, structuredClone(patch.$set), { updated_date: `${project.updated_date}-next` });
            }
            return { updated: casCount };
          },
        },
      } },
    }) };
    if (name.endsWith("signShopSession.ts")) return { authenticateSignShopSession: async (_, token) => token === "staff" ? { email: "staff@example.test" } : null };
    if (name.endsWith("entityRateLimitRetry.ts")) return { withEntityRateLimitRetry: (client) => client };
    if (name.endsWith("permitFeeModel.mjs")) return { pricePermitFeeProject, mergePermitFeeSectionActuals };
    if (name.endsWith("permitFeeCopy.mjs")) return { copyPermitFeeProject };
    throw new Error(`Unexpected import: ${name}`);
  },
});

const call = (patch, action = "save_service") => handler(new Request("https://example.test", {
  method: "POST",
  body: JSON.stringify({
    session_token: "staff", action, estimate_id: "estimate", project_id: "project",
    expected_project_updated_date: "p1", expected_estimate_updated_date: "e1",
    service_section: { enabled: true, taxable: false, mode: "per_office", rate: 75 },
    ...patch,
  }),
}));

assert.equal((await call({ session_token: "" })).status, 401);
assert.deepEqual(reads, []);
assert.equal((await call({ project_id: "unlinked" })).status, 404);
assert.deepEqual(reads, ["estimate"]);
assert.equal((await call({}, "record_fee")).status, 400);
const loaded = await call({}, "get_project");
assert.equal(loaded.status, 200);
assert.equal((await loaded.json()).can_edit_service, true);
project.estimate_id = "other";
assert.equal((await call({}, "get_project")).status, 404);
project.estimate_id = "estimate";
for (const status of ["sent", "approved", "archived", "cancelled", "unexpected"]) {
  estimate.status = status;
  assert.equal((await (await call({}, "get_project")).json()).can_edit_service, false);
  assert.equal((await call({})).status, 409);
}
estimate.status = "draft";
estimate.work_order_id = "work";
assert.equal((await call({})).status, 409);
delete estimate.work_order_id;
estimate.line_items[0].price_acceptance_pending = { key: "pending" };
assert.equal((await call({})).status, 409);
delete estimate.line_items[0].price_acceptance_pending;
assert.equal((await call({ expected_estimate_updated_date: "stale" })).status, 409);
assert.equal((await call({ expected_project_updated_date: "" })).status, 400);
assert.equal((await call({ service_section: { enabled: true, taxable: false, mode: "flat", rate: 75, total: 500 } })).status, 400);
assert.deepEqual(writes, []);

const saved = await call({ fee_sections: [], actual_fees_total: 0, invoiced_invoice_id: "different" });
assert.deepEqual(await saved.json(), { success: true, total_cost: 75 });
assert.deepEqual(writes[0], {
  query: { id: "project", estimate_id: "estimate", updated_date: "p1" },
  patch: { $set: { service_section: { enabled: true, taxable: false, mode: "per_office", rate: 75, quantity: 1, total: 75 }, total_cost: 75 } },
});
casCount = 0;
assert.equal((await call({})).status, 409);
casCount = 1;
project.service_section = { enabled: true, mode: "per_office", rate: 75, taxable: false };
const building = { locality_id: "city", locality_office_id: "building", actual_amount: 300, invoiced_invoice_id: "fake" };
const saveOffices = (offices, extra) => call({ offices, ...extra }, "save_offices");
const priorWrites = writes.length;
assert.equal((await saveOffices([building, building])).status, 400);
assert.equal((await saveOffices([{ ...building, locality_office_id: "not-in-catalog" }])).status, 400);
assert.equal((await saveOffices([building], { expected_project_updated_date: "stale" })).status, 409);
assert.equal(writes.length, priorWrites);
assert.equal((await saveOffices([building])).status, 200);
const patch = writes.at(-1).patch.$set;
assert.equal(patch.total_cost, 150);
assert.deepEqual(patch.fee_sections[0], fees[0], "recorded section stays even if omitted");
assert.deepEqual(patch.fee_sections[1], {
  id: patch.fee_sections[1].id, locality_id: "city", locality_name: "City",
  locality_office_id: "building", office_name: "Building", office_type: "Building", status: "placeholder",
});
assert.ok(patch.fee_sections[1].id);
project.fee_sections = patch.fee_sections;
assert.equal((await saveOffices([building])).status, 200);
assert.equal(writes.at(-1).patch.$set.fee_sections[1].id, patch.fee_sections[1].id);
assert.equal((await saveOffices([])).status, 200);
assert.deepEqual(writes.at(-1).patch.$set.fee_sections, fees);
const pending = {
  key: "operation", kind: "builder_blank_product_insert", estimate_id: estimate.id, estimate_line_id: "new-line",
  module_key: "permitting", source_entity: "PermitFeeProject", is_custom: false, product_name: "Permits & Fees",
  source_project_id: "",
};
const line = { line_id: "new-line", module_key: "permitting", project_id: "", owned: true, price_acceptance_pending: pending };
const provision = (extra) => call({ line_id: "new-line", ...extra }, "provision_project");
assert.equal((await provision()).status, 409, "no creation without a matching pending line");
estimate.line_items.push(line);
assert.equal((await provision({ expected_estimate_updated_date: "stale" })).status, 409);
estimate.status = "sent";
assert.equal((await provision()).status, 409);
estimate.status = "draft";
pending.estimate_id = "other";
assert.equal((await provision()).status, 409);
assert.equal(provisioned.length, 0);
pending.estimate_id = estimate.id;
estimate.site_address = "Estimate address";
loseCreateReceipt = true;
const response = await provision({ site_address: "Ignored", fee_sections: fees });
assert.equal(response.status, 200, "a lost receipt recovers via the deterministic key");
const { project: created } = await response.json();
assert.deepEqual(created.fee_sections, []);
assert.equal(created.total_cost, 0);
assert.equal(created.site_address, "Estimate address");
assert.equal(created.estimate_id, estimate.id);
assert.equal((await provision()).status, 200);
assert.equal(provisioned.length, 1);
line.project_id = pending.source_project_id = "wrong-anchor";
assert.equal((await provision()).status, 409);
line.project_id = pending.source_project_id = created.id;
assert.equal((await provision()).status, 200);
provisioned.push({ ...created, id: "ambiguous" });
assert.equal((await provision()).status, 409);
line.project_id = pending.source_project_id = "";
pending.key = "copy-operation";
estimate.line_items[0].line_id = "source-line";
project.fee_sections = fees;
pending.permit_copy_source = { estimate_id: estimate.id, line_id: "source-line", project_id: "wrong-project" };
assert.equal((await provision()).status, 409);
assert.equal(provisioned.length, 2);
pending.permit_copy_source.project_id = project.id;
const copied = await provision();
assert.equal(copied.status, 200);
const { project: cleanCopy } = await copied.json();
assert.equal(cleanCopy.fee_sections[0].status, "placeholder");
assert.equal(cleanCopy.fee_sections[0].actual_amount, undefined);
assert.equal(cleanCopy.fee_sections[0].invoiced_invoice_id, undefined);
assert.equal(cleanCopy.total_cost, 75);
assert.equal((await provision()).status, 200);
assert.equal(provisioned.length, 3);
const sourceLine = estimate.line_items[0];
sourceLine.owned = true;
const checkRemoval = (extra) => call({ line_id: sourceLine.line_id, ...extra }, "check_removal");
assert.equal((await checkRemoval()).status, 409, "history blocks removal");
project.fee_sections = [{ status: "placeholder" }];
permitLinks = [{ id: "permit-line" }];
assert.equal((await checkRemoval()).status, 409, "reverse permit link blocks removal");
permitLinks = [];
assert.equal((await checkRemoval({ expected_project_updated_date: "stale" })).status, 409);
sourceLine.price_acceptance_pending = {
  kind: "builder_product_remove", key: "remove-key", estimate_id: estimate.id,
  estimate_line_id: sourceLine.line_id, project_id: project.id,
};
assert.equal((await checkRemoval()).status, 409);
assert.deepEqual(await (await checkRemoval({ removal_key: "remove-key" })).json(), { success: true, project_updated_date: "p1" });
estimate.status = "approved";
assert.equal((await checkRemoval({ removal_key: "remove-key" })).status, 409);
const accept = (extra) => call(extra, "accept_price");
assert.equal((await accept()).status, 409, "protected estimates cannot accept pricing");
estimate.status = "draft";
assert.equal((await accept()).status, 409, "pending work blocks acceptance");
delete sourceLine.price_acceptance_pending;
estimate.line_items.pop();
project.fee_sections = [...fees, { status: "placeholder", locality_id: "city", locality_office_id: "building" }];
project.service_section = { enabled: true, mode: "flat", rate: 75, taxable: false };
estimate.quote_total = 100;
assert.equal((await (await call({}, "get_project")).json()).price_needs_acceptance, true);
assert.equal((await accept({ expected_project_updated_date: "stale" })).status, 409);
assert.equal(estimateWrites.length, 0);
estimateCasCount = 0;
assert.equal((await accept()).status, 409);
assert.equal(estimate.line_items[0].customer_price_snapshot, undefined);
estimateCasCount = 1;
assert.equal((await accept({ total_cost: 5000 })).status, 200);
assert.deepEqual(estimateWrites.at(-1).query, { id: estimate.id, updated_date: "e1" });
assert.equal(estimate.line_items[0].customer_price_snapshot, 75);
assert.equal(estimate.line_items[0].permit_service_taxable_snapshot, false);
assert.deepEqual(estimate.line_items[0].permit_actuals_snapshot, { placeholderCount: 1, actualTotal: 500, uninvoicedTotal: 0 });
assert.equal(estimate.quote_total, 100);
assert.equal(estimate.pricing_stale, true);
assert.equal((await (await call({}, "get_project")).json()).price_needs_acceptance, false);
assert.equal((await accept()).status, 200);
assert.equal(estimateWrites.length, 2, "unchanged retry does not write again");

// Exercise the real handler and quote calculator against the same saved draft.
const { outputFiles: [{ text: pricingBundle }] } = buildSync({
  entryPoints: ["src/components/estimator/aioPricing.js"], bundle: true, write: false, format: "esm",
});
const { computePricing } = await import(`data:text/javascript;base64,${Buffer.from(pricingBundle).toString("base64")}`);
persistProjectChanges = true;
const version = () => ({ expected_project_updated_date: project.updated_date, expected_estimate_updated_date: estimate.updated_date });
assert.equal((await call({
  ...version(), offices: [{ locality_id: "city", locality_office_id: "building" }],
}, "save_offices")).status, 200);
assert.equal((await call({
  ...version(), service_section: { enabled: true, mode: "per_office", rate: 40, taxable: false },
})).status, 200);
assert.equal(computePricing(estimate).quoteTotal, 75, "saving setup alone does not change the accepted price");
assert.equal((await accept(version())).status, 200);
const calculated = computePricing({ ...estimate, permit_fee: 20, tax_percent: 10, deposit_percent: 25 });
assert.equal(calculated.quoteTotal, 102, "quote contains two office service charges plus the taxed legacy fee");
assert.equal(calculated.deposit, 25.5);
assert.equal(calculated.permitFees.actualTotal, 500);
assert.equal(calculated.permitFees.placeholderCount, 1);
for (const status of ["sent", "approved"]) {
  estimate.status = status;
  const frozen = structuredClone(estimate);
  assert.equal((await accept(version())).status, 409);
  assert.equal((await call(version())).status, 409);
  assert.deepEqual(estimate, frozen);
}

const handoff = () => call({ work_order_id: "job" }, "link_work_order");
workOrder = { id: "job", title: "Synthetic job", estimate_id: "other-estimate" };
assert.equal((await handoff()).status, 409, "the estimate must link to the Work Order");
estimate.work_order_id = "job";
assert.equal((await handoff()).status, 409, "the Work Order must link back to the estimate");
workOrder.estimate_ids = [estimate.id];
project.fee_sections = [
  { id: "planning", status: "placeholder", locality_id: "city", locality_office_id: "planning" },
  { id: "building", status: "placeholder", locality_id: "city", locality_office_id: "building" },
  { id: "removed", status: "removed", locality_id: "city", locality_office_id: "sign" },
];
estimate.tax_percent = 10;
const approved = structuredClone(estimate);
delete estimate.work_order_id;
workOrder = null;
let jobCreates = 0;
let conversionRevisions = 0;
globalThis.__permitConversionFixture = {
  createJob: async ({ data }) => {
    jobCreates++;
    workOrder = { ...structuredClone(data), id: "job" };
    return workOrder;
  },
  saveEstimate: async ({ estimateId, guardFields, nextFields }) => {
    assert.equal(estimateId, estimate.id);
    assert.equal(guardFields.updated_date, estimate.updated_date);
    Object.assign(estimate, structuredClone(nextFields), { updated_date: "e-converted" });
    return structuredClone(estimate);
  },
  recordRevision: async ({ workOrderId }) => {
    assert.equal(workOrderId, estimate.work_order_id);
    conversionRevisions++;
  },
  invoke: async (name, payload) => {
    assert.equal(name, "permitFeeAction");
    const response = await handler(new Request("https://example.test", {
      method: "POST", body: JSON.stringify(payload),
    }));
    return { data: await response.json() };
  },
};
const conversionStubs = {
  "@/api/base44Client": "export const base44 = { functions: { invoke: globalThis.__permitConversionFixture.invoke } };",
  "@/components/staff/staffEntities": "export const staffEntities = {};",
  "./estimateRevisionService": "export const ensureEstimateLifecycleRevision = globalThis.__permitConversionFixture.recordRevision;",
  "./estimateMutationGuard": "export const getPendingEstimatePriceAcceptance = () => null;",
  "./loadAllEntityRows": "export const loadAllEntityRows = async () => [];",
  "./customerSync": "export const convergeCreatedEstimateWorkOrder = null, loadAllCustomers = null, resolveCustomerForEstimate = null, replaceSystemWorkOrderFieldsIfUnchanged = null;",
  "./workOrderSyncPersistence": "export const createEstimateLinkedWorkOrderWithRecovery = globalThis.__permitConversionFixture.createJob, expectedWorkOrderFields = null;",
  "./estimatePersistence": "export const replaceEstimateFieldsIfUnchanged = globalThis.__permitConversionFixture.saveEstimate, expectedEstimateFields = () => ({});",
  "@/components/workflow/NotificationService": "export const NotificationTriggers = {};",
  "../workflow/workOrderPersistence": "export const mutateWorkOrderArrayField = null;",
  "@/components/workflow/workOrderPersistence": "export const replaceWorkOrderFieldsIfUnchanged = null;",
};
const { outputFiles: [{ text: conversionBundle }] } = await build({
  entryPoints: ["src/components/estimator/estimateConversionService.js"], bundle: true, write: false, format: "esm",
  plugins: [{
    name: "permit-conversion-fixture",
    setup(build) {
      build.onResolve({ filter: /.*/ }, ({ path }) => {
        if (Object.hasOwn(conversionStubs, path)) return { path, namespace: "fixture" };
        if (path.startsWith("@/")) return build.resolve(resolve("src", path.slice(2)), { kind: "import-statement" });
      });
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: conversionStubs[path] }));
    },
  }],
});
const { commitEstimateConversion, linkConvertedPermitProjects } = await import(`data:text/javascript;base64,${Buffer.from(conversionBundle).toString("base64")}`);
losePermitReceipt = true;
loseStampCas = true;
const converted = await commitEstimateConversion({
  estimate: structuredClone(estimate), sessionToken: "staff", entities: { Estimate: {}, WorkOrder: {} },
});
assert.equal(converted.workOrder.id, "job");
assert.equal(estimate.work_order_id, "job");
assert.match(converted.permitHandoffWarning, /Work Order linked, but permit setup is incomplete/);
assert.equal(permitCreates, 2);
assert.equal(project.work_order_id, "job", "the claim survives even when the final stamp fails");
assert.equal(project.fee_sections[0].permit_line_item_id, undefined, "sections stay unstamped until the final CAS");
const convertedEstimate = structuredClone(estimate);
loseStampCas = false;
await linkConvertedPermitProjects({ estimate: convertedEstimate, sessionToken: "staff" });
assert.equal(jobCreates, 1, "retry never recreates the Work Order");
assert.equal(conversionRevisions, 1, "retry never creates a conversion revision");
assert.equal(project.work_order_id, "job");
assert.equal(project.fee_sections[0].permit_line_item_id, permitLinks[0].id);
assert.equal(project.fee_sections[2].permit_line_item_id, undefined);
assert.ok(permitLinks.every((row) => row.jurisdiction_fee_amount === undefined && row.estimate_id === estimate.id));
assert.equal((await handoff()).status, 200);
assert.equal(permitCreates, 2);

// Feed the actual conversion rows into invoicing and then the portal projection.
const invoiceRows = [];
const invoiceEntity = {
  filter: async (query) => invoiceRows.filter((row) => Object.entries(query).every(([key, value]) => row[key] === value)),
  get: async (id) => invoiceRows.find((row) => row.id === id),
  create: async (payload) => {
    const row = { ...structuredClone(payload), id: `invoice-${invoiceRows.length + 1}` };
    invoiceRows.push(row);
    return row;
  },
};
const { createFoundationRecordWithRecovery } = await import("../base44/shared/opportunityFoundationPersistence.mjs");
const invoiceHelpers = Object.fromEntries(await Promise.all(["csvSafe.mjs", "privateFields.ts", "recordCreator.ts"].map(async (file) => [file, await import(`../base44/shared/${file}`)])));
let invoiceHandler;
const invoiceSource = readFileSync("base44/functions/invoicingAction/entry.ts", "utf8");
runInNewContext(transformSync(invoiceSource, { loader: "ts", format: "cjs" }).code, {
  Deno: { serve: (fn) => { invoiceHandler = fn; } }, Response, console, setTimeout,
  require: (name) => {
    if (name.startsWith("npm:")) return { createClientFromRequest: () => ({ asServiceRole: { entities: {
      Invoice: invoiceEntity,
      AllInOneEstimate: { get: async (id) => id === estimate.id ? structuredClone(estimate) : null },
      PermitFeeProject: { get: async (id) => id === project.id ? structuredClone(project) : null },
      PermitLineItem: { get: async (id) => structuredClone(permitLinks.find((row) => row.id === id)) },
    } } }) };
    if (name.endsWith("entityRateLimitRetry.ts")) return { withEntityRateLimitRetry: (client) => client };
    if (name.endsWith("signShopSession.ts")) return { authenticateSignShopSession: async () => ({ email: "staff@example.test" }) };
    if (name.endsWith("docNumberAllocation.ts")) return { allocateDocNumber: async () => `INV-${invoiceRows.length + 1}` };
    if (name.endsWith("opportunityFoundationPersistence.mjs")) return { createFoundationRecordWithRecovery };
    if (name.endsWith("pagedEntityRows.ts")) return { loadAllEntityRows: ({ entity, query }) => entity.filter(query) };
    if (/\/(creditMemoModel|contactRolesModel|templateRender)\.ts$/.test(name)) return {};
    if (invoiceHelpers[name.split("/").pop()]) return invoiceHelpers[name.split("/").pop()];
    throw new Error(`Unexpected import: ${name}`);
  },
});
const bill = (patch) => invoiceHandler(new Request("https://example.test", {
  method: "POST",
  body: JSON.stringify({ action: "create_from_estimate", session_token: "staff", estimate_id: estimate.id, ...patch }),
}));
const fixtureFee = permitLinks[0];
Object.assign(fixtureFee, { jurisdiction_fee_amount: 57.25, jurisdiction_fee_status: "due" });
const actual = await (await call({}, "get_project")).json();
assert.deepEqual(actual.actuals.find((fee) => fee.section_id === "planning"),
  { section_id: "planning", status: "amount_entered", amount: 57.25 });
const deposit = { billing_mode: "deposit", deposit_amount: 25, creation_request_key: "permit-chain-deposit" };
const depositResponse = await bill(deposit);
const depositData = await depositResponse.json();
assert.equal(depositResponse.status, 200, JSON.stringify(depositData));
const invoice = depositData.invoice;
assert.equal(invoice.quote_billed_amount, 25);
assert.equal(invoice.tax_amount, 5.73);
assert.equal(invoice.total, 87.98);
assert.deepEqual(invoice.line_items[1].permit_fee_breakdown, [{ section_id: "planning", amount: 57.25 }]);
const replay = await (await bill(deposit)).json();
assert.equal(replay.replayed, true);
assert.equal(replay.invoice.id, invoice.id);
assert.equal((await bill({ billing_mode: "permit_fees" })).status, 409);
assert.equal(invoiceRows.length, 1);
const portalSource = readFileSync("base44/functions/customerPortalAction/entry.ts", "utf8").split("\r\n").join("\n");
const portalStart = portalSource.indexOf("function invoicePortalView(");
assert.ok(portalStart >= 0);
const portalEnd = portalSource.indexOf("\n}\n", portalStart);
assert.ok(portalEnd > portalStart);
const viewInvoice = runInNewContext(
  transformSync(portalSource.slice(portalStart, portalEnd + 3), { loader: "ts" }).code + "\ninvoicePortalView;",
  { clean: (value) => String(value ?? "").trim(), num: (value) => Number(value) || 0 },
);
// Persisted platform rows may omit the redundant nested line_total — the
// portal must derive the customer-visible amount from quantity × unit price.
for (const item of invoice.line_items) delete item.line_total;
const portal = viewInvoice(invoice);
assert.equal(portal.line_items[0].permit_fee, false);
assert.equal(portal.line_items[1].permit_fee, true);
assert.equal(portal.line_items[1].amount, 57.25);
assert.equal(portal.tax, 5.73);
assert.equal(portal.total, 87.98);
assert.deepEqual(estimate, convertedEstimate, "actual fee, billing and portal projection leave the approved estimate unchanged");
delete fixtureFee.jurisdiction_fee_amount;
delete fixtureFee.jurisdiction_fee_status;
console.log("PASS synthetic handoff to estimator actuals, taxed deposit, replay and portal projection");

// Concurrent first handoff: both callers pass validation before either
// claims; the CAS claim admits exactly one writer.
for (const key of Object.keys(project)) delete project[key];
Object.assign(project, {
  id: "project", estimate_id: estimate.id, updated_date: "pc1",
  fee_sections: [
    { id: "planning", status: "placeholder", locality_id: "city", locality_office_id: "planning" },
    { id: "building", status: "placeholder", locality_id: "city", locality_office_id: "building" },
  ],
});
permitLinks = [];
permitCreates = 0;
losePermitReceipt = false;
const outcomes = await Promise.all([handoff(), handoff()]);
assert.deepEqual(outcomes.map((response) => response.status).sort(), [200, 409], "exactly one concurrent first handoff wins the claim");
assert.equal(permitCreates, 2, "the racing loser creates no duplicate rows");
assert.equal(new Set(permitLinks.map((row) => row.permit_fee_section_id)).size, 2);
assert.equal((await handoff()).status, 200, "the loser recovers on retry without duplicating rows");
assert.equal(permitCreates, 2);

// Two retries after the Work Order has already been claimed still get
// only one creator per section, even if a loser sees no receipt yet.
project.fee_sections = [{ id: "planning", status: "placeholder", locality_id: "city", locality_office_id: "planning" }];
permitLinks = [];
permitCreates = 0;
const retryOutcomes = await Promise.all([handoff(), handoff()]);
assert.ok(retryOutcomes.some((response) => response.status === 200));
assert.equal(permitCreates, 1);
assert.equal((await handoff()).status, 200);
assert.equal(permitCreates, 1);

// An ambiguous create with no correlated row must not be reissued.
project.fee_sections = [{ id: "planning", status: "placeholder", locality_id: "city", locality_office_id: "planning" }];
permitLinks = [];
failPermitBeforeWrite = true;
assert.equal((await handoff()).status, 409);
assert.equal(project.fee_sections[0].permit_line_create_claimed, true);
failPermitBeforeWrite = false;
const ambiguousRetry = await handoff();
assert.equal(ambiguousRetry.status, 409);
assert.match((await ambiguousRetry.json()).error, /needs reconciliation/);
assert.equal(failedPermitAttempts, 1);
assert.equal(permitLinks.length, 0);
assert.equal(permitCreates, 1);

// A row that becomes visible later can still be linked without creating again.
permitLinks.push({
  id: "recovered", work_order_id: "job", estimate_id: estimate.id,
  permit_fee_project_id: project.id, permit_fee_section_id: "planning",
});
assert.equal((await handoff()).status, 200);
assert.equal(project.fee_sections[0].permit_line_item_id, "recovered");
assert.equal(permitCreates, 1);

// Read actuals without changing the quote, fee snapshot or Work Order.
const feeRead = async () => {
  const response = await call({}, "get_project");
  assert.equal(response.status, 200);
  return response.json();
};
const beforeReads = writes.length;
assert.deepEqual((await feeRead()).actuals, [{ section_id: "planning", status: "placeholder" }]);
const row = permitLinks[0];
row.jurisdiction_fee_amount = 57.25;
row.jurisdiction_fee_status = "paid";
const recorded = await feeRead();
assert.deepEqual(recorded.actuals, [{ section_id: "planning", status: "paid", amount: 57.25 }]);
assert.equal(recorded.project.fee_sections[0].status, "placeholder");
assert.equal(recorded.price_needs_acceptance, false);
row.jurisdiction_fee_status = "waived";
assert.deepEqual((await feeRead()).actuals, [{ section_id: "planning", status: "waived" }]);
row.jurisdiction_fee_status = "due";
row.jurisdiction_fee_amount = 0;
assert.deepEqual((await feeRead()).actuals, [{ section_id: "planning", status: "amount_entered", amount: 0 }]);
row.permit_fee_section_id = "unrelated";
assert.deepEqual((await feeRead()).actuals, [{ section_id: "planning", status: "unavailable" }]);
row.permit_fee_section_id = "planning";
const unmapped = { id: "unmapped", work_order_id: "job", row_name: "Fire review", jurisdiction_fee_amount: 25 };
permitLinks.push(unmapped, { ...unmapped, id: "other", estimate_id: "other-estimate" });
assert.deepEqual((await feeRead()).reconciliation, {
  unmapped: [{ id: "unmapped", name: "Fire review", amount: 25, can_attach: false }], incomplete: false,
});
workOrder.estimate_ids = [estimate.id, "other-estimate"];
assert.deepEqual((await feeRead()).reconciliation.unmapped, []);
unmapped.estimate_id = estimate.id;
assert.equal((await feeRead()).reconciliation.unmapped[0].id, "unmapped");
delete workOrder.estimate_ids;
permitLinks.splice(-2);
assert.equal(writes.length, beforeReads);

// Explicit attachment preserves the fee and recovers a partial link.
const attach = () => call({ permit_line_item_id: "unmapped" }, "attach_work_order_fee");
permitLinks.push(unmapped);
assert.equal((await attach()).status, 409, "missing office is not guessed");
Object.assign(unmapped, { locality_id: "city", locality_office_id: "fire", updated_date: "row-1" });
assert.equal((await feeRead()).reconciliation.unmapped[0].can_attach, true);
loseStampCas = true;
assert.equal((await attach()).status, 409);
assert.equal(unmapped.permit_fee_section_id, "work-order-fee:unmapped");
assert.equal((await feeRead()).reconciliation.unmapped[0].can_attach, true);
loseStampCas = false;
assert.equal((await attach()).status, 200);
assert.equal((await attach()).status, 200);
assert.deepEqual((await feeRead()).actuals.find((item) => item.section_id === "work-order-fee:unmapped"),
  { section_id: "work-order-fee:unmapped", status: "amount_entered", amount: 25 });
assert.equal(project.fee_sections.filter((section) => section.permit_line_item_id === "unmapped").length, 1);
assert.equal(project.fee_sections.at(-1).actual_amount, undefined);
assert.equal(permitCreates, 1);

permitLinks.push({ ...permitLinks[0], id: "duplicate" });
assert.equal((await handoff()).status, 409, "an ambiguous link is never selected");
assert.deepEqual(estimate, convertedEstimate, "handoff leaves the converted estimate untouched");
assert.equal(estimate.quote_total, approved.quote_total);
console.log("PASS permit-fee-action: authorization, linked records, office preservation, CAS and project provisioning");