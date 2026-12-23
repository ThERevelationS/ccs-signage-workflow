import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

const pagingModule = { exports: {} };
runInNewContext(transformSync(readFileSync("base44/shared/pagedEntityRows.ts", "utf8"), {
  loader: "ts", format: "cjs",
}).code, { module: pagingModule });

const source = transformSync(readFileSync("base44/functions/invoicingAction/entry.ts", "utf8"), {
  loader: "ts", format: "cjs",
}).code;

// --- in-memory store ---------------------------------------------------------
let invoices;
let estimate;
let customer;
let project;
let permitLines;
let invoiceSeq;
let created;

const reset = () => {
  invoices = [];
  invoiceSeq = 0;
  created = [];
  estimate = {
    id: "est", work_order_id: "job", status: "approved", quote_total: 1000, tax_percent: 10,
    project_name: "Sign job", estimate_number: "EST-1", customer_id: "cust",
    client_name: "Acme", line_items: [{ module_key: "permitting", project_id: "proj" }],
  };
  customer = { id: "cust", company_name: "Acme" };
  project = {
    id: "proj", estimate_id: "est", work_order_id: "job",
    fee_sections: [
      { id: "sec-a", office_name: "Planning", locality_name: "City", permit_line_item_id: "pli-a", status: "amount_entered" },
      { id: "sec-b", office_name: "Building", locality_name: "City", permit_line_item_id: "pli-b", status: "amount_entered" },
    ],
  };
  permitLines = {
    "pli-a": { id: "pli-a", estimate_id: "est", work_order_id: "job", permit_fee_project_id: "proj", permit_fee_section_id: "sec-a", jurisdiction_fee_amount: 300, jurisdiction_fee_status: "due" },
    "pli-b": { id: "pli-b", estimate_id: "est", work_order_id: "job", permit_fee_project_id: "proj", permit_fee_section_id: "sec-b", jurisdiction_fee_amount: 150, jurisdiction_fee_status: "paid" },
  };
};
reset();

const invoiceEntity = {
  filter: async (query, _sort, limit, skip = 0) => invoices.filter((inv) =>
    Object.entries(query).every(([key, value]) => inv[key] === value)).slice(skip, limit == null ? undefined : skip + limit),
  create: async (data) => {
    const row = structuredClone(data);
    row.id = `inv-${++invoiceSeq}`;
    invoices.push(row);
    created.push(row);
    return row;
  },
};

const helpers = Object.fromEntries(await Promise.all(["csvSafe.mjs", "privateFields.ts", "recordCreator.ts"].map(async (file) => [file, await import(`../base44/shared/${file}`)])));
let handler;
runInNewContext(source, {
  Deno: { serve: (fn) => { handler = fn; } },
  Response, console, crypto,
  require: (name) => {
    if (name.startsWith("npm:")) return { createClientFromRequest: () => ({
      asServiceRole: { entities: {
        Invoice: invoiceEntity,
        Payment: { filter: async () => [] },
        Customer: { get: async () => customer },
        CustomerContact: { filter: async () => [] },
        AllInOneEstimate: { get: async () => estimate },
        WorkOrder: { get: async () => null },
        Opportunity: { get: async () => null },
        PermitFeeProject: { get: async () => project },
        PermitLineItem: { get: async (id) => permitLines[id] || null },
      } },
    }) };
    if (name.endsWith("signShopSession.ts")) return { authenticateSignShopSession: async (_, token) => token === "staff" ? { email: "staff@example.test" } : null };
    if (name.endsWith("entityRateLimitRetry.ts")) return { withEntityRateLimitRetry: (client) => client };
    if (name.endsWith("docNumberAllocation.ts")) return { allocateDocNumber: async () => `INV-${invoiceSeq + 1}` };
    if (name.endsWith("opportunityFoundationPersistence.mjs")) return {
      createFoundationRecordWithRecovery: async ({ entity, data }) => ({ record: await entity.create(data) }),
      expectedFoundationFields: () => ({}),
      replaceFoundationFieldsIfUnchanged: async () => ({}),
    };
    if (name.endsWith("pagedEntityRows.ts")) return pagingModule.exports;
    if (name.endsWith("creditMemoModel.ts")) return { creditMemoLedgerRow: () => ({}), creditBalanceCents: () => 0, creditMemoNotificationDraft: () => ({}) };
    if (name.endsWith("contactRolesModel.ts")) return { contactMailable: () => false, resolveBillingContact: () => null };
    if (name.endsWith("templateRender.ts")) return { renderTemplate: (x) => x };
    if (helpers[name.split("/").pop()]) return helpers[name.split("/").pop()];
    throw new Error(`Unexpected import: ${name}`);
  },
});

const call = (patch, action = "create_from_estimate") => handler(new Request("https://example.test", {
  method: "POST",
  body: JSON.stringify({ session_token: "staff", action, estimate_id: "est", ...patch }),
}));

// --- full mode: lump + summary permit line, taxed correctly -------------------
{
  const res = await call({ billing_mode: "full" });
  assert.equal(res.status, 200, "full create");
  const { invoice, billing, permit_fees } = await res.json();
  assert.equal(invoice.line_items.length, 2, "lump plus one summary permit line");
  const [lump, permit] = invoice.line_items;
  assert.equal(lump.unit_price, 1000);
  assert.equal(lump.taxable, false, "existing lump stays untaxed");
  assert.equal(permit.unit_price, 450);
  assert.equal(permit.taxable, true);
  assert.deepEqual(permit.permit_fee_section_ids, ["sec-a", "sec-b"]);
  assert.deepEqual(permit.permit_fee_breakdown, [{ section_id: "sec-a", amount: 300 }, { section_id: "sec-b", amount: 150 }]);
  assert.match(permit.description, /Permit fees \(actual\)/);
  assert.match(permit.description, /Planning: \$300\.00/);
  assert.equal(invoice.tax_rate, 0.1, "tax_rate is the estimate percent as a fraction");
  assert.equal(invoice.tax_amount, 45, "tax applies to permit lines only");
  assert.equal(invoice.total, 1495);
  assert.equal(invoice.quote_billed_amount, 1000);
  assert.equal(billing.remaining_after, 0);
  assert.equal(permit_fees.total, 450);

  // The quote ledger ignores the permit fees: a second full invoice is blocked
  // by the quote amount already billed, not by the 1495 total.
  assert.equal((await call({ billing_mode: "full" })).status, 409);

  // Nothing left permit-wise either.
  const res2 = await call({ billing_mode: "permit_fees" });
  assert.equal(res2.status, 409);
  assert.match((await res2.json()).error, /No uninvoiced permit fees/);
}

// A lost response must recover the saved invoice before it affects billing math.
for (const billing_mode of ["full", "permit_fees", "deposit"]) {
  reset();
  const request = { billing_mode, deposit_percent: 50, creation_request_key: "original-request" };
  const first = await (await call(request)).json();
  assert.equal(first.success, true);
  permitLines["pli-a"].jurisdiction_fee_amount = 999;
  const recovered = await (await call(request)).json();
  assert.equal(recovered.replayed, true);
  assert.deepEqual(recovered.invoice, first.invoice);
  assert.deepEqual(recovered.billing, first.billing);
  assert.deepEqual(recovered.permit_fees, first.permit_fees);
  assert.equal(created.length, 1);
  assert.equal((await call({ ...request, billing_mode: "final" })).status, 409);
  invoices[0].estimate_id = "unrelated-estimate";
  assert.equal((await call(request)).status, 409);
  invoices[0].estimate_id = "est";
  invoices[0].status = "void";
  assert.equal((await call(request)).status, 409);
  assert.equal(created.length, 1);
}

// An older non-void invoice still counts when the first page is all voids.
reset();
for (let i = 0; i < 500; i++) {
  invoices.push({ id: "void-" + i, estimate_id: "est", status: "void", total: 1000 });
}
invoices.push({ id: "older", estimate_id: "est", status: "sent", quote_billed_amount: 250 });
assert.equal((await call({ billing_mode: "full" })).status, 409);
const afterOlderInvoice = await (await call({ billing_mode: "final" })).json();
assert.equal(afterOlderInvoice.invoice.quote_billed_amount, 750);

// Legacy invoices may carry null or blank instead of an omitted amount.
for (const legacyAmount of [undefined, null, "", " "]) {
  reset();
  invoices.push({ id: "legacy", estimate_id: "est", status: "sent", total: 250, quote_billed_amount: legacyAmount });
  assert.equal((await call({ billing_mode: "full" })).status, 409);
  const response = await call({ billing_mode: "final" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.billing.previously_billed, 250);
  assert.equal(result.invoice.quote_billed_amount, 750);
}
reset();
assert.equal((await call({ billing_mode: "permit_fees" })).status, 200);
const fullAfterFees = await (await call({ billing_mode: "full" })).json();
assert.equal(fullAfterFees.invoice.quote_billed_amount, 1000);
assert.equal(fullAfterFees.billing.previously_billed, 0);
assert.equal(fullAfterFees.invoice.line_items.length, 1);

// --- deposit then final: quote ledger math ------------------------------------
{
  reset();
  const dep = await (await call({ billing_mode: "deposit", deposit_percent: 50 })).json();
  assert.equal(dep.invoice.quote_billed_amount, 500);
  assert.equal(dep.invoice.total, 500 + 450 + 45, "deposit invoice carries permit fees and their tax");
  const fin = await (await call({ billing_mode: "final" })).json();
  assert.equal(fin.invoice.line_items[0].unit_price, 500, "final bills only the quote remainder");
  assert.equal(fin.invoice.line_items.length, 1, "no permit lines left to bill");
  assert.equal(fin.invoice.total, 500);
}

// --- itemized detail -----------------------------------------------------------
{
  reset();
  const { invoice } = await (await call({ billing_mode: "full", permit_invoice_detail: "itemized" })).json();
  assert.equal(invoice.line_items.length, 3);
  assert.match(invoice.line_items[1].description, /^Permit fee \(actual\) — Planning$/);
  assert.equal(invoice.line_items[1].unit_price, 300);
  assert.equal(invoice.line_items[2].unit_price, 150);
}

// --- permit_fees mode: delta billing and credit --------------------------------
{
  reset();
  await call({ billing_mode: "full" });
  permitLines["pli-a"].jurisdiction_fee_amount = 400;
  const up = await (await call({ billing_mode: "permit_fees" })).json();
  assert.equal(up.invoice.line_items.length, 1, "only the changed section bills");
  assert.equal(up.invoice.line_items[0].unit_price, 100);
  assert.match(up.invoice.line_items[0].description, /adjustment — Planning \(actual fee \$400\.00 vs \$300\.00 already invoiced\)/);
  assert.equal(up.invoice.quote_billed_amount, 0, "permit_fees mode never touches the quote ledger");
  assert.equal(up.invoice.tax_amount, 10);
  assert.equal(up.invoice.billing_type, "permit_fees");

  // Fee reduced below what was billed: a negative credit adjustment line.
  permitLines["pli-a"].jurisdiction_fee_amount = 250;
  const down = await (await call({ billing_mode: "permit_fees" })).json();
  assert.equal(down.invoice.line_items[0].unit_price, -150, "credit adjustment for the reduction");
  assert.equal(down.invoice.line_items[0].permit_fee_breakdown[0].amount, -150);
}

// --- void release: a voided invoice's fees become billable again ---------------
{
  reset();
  const first = await (await call({ billing_mode: "full" })).json();
  assert.equal((await call({ billing_mode: "permit_fees" })).status, 409, "billed fees do not double-bill");
  invoices.find((inv) => inv.id === first.invoice.id).status = "void";
  // Voiding also releases the quote amount — but permit_fees only re-bills fees.
  const rebill = await (await call({ billing_mode: "permit_fees" })).json();
  assert.equal(rebill.invoice.line_items.length, 1);
  assert.equal(rebill.invoice.line_items[0].unit_price, 450, "void releases the full fee amounts");
}

// --- tax-exempt customer -------------------------------------------------------
{
  reset();
  customer = { id: "cust", company_name: "Acme", tax_exemption: { expires_on: "" } };
  const res = await call({ billing_mode: "full" });
  const { invoice, warnings } = await res.json();
  assert.equal(invoice.tax_rate, 0);
  assert.equal(invoice.tax_amount, 0, "exempt customer pays no tax on fees");
  assert.ok(warnings.some((w) => /tax-exempt/.test(w)), "warning explains the exemption");
  customer = { id: "cust", company_name: "Acme", tax_exemption: { expires_on: "2020-01-01" } };
  reset();
  customer.tax_exemption = { expires_on: "2020-01-01" };
  const expired = await (await call({ billing_mode: "full" })).json();
  assert.equal(expired.invoice.tax_amount, 45, "expired certificate does not exempt");
}

// --- waived fees excluded -------------------------------------------------------
{
  reset();
  permitLines["pli-b"].jurisdiction_fee_status = "waived";
  const { invoice } = await (await call({ billing_mode: "full" })).json();
  const permit = invoice.line_items[1];
  assert.equal(permit.unit_price, 300, "waived office excluded");
  assert.deepEqual(permit.permit_fee_section_ids, ["sec-a"]);
}

// --- no permitting product: behavior identical to before ------------------------
{
  reset();
  estimate.line_items = [{ module_key: "vinyl", project_id: "sign" }];
  const { invoice, permit_fees } = await (await call({ billing_mode: "full" })).json();
  assert.equal(invoice.line_items.length, 1);
  assert.equal(invoice.tax_rate, 0);
  assert.equal(invoice.total, 1000);
  assert.equal(permit_fees.line_count, 0);
}

// --- zero-fee sections and unlinked sections never bill -------------------------
{
  reset();
  permitLines["pli-a"].jurisdiction_fee_amount = 0;
  permitLines["pli-b"].jurisdiction_fee_amount = 0;
  assert.equal((await call({ billing_mode: "permit_fees" })).status, 409);
  project.fee_sections.push({ id: "sec-c", office_name: "Fire", status: "placeholder" });
  permitLines["pli-a"].jurisdiction_fee_amount = 300;
  const { invoice } = await (await call({ billing_mode: "permit_fees" })).json();
  assert.deepEqual(invoice.line_items[0].permit_fee_section_ids, ["sec-a"], "unlinked section skipped");
}

// A claimed create without a stamp is not the same as an unlinked TBD office.
reset();
project.fee_sections.push({ id: "sec-c", status: "placeholder", permit_line_create_claimed: true });
const unresolved = await call({ billing_mode: "deposit", deposit_percent: 50 });
assert.equal(unresolved.status, 409);
assert.match((await unresolved.json()).error, /creation is unresolved/);
assert.equal(created.length, 0);
project.fee_sections.at(-1).status = "removed";
assert.equal((await call({ billing_mode: "permit_fees" })).status, 200);

// Corrupt prior ledger evidence must not turn an already billed fee into a new charge.
for (const corrupt of [
  (line) => line.permit_fee_breakdown.pop(),
  (line) => line.permit_fee_breakdown.push({ ...line.permit_fee_breakdown[0] }),
  (line) => { line.permit_fee_breakdown[0].amount = null; },
  (line) => { line.permit_fee_section_ids = []; },
  (line) => { line.permit_fee_breakdown[0].amount -= 1; },
]) {
  reset();
  assert.equal((await call({ billing_mode: "deposit", deposit_percent: 50 })).status, 200);
  corrupt(invoices[0].line_items[1]);
  const blocked = await call({ billing_mode: "final" });
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /inconsistent permit fee breakdown/);
  assert.equal(created.length, 1);
}

// Platform/legacy rows can lack the redundant nested line_total. The ledger
// must derive the same customer-visible amount from quantity × unit price
// rather than misclassifying the invoice as corrupt.
reset();
assert.equal((await call({ billing_mode: "deposit", deposit_percent: 50 })).status, 200);
delete invoices[0].line_items[1].line_total;
assert.equal((await call({ billing_mode: "final" })).status, 200);

// The replay receipt uses the same fallback: a persisted row without
// line_total still reports the permit-fee amount it actually billed.
reset();
const replayRequest = { billing_mode: "permit_fees", creation_request_key: "line-total-replay" };
const original = await (await call(replayRequest)).json();
assert.equal(original.permit_fees.total, 450);
for (const line of invoices[0].line_items) delete line.line_total;
const recovered = await (await call(replayRequest)).json();
assert.equal(recovered.replayed, true);
assert.equal(recovered.invoice.id, original.invoice.id);
assert.equal(recovered.permit_fees.total, 450);

for (const field of ["estimate_id", "work_order_id", "permit_fee_project_id", "permit_fee_section_id"]) {
  reset();
  permitLines["pli-a"][field] = "unrelated";
  const rejected = await call({ billing_mode: "full" });
  assert.equal(rejected.status, 409);
  assert.match((await rejected.json()).error, /linked permit line could not be verified/);
  assert.equal(created.length, 0);
}
reset();
project.fee_sections.push({ ...project.fee_sections[0] });
assert.equal((await call({ billing_mode: "full" })).status, 409);
assert.equal(created.length, 0);
reset();
delete permitLines["pli-a"].jurisdiction_fee_amount;
const first = await call({ billing_mode: "permit_fees" });
assert.equal(first.status, 200);
assert.deepEqual((await first.json()).invoice.line_items[0].permit_fee_section_ids, ["sec-b"]);
delete permitLines["pli-b"].jurisdiction_fee_amount;
const unknown = await call({ billing_mode: "permit_fees" });
assert.equal(unknown.status, 409);
assert.match((await unknown.json()).error, /permit fee amount could not be verified/);
assert.equal(created.length, 1);
permitLines["pli-b"].jurisdiction_fee_amount = 0;
const credit = await call({ billing_mode: "permit_fees" });
assert.equal(credit.status, 200);
assert.equal((await credit.json()).invoice.line_items[0].unit_price, -150);

console.log("PASS permit-fee-invoicing: summary/itemized, permit_fees mode, deltas, credits, void release, exemption");