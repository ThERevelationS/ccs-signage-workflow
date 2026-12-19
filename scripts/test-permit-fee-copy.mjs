import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import { copyPermitFeeProject } from "../base44/shared/permitFeeCopy.mjs";

const source = {
  id: "permit-original", estimate_id: "original", work_order_id: "work",
  last_synced_at: "2026-12-01", actual_fees_total: 500,
  jurisdictions: [{ locality_id: "city", locality_name: "City" }],
  fee_sections: [
    { id: "old", locality_id: "city", locality_office_id: "planning", status: "paid", actual_amount: 500,
      permit_line_item_id: "permit", invoiced_invoice_id: "invoice", invoiced_amount: 500, paid_date: "2026-12-01" },
    { id: "removed", locality_id: "city", locality_office_id: "building", status: "removed" },
  ],
  service_section: { enabled: true, mode: "per_office", rate: 75, quantity: 99, total: 999, taxable: true },
};
const projectCopy = copyPermitFeeProject(source, () => "new-section");
assert.deepEqual(projectCopy.fee_sections, [{
  id: "new-section", locality_id: "city", locality_name: undefined, locality_office_id: "planning",
  office_name: undefined, office_type: undefined, permit_type: undefined, status: "placeholder",
}]);
assert.deepEqual(projectCopy.service_section, { enabled: true, mode: "per_office", rate: 75, taxable: true, quantity: 1, total: 75 });
assert.equal(projectCopy.actual_fees_total, 0);
for (const key of ["id", "estimate_id", "work_order_id", "last_synced_at"]) assert.ok(!(key in projectCopy));

const code = transformSync(`${readFileSync("base44/functions/ensureNewEstimate/entry.ts", "utf8")}\nexport { completeEstimateCopy };`, { loader: "ts", format: "cjs" }).code;
const module = { exports: {} };
runInNewContext(code, {
  module, exports: module.exports, Deno: { serve() {} },
  require: (name) => name.endsWith("permitFeeCopy.mjs") ? { copyPermitFeeProject } : {},
});
const line = { line_id: "line", module_key: "permitting", project_id: source.id, customer_price_snapshot: 75, permit_actuals_snapshot: { actualTotal: 500 } };
const draft = { id: "copy", updated_date: "v1" };
let created;
let creates = 0;
const entities = {
  PermitFeeProject: {
    filter: async ({ creation_request_key }) => created?.creation_request_key === creation_request_key ? [created] : [],
    get: async () => source,
    create: async (data) => { creates++; created = { ...data, id: "permit-copy" }; return created; },
  },
  AllInOneEstimate: {
    get: async (id) => id === "original" ? { id, line_items: [line], quote_total: 75 } : draft,
    updateMany: async (_, update) => { Object.assign(draft, update.$set); return { updated: 1 }; },
  },
};
const copy = () => module.exports.completeEstimateCopy({ asServiceRole: { entities } }, { record: draft, sourceId: "original" });
const result = await copy();
assert.equal(result.line_items[0].project_id, created.id);
assert.equal(result.line_items[0].customer_price_snapshot, 75);
assert.equal(result.line_items[0].permit_actuals_snapshot, undefined);
assert.equal(result.pricing_stale, true);
assert.equal(result.quote_total, undefined);
assert.equal(created.estimate_id, "copy");
assert.equal(created.fee_sections[0].status, "placeholder");
await copy();
assert.equal(creates, 1, "retry reuses the clean clone");
created.estimate_id = "other";
await assert.rejects(copy(), /unexpected owner/);

// Orphan-claim write failures must not be silent: a failed CAS claim that
// leaves the project unowned corrupts the copy's linkage, while a concurrent
// retry claiming the same orphan with the same owner is benign — verify-after-
// write content decides, exactly like the attach step below it.
{
  const vinylLine = { line_id: "vl", module_key: "vinyl", project_id: "vinyl-src" };
  const orphanState = { estimate_id: "" };
  const vinylEntities = (updateManyImpl) => ({
    VinylProject: {
      filter: async () => [{ id: "vinyl-orphan", updated_date: "ov1", estimate_id: orphanState.estimate_id }],
      get: async () => ({ id: "vinyl-orphan", updated_date: "ov1", estimate_id: orphanState.estimate_id }),
      updateMany: updateManyImpl,
      create: async () => { throw new Error("unreachable — the orphan already exists"); },
    },
    AllInOneEstimate: {
      get: async (id) => id === "original" ? { id, line_items: [vinylLine] } : vinylDraft,
      updateMany: async (_, update) => { Object.assign(vinylDraft, update.$set); return { updated: 1 }; },
    },
  });
  const vinylDraft = { id: "vcopy", updated_date: "v1" };
  const vinylCopy = (ents) => module.exports.completeEstimateCopy({ asServiceRole: { entities: ents } }, { record: vinylDraft, sourceId: "original" });

  // Genuine failure: the claim write misses and the orphan stays unowned —
  // the copy must fail retryably rather than build on broken linkage.
  orphanState.estimate_id = "";
  const failing = vinylEntities(async () => ({ updated: 0 }));
  await assert.rejects(vinylCopy(failing), /could not be claimed/);

  // Thrown write failures (429/network) take the same path.
  orphanState.estimate_id = "";
  const throwing = vinylEntities(async () => { throw new Error("synthetic rate limit"); });
  await assert.rejects(vinylCopy(throwing), /could not be claimed/);

  // Benign concurrency: our CAS missed because a parallel retry of this same
  // copy already claimed the orphan with the same owner — content matches.
  orphanState.estimate_id = "";
  const concurrent = vinylEntities(async () => { orphanState.estimate_id = "vcopy"; return { updated: 0 }; });
  const vinylResult = await vinylCopy(concurrent);
  assert.equal(vinylResult.line_items[0].project_id, "vinyl-orphan");
}
console.log("PASS permit-fee-copy: clean TBD copy, ownership, source remap, retry, and orphan-claim verification");
