import assert from "node:assert/strict";
import { normalizeProposalDimension, validateFoundationProposal } from "../src/components/estimator/foundation/foundationModuleProposal.js";
import { selectFoundationProposal } from "../src/components/estimator/foundation/foundationProposalSelection.js";

const proposal = (item) => ({ schema_version: 1, module_key: "foundation", items: [item], poles: [] });
const live = { foundation_type: "spread_foot", quantity: 1, length_inches: 24, width_inches: 24, diameter: 0, depth_inches: 24 };
assert.equal(validateFoundationProposal(proposal(live)).issues[0]?.code, "dimension_invalid");

const normalized = Object.fromEntries(Object.entries(live).map(([k, v]) =>
  [k, ["length_inches", "width_inches", "diameter", "depth_inches"].includes(k) ? normalizeProposalDimension(v) : v]));
assert.equal(normalized.diameter, "");
const selected = selectFoundationProposal(proposal(normalized), new Set());
assert.deepEqual(validateFoundationProposal({ ...proposal(normalized), ...selected }), { valid: true, issues: [] });

assert.equal(normalizeProposalDimension("0"), "");
assert.equal(normalizeProposalDimension(undefined), "");
assert.equal(normalizeProposalDimension(null), "");
assert.equal(normalizeProposalDimension(18), 18);
for (const bad of [-4, "abc"]) {
  assert.equal(normalizeProposalDimension(bad), bad);
  assert.equal(validateFoundationProposal(proposal({ ...normalized, depth_inches: bad })).issues[0]?.code, "dimension_invalid");
}
assert.equal(validateFoundationProposal(proposal({ foundation_type: "spread_foot", length_inches: "", width_inches: "", diameter: "", depth_inches: "" })).issues[0]?.code, "item_dimensionless");
console.log("PASS foundation AI proposal dimensions");
