// X3-07 synthetic test: attention-feed permit_fees_uninvoiced section math.
// Exercises the shared ledger helpers exactly as the feed builder composes
// them — no server, no business records.
import { strict as assert } from "node:assert";
import { billedBySectionFromInvoices, uninvoicedPermitFeeRows } from "../base44/shared/permitFeeModel.mjs";

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log(`  ok - ${name}`); }

// Fixture: two jobs' worth of lines + invoices.
const lines = [
  // never billed -> fully uninvoiced
  { id: "l1", row_name: "Building", locality_name: "Dayton", work_order_id: "wo1", work_order_title: "WO-1", jurisdiction_fee_amount: 150, permit_fee_section_id: "s1", jurisdiction_fee_status: "due" },
  // partially billed -> remainder uninvoiced
  { id: "l2", row_name: "Electric", locality_name: "Kettering", work_order_id: "wo1", work_order_title: "WO-1", jurisdiction_fee_amount: 200, permit_fee_section_id: "s2", jurisdiction_fee_status: "paid" },
  // fully billed -> absent
  { id: "l3", row_name: "Zoning", locality_name: "Dayton", work_order_id: "wo2", work_order_title: "WO-2", jurisdiction_fee_amount: 75, permit_fee_section_id: "s3", jurisdiction_fee_status: "paid" },
  // fee reduced after billing -> credit owed (negative)
  { id: "l4", row_name: "Sign", locality_name: "Beavercreek", work_order_id: "wo2", work_order_title: "WO-2", jurisdiction_fee_amount: 40, permit_fee_section_id: "s4", jurisdiction_fee_status: "due" },
  // waived -> excluded even with amount recorded
  { id: "l5", row_name: "Temp", locality_name: "Dayton", work_order_id: "wo2", jurisdiction_fee_amount: 10, permit_fee_section_id: "s5", jurisdiction_fee_status: "waived" },
  // TBD (no amount) -> excluded
  { id: "l6", row_name: "Fire", locality_name: "Dayton", work_order_id: "wo1", permit_fee_section_id: "s6", jurisdiction_fee_status: "due" },
];
const invoices = [
  { id: "i1", status: "sent", line_items: [
    { permit_fee_breakdown: [{ section_id: "s2", amount: 50 }, { section_id: "s3", amount: 75 }, { section_id: "s4", amount: 60 }] },
  ] },
  // voided invoice releases its fees — must NOT count toward billed
  { id: "i2", status: "void", line_items: [
    { permit_fee_breakdown: [{ section_id: "s1", amount: 150 }, { section_id: "s2", amount: 999 }] },
  ] },
];

const billed = billedBySectionFromInvoices(invoices);
const rows = uninvoicedPermitFeeRows(lines, billed);

check("voided invoice contributes nothing", () => {
  assert.equal(billed.get("s1") ?? 0, 0);
  assert.equal(billed.get("s2"), 5000); // $50 in cents
});

check("row count excludes fully-billed, waived, and TBD lines", () => {
  assert.deepEqual(rows.map((r) => r.line.id).sort(), ["l1", "l2", "l4"]);
});

check("unbilled line reports full fee", () => {
  const r = rows.find((x) => x.line.id === "l1");
  assert.equal(r.uninvoiced, 150);
  assert.equal(r.billed, 0);
});

check("partially billed line reports remainder", () => {
  const r = rows.find((x) => x.line.id === "l2");
  assert.equal(r.uninvoiced, 150);
  assert.equal(r.billed, 50);
});

check("reduced fee reports negative (credit owed)", () => {
  const r = rows.find((x) => x.line.id === "l4");
  assert.equal(r.uninvoiced, -20);
  assert.equal(r.billed, 60);
});

check("dollar/cent round-trip is exact to the penny", () => {
  const r = rows.find((x) => x.line.id === "l2");
  assert.equal(r.fee, 200);
  assert.equal(Number((r.fee - r.billed).toFixed(2)), 150);
});

console.log(`PASS test-permit-fee-attention-feed (${passed} checks)`);
