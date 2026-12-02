import assert from "node:assert/strict";
import { selectFoundationProposal } from "../src/components/estimator/foundation/foundationProposalSelection.js";

const proposal = {
  items: [{ length_inches: 12 }, {}, { diameter: 24, quantity: "2" }],
  poles: [{ height_inches: 90, mounts_to: "3" }, { height_inches: 120, mounts_to: "1" }],
};

const chosen = selectFoundationProposal(proposal, new Set(["item-0", "pole-1"]));
assert.deepEqual(chosen.items, [{ diameter: 24, quantity: 2 }]);
assert.deepEqual(chosen.poles, [{ height_inches: 90, mounts_to: 1 }]);
assert.equal(proposal.poles[0].mounts_to, "3");
assert.match(selectFoundationProposal(proposal, new Set(["item-2"])).error, /Pole 1 needs foundation 3/);
assert.match(selectFoundationProposal({
  ...proposal, poles: [{ height_inches: 90, mounts_to: "2" }],
}, new Set()).error, /needs foundation 2/);
assert.deepEqual(selectFoundationProposal(proposal, new Set(["item-0", "item-2", "pole-0", "pole-1"])), {
  items: [], poles: [],
});
console.log("PASS estimator-proposal-selection");
