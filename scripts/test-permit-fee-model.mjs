import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { hasPermitFeeQuoteNotice, PERMIT_FEE_QUOTE_NOTICE, pricePermitFeeProject, summarizePermitFees } from "../base44/shared/permitFeeModel.mjs";
import { permitLineNeedsBoardAttention } from "../src/components/permitting/permitQueue.js";

assert.equal(permitLineNeedsBoardAttention({
  estimate_id: "est", permit_fee_project_id: "project", permit_fee_section_id: "section", status: "active",
}), true, "an estimator-linked active line must stay visible even when the WO is already in production");
assert.equal(permitLineNeedsBoardAttention({ status: "active" }), false, "legacy unrouted lines keep the existing board filter");
assert.equal(permitLineNeedsBoardAttention({
  estimate_id: "est", permit_fee_project_id: "project", permit_fee_section_id: "section",
  status: "completed", permit_received_date: "2026-01-01", jurisdiction_fee_status: "paid",
}), false, "fully closed estimator-linked lines do not reopen the board group");

const sections = [
  { locality_id: "a", locality_office_id: "planning", status: "placeholder", actual_amount: 5000 },
  { locality_id: "a", locality_office_id: "planning", status: "amount_entered", actual_amount: 100.10 },
  { locality_id: "b", locality_office_id: "planning", status: "paid", actual_amount: 50.25, invoiced_invoice_id: "invoice", invoiced_amount: 45.25 },
  { locality_id: "b", locality_office_id: "building", status: "waived", actual_amount: 0 },
  { locality_id: "b", locality_office_id: "sign", status: "removed", actual_amount: 250 },
];
const service = { enabled: true, mode: "per_office", rate: 12.01, taxable: true, quantity: 200, total: 3000 };
const before = pricePermitFeeProject({ fee_sections: sections, service_section: service });
assert.deepEqual(before, {
  serviceQuantity: 3,
  quoteCost: 36.03,
  serviceTaxable: true,
  permitFees: { placeholderCount: 1, actualTotal: 150.35, uninvoicedTotal: 105.10 },
});
const afterFeeChange = pricePermitFeeProject({
  fee_sections: sections.map((section) => ({ ...section, actual_amount: 9999 })),
  service_section: service,
});
assert.equal(afterFeeChange.quoteCost, before.quoteCost, "actuals never affect quoted cost");
assert.equal(pricePermitFeeProject({ fee_sections: sections, service_section: { ...service, mode: "flat" } }).quoteCost, 12.01);
assert.equal(pricePermitFeeProject({ fee_sections: sections, service_section: { ...service, enabled: false } }).quoteCost, 0);

assert.deepEqual(summarizePermitFees([
  { status: "paid", actual_amount: 10, invoiced_invoice_id: "invoice", invoiced_amount: 10 },
  { status: "waived", actual_amount: 0, invoiced_invoice_id: "invoice", invoiced_amount: 25 },
  { status: "amount_entered", actual_amount: 99, invoiced_invoice_id: "incomplete" },
  { status: "paid", actual_amount: "100" },
]), { placeholderCount: 0, actualTotal: 109, uninvoicedTotal: -25 });

const { text } = buildSync({
  stdin: {
    contents: `
      export { sourceProjectEconomics } from "./src/components/estimator/customerPricing.js";
      export { computePricing } from "./src/components/estimator/aioPricing.js";
      export { buildStandaloneQuoteHtml } from "./src/components/estimator/exportEstimates.js";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "esm",
  alias: { "@/components/shared/exportCsv": "./src/components/shared/exportCsv.js" },
}).outputFiles[0];
const { sourceProjectEconomics, computePricing, buildStandaloneQuoteHtml } = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
const project = {
  fee_sections: [{ status: "paid", actual_amount: 500 }],
  actual_fees_total: 500,
  total_cost: 580,
  customer_pricing: { applied: true, total: 999 },
  service_section: { enabled: true, mode: "flat", rate: 80 },
};
const price = sourceProjectEconomics("permitting", project, 580);
assert.deepEqual(price, { internalCost: 80, customerPrice: 80 });
const quote = computePricing({
  line_items: [{ module_key: "permitting", total_snapshot: price.internalCost, customer_price_snapshot: price.customerPrice }],
  permit_fee: 20,
  deposit_percent: 25,
});
assert.equal(quote.quoteTotal, 100, "quote includes CCS service and the existing legacy fee, not actuals");
assert.equal(quote.deposit, 25, "deposit excludes jurisdiction actuals");
assert.equal(sourceProjectEconomics("permitting", { ...project, service_section: { enabled: false } }, 580).customerPrice, 0);

const permit = {
  module_key: "permitting", customer_price_snapshot: 80, adjustment_percent: 25,
  permit_service_taxable_snapshot: false,
  permit_actuals_snapshot: { placeholderCount: 2, actualTotal: 500.01, uninvoicedTotal: -10.01 },
};
const estimate = {
  line_items: [permit, { module_key: "vinyl", customer_price_snapshot: 100, permit_service_taxable_snapshot: false }],
  discount_percent: 20, contingency_percent: 25, permit_fee: 20, tax_percent: 10, deposit_percent: 25,
};
const mixed = computePricing(estimate);
assert.equal(mixed.tax, 12, "only the ordinary line and legacy fee are taxed");
assert.equal(mixed.quoteTotal, 232, "nontaxable service still contributes to the quote");
assert.equal(mixed.deposit, 58);
assert.deepEqual(mixed.permitFees, permit.permit_actuals_snapshot);
assert.equal(computePricing({ ...estimate, line_items: [{ ...permit, permit_actuals_snapshot: null }, estimate.line_items[1]] }).quoteTotal, mixed.quoteTotal);
for (const taxable of [undefined, true]) {
  assert.equal(computePricing({ ...estimate, line_items: [{ ...permit, permit_service_taxable_snapshot: taxable }, estimate.line_items[1]] }).tax, 22);
}

const linked = { module_key: "permitting", project_id: "permit-project", include_in_customer: false };
const legacy = { permit_fee: 20, line_items: [{ module_key: "permit_fee", project_id: "legacy" }, { module_key: "permitting" }] };
assert.equal(hasPermitFeeQuoteNotice(legacy), false);
assert.ok(!buildStandaloneQuoteHtml({ estimate: legacy }).includes(PERMIT_FEE_QUOTE_NOTICE));
const html = buildStandaloneQuoteHtml({
  estimate: { hide_section_prices: true, line_items: [linked, { ...linked, project_id: "another" }] },
  pricing: { quoteTotal: 102 },
});
assert.equal(html.split(PERMIT_FEE_QUOTE_NOTICE).length - 1, 1, "bundling never hides or duplicates the permit notice");
assert.ok(html.indexOf(PERMIT_FEE_QUOTE_NOTICE) < html.indexOf("Customer acceptance / signature"));

console.log("PASS permit-fee-model, estimator pricing handoff and quote notice");
