import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import { pricePermitFeeProject } from "../base44/shared/permitFeeModel.mjs";

const source = transformSync(readFileSync("base44/functions/permitFeeAction/entry.ts", "utf8"), {
  loader: "ts", format: "cjs",
}).code;
const estimate = { id: "estimate", updated_date: "e1", status: "draft", line_items: [{ module_key: "permitting", project_id: "project" }] };
const fees = [{ status: "paid", locality_id: "city", locality_office_id: "planning", actual_amount: 500, invoiced_invoice_id: "invoice" }];
const project = { id: "project", estimate_id: estimate.id, updated_date: "p1", fee_sections: fees };
const reads = [];
const writes = [];
let handler;
let casCount = 1;
runInNewContext(source, {
  Deno: { serve: (fn) => { handler = fn; } },
  Response, console,
  require: (name) => {
    if (name.startsWith("npm:")) return { createClientFromRequest: () => ({
      asServiceRole: { entities: {
        AllInOneEstimate: { get: async () => { reads.push("estimate"); return estimate; } },
        PermitFeeProject: {
          get: async () => { reads.push("project"); return project; },
          updateMany: async (query, patch) => {
            writes.push(structuredClone({ query, patch }));
            return { updated: casCount };
          },
        },
      } },
    }) };
    if (name.endsWith("signShopSession.ts")) return { authenticateSignShopSession: async (_, token) => token === "staff" ? { email: "staff@example.test" } : null };
    if (name.endsWith("entityRateLimitRetry.ts")) return { withEntityRateLimitRetry: (client) => client };
    if (name.endsWith("permitFeeModel.mjs")) return { pricePermitFeeProject };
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
console.log("PASS permit-fee-action: authentication, linked records, draft guard, protected fields, and CAS");
