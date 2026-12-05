import assert from "node:assert/strict";
import { buildSync } from "esbuild";

const compiled = buildSync({
  entryPoints: ["base44/shared/estimatorPriceResearch.ts"], bundle: true, platform: "node", format: "cjs", write: false,
}).outputFiles[0].text;
let origins = "";
const fetched = [];
const bundle = { exports: {} };
new Function("module", "exports", "Deno", "fetch", compiled)(
  bundle, bundle.exports,
  { env: { get: () => origins }, resolveDns: async (_, kind) => kind === "A" ? ["93.184.215.14"] : [] },
  async (url) => {
    fetched.push(String(url));
    return new Response("<p>Bracket $12 each</p>", { headers: { "content-type": "text/html" } });
  },
);
const { researchVendorPrices } = bundle.exports;
const input = { item_description: "Aluminum bracket", unit_label: "ea" };
const noModel = async () => assert.fail("The model must not run");
await assert.rejects(researchVendorPrices(noModel, input, false), { status: 400 });
await assert.rejects(researchVendorPrices(noModel, { ...input, unit_label: "" }, true), { status: 400 });
assert.deepEqual(await researchVendorPrices(noModel, input, true), { evidence: [], reason: "no_vendor_origins_configured" });

origins = "https://vendor.example.test";
const row = {
  url: `${origins}/item`, vendor_name: "Example", quoted_text: "Bracket $12 each",
  unit_cost_cents: 1200, unit_label: "ea", currency: "USD", verification_status: "claimed",
};
const result = await researchVendorPrices(async (prompt, _, files, web) => {
  assert.match(prompt, /Aluminum bracket/);
  assert.deepEqual(files, []);
  assert.equal(web, true);
  return { candidates: [
    row, { ...row, url: `${row.url}#duplicate` }, { ...row, url: `${origins}/wrong-unit`, unit_label: "pack" },
    { ...row, url: "https://unconfigured.example.test/item" },
    { ...row, url: `${origins}/wrong-quote`, quoted_text: "Bracket $99 each", unit_cost_cents: 9900 },
  ] };
}, input, true);
assert.deepEqual(fetched, [row.url, `${origins}/wrong-quote`]);
assert.deepEqual(result.evidence.map(({ verification_status }) => verification_status), ["verified", "mismatch"]);
assert.equal(result.reason, null);
assert.deepEqual(await researchVendorPrices(async () => ({ candidates: [] }), input, true),
  { evidence: [], reason: "no_verified_vendor_evidence" });
console.log("PASS estimator-price-research");
