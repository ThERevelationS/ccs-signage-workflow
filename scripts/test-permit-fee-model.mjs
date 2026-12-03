import assert from "node:assert/strict";
import { pricePermitFeeProject, summarizePermitFees } from "../base44/shared/permitFeeModel.mjs";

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

console.log("PASS permit-fee-model");
