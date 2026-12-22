// X3-04 synthetic test: the portal estimate view exposes known permit fee
// actuals ("Permit fees: $X (actual)") merged read-only from live
// PermitLineItems, degrading to the amount-free TBD notice before any fee is
// known or when links cannot be verified. Exercises the real shared merge
// helper — no server, no business records.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  mergePermitFeeSectionActuals,
  summarizePermitFeeActuals,
} from "../base44/shared/permitFeeModel.mjs";

let passed = 0;
const check = async (fn, label) => { await fn(); passed += 1; console.log("  ok -", label); };

const mockLines = (rows) => ({
  get: async (id) => {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) throw new Error("not found");
    return structuredClone(row);
  },
});

const baseProject = {
  id: "proj", estimate_id: "est", work_order_id: "wo",
  fee_sections: [
    { id: "s1", status: "placeholder", permit_line_item_id: "li1", locality_id: "loc", locality_office_id: "off1" },
    { id: "s2", status: "placeholder", permit_line_item_id: "li2", locality_id: "loc", locality_office_id: "off2" },
  ],
};
const baseEstimate = { id: "est", work_order_id: "wo" };
const linkedRow = (overrides = {}) => ({
  id: "li1", work_order_id: "wo", estimate_id: "est",
  permit_fee_project_id: "proj", permit_fee_section_id: "s1",
  jurisdiction_fee_amount: 150, jurisdiction_fee_status: "paid", ...overrides,
});

await check(async () => {
  const rows = [linkedRow(), linkedRow({ id: "li2", permit_fee_section_id: "s2", jurisdiction_fee_amount: 57.25, jurisdiction_fee_status: "entered" })];
  const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project: baseProject, estimate: baseEstimate });
  assert.equal(actuals.length, 2);
  assert.deepEqual(actuals[0], { section_id: "s1", status: "paid", amount: 150 });
  assert.deepEqual(actuals[1], { section_id: "s2", status: "amount_entered", amount: 57.25 });
}, "linked rows derive paid/entered with amounts");

await check(async () => {
  const rows = [linkedRow({ jurisdiction_fee_status: "waived", jurisdiction_fee_amount: null })];
  const project = { ...baseProject, fee_sections: [baseProject.fee_sections[0]] };
  const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: baseEstimate });
  assert.deepEqual(actuals, [{ section_id: "s1", status: "waived" }]);
}, "waived rows derive waived without amount");

await check(async () => {
  const rows = [linkedRow({ jurisdiction_fee_amount: null, jurisdiction_fee_status: "entered" })];
  const project = { ...baseProject, fee_sections: [baseProject.fee_sections[0]] };
  const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: baseEstimate });
  assert.deepEqual(actuals, [{ section_id: "s1", status: "placeholder" }]);
}, "null amount stays placeholder");

await check(async () => {
  for (const bad of [-5, "150", NaN]) {
    const rows = [linkedRow({ jurisdiction_fee_amount: bad })];
    const project = { ...baseProject, fee_sections: [baseProject.fee_sections[0]] };
    const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: baseEstimate });
    assert.equal(actuals[0].status, "unavailable", `invalid amount ${String(bad)} is unavailable`);
  }
}, "invalid amounts fail closed to unavailable");

await check(async () => {
  const project = { ...baseProject, fee_sections: [baseProject.fee_sections[0]] };
  for (const tamper of [
    (row) => ({ ...row, work_order_id: "other-wo" }),
    (row) => ({ ...row, estimate_id: "other-est" }),
    (row) => ({ ...row, permit_fee_project_id: "other-proj" }),
    (row) => ({ ...row, permit_fee_section_id: "other-section" }),
  ]) {
    const rows = [tamper(linkedRow())];
    const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: baseEstimate });
    assert.equal(actuals[0].status, "unavailable", "tampered link fields never expose amounts");
  }
}, "every link field must verify exactly");

await check(async () => {
  const rows = [linkedRow()];
  const project = { ...baseProject, work_order_id: null, fee_sections: [baseProject.fee_sections[0]] };
  const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: { id: "est" } });
  assert.deepEqual(actuals, [{ section_id: "s1", status: "unavailable" }]);
}, "no verified work order link means no row read");

await check(async () => {
  // Seven sections force the batching loop past one batch.
  const sections = Array.from({ length: 7 }, (_, i) => ({
    id: `s${i}`, status: "placeholder", permit_line_item_id: `li${i}`, locality_id: "loc", locality_office_id: "off",
  }));
  const rows = sections.map((s, i) => linkedRow({ id: `li${i}`, permit_fee_section_id: s.id, jurisdiction_fee_amount: i + 1 }));
  const project = { ...baseProject, fee_sections: sections };
  const actuals = await mergePermitFeeSectionActuals({ PermitLineItem: mockLines(rows), project, estimate: baseEstimate });
  assert.equal(actuals.length, 7);
  assert.equal(actuals[6].amount, 7);
}, "batching merges beyond one batch");

await check(async () => {
  const summary = summarizePermitFeeActuals([
    { section_id: "s1", status: "paid", amount: 150 },
    { section_id: "s2", status: "amount_entered", amount: 57.25 },
    { section_id: "s3", status: "waived" },
    { section_id: "s4", status: "placeholder" },
    { section_id: "s5", status: "unavailable" },
  ]);
  assert.equal(summary.actualTotal, 207.25, "entered+paid sum exactly");
  assert.equal(summary.unresolvedCount, 2, "placeholder+unavailable count unresolved, waived does not");
}, "rollup sums known money and counts unresolved honestly");

await check(async () => {
  const summary = summarizePermitFeeActuals([]);
  assert.equal(summary.actualTotal, 0);
  assert.equal(summary.unresolvedCount, 0);
}, "empty actuals summarize zero");

// Shipping-source wiring assertions (same style as the X4-07 suite).
const entrySrc = readFileSync("base44/functions/customerPortalAction/entry.ts", "utf8").replace(/\r\n/g, "\n");
const portalSrc = readFileSync("src/pages/CustomerPortal.jsx", "utf8").replace(/\r\n/g, "\n");
const actionSrc = readFileSync("base44/functions/permitFeeAction/entry.ts", "utf8").replace(/\r\n/g, "\n");

await check(async () => {
  assert.match(entrySrc, /mergePermitFeeSectionActuals\(\{[\s\S]*?PermitLineItem: base44\.asServiceRole\.entities\.PermitLineItem/, "portal view merges live actuals through the shared helper");
  assert.match(entrySrc, /permit_fee_actual_total: Math\.round\(actualTotal \* 100\) \/ 100/, "payload exposes the rounded actual total");
  assert.match(entrySrc, /permit_fee_unresolved_count: unresolvedCount/, "payload exposes unresolved count");
  assert.match(entrySrc, /project\.estimate_id !== clean\(estimate\?\.id\)\) continue/, "project ownership verified before trusting");
  assert.match(entrySrc, /catch \{ \/\* degrade to the amount-free notice \*\/ \}/, "failure degrades to the TBD notice");
}, "portal backend wiring present in shipping source");

await check(async () => {
  assert.match(portalSrc, /Permit fees: \{money\(actual\)\} \(actual\)/, "estimate view renders the spec'd actual line");
  assert.match(portalSrc, /permit_fee_unresolved_count\) > 0/, "unresolved clause renders when sections remain");
  assert.match(portalSrc, /Additional jurisdiction fees are still to be determined at filing/, "unresolved copy is customer-honest");
  const noticeUses = portalSrc.match(/<PermitFeeNotice estimate=\{/g) || [];
  assert.equal(noticeUses.length, 2, "both portal render sites use the shared notice");
  assert.ok(!/quote\.show_permit_fee_notice === true &&/.test(portalSrc), "raw TBD-only rendering replaced");
}, "portal UI wiring present in shipping source");

await check(async () => {
  assert.match(actionSrc, /import \{ pricePermitFeeProject, mergePermitFeeSectionActuals \}/, "permitFeeAction shares the merge helper");
  assert.ok(!actionSrc.includes("const linked = sections.filter"), "inline merge logic fully replaced");
}, "permitFeeAction refactor uses the shared helper, no duplication");

console.log(`PASS portal-permit-actuals (${passed} checks)`);
