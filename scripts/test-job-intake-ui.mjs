import assert from "node:assert/strict";
import test from "node:test";
import { prepareFoundationDraft } from "../src/components/estimator/experience/ai/adapters/foundation.js";
import {
  jobPhotoSizeAllowed, readJobBrief, recordJobAnswers, remainingJobQuestions,
} from "../src/components/estimator/experience/ai/jobIntakeModel.js";

test("explicit Q&A excludes unanswered turns and does not ask answered questions again", () => {
  const brief = readJobBrief({ observations: [], facts: [], unknowns: [], questions: ["Height?", "Location?"] });
  const answered = recordJobAnswers([], brief.questions, { 0: "  20 feet  ", 1: " " });
  assert.deepEqual(answered, [{ question: "Height?", answer: "20 feet" }]);
  assert.deepEqual(remainingJobQuestions(["height?", "Location?", "LOCATION?", "Mount?"], answered), ["Location?", "Mount?"]);
  assert.throws(() => readJobBrief({ questions: [] }), /usable job brief/);
});

test("bounded payloads reject excess rather than silently dropping answers", () => {
  const questions = Array.from({ length: 21 }, (_, i) => `Question ${i}`);
  const answers = questions.map(() => "An answer");
  assert.throws(() => recordJobAnswers([], questions, answers), /intake limit/);
  assert.throws(() => recordJobAnswers([], questions.slice(0, 20), answers.map(() => "\\".repeat(600))), /intake limit/);
  assert.equal(jobPhotoSizeAllowed(10 * 1024 * 1024), true);
  assert.equal(jobPhotoSizeAllowed(10 * 1024 * 1024 + 1), false);
  assert.equal(jobPhotoSizeAllowed(undefined), false);
});

test("Foundation hands only validated design fields to the existing proposal mapper", () => {
  const draft = prepareFoundationDraft({
    items: [{ foundation_type: "spread_foot", length_inches: "48", width_inches: 40, depth_inches: 35, concrete_cost: 1, component_id: "spoof" }],
    poles: [{ height_inches: 240, mounts_to: 1, foundation_component_id: "spoof", lock: true }],
    pricing: 1000,
  });
  assert.deepEqual(draft.issues, []);
  assert.deepEqual(draft.edit, {
    foundations: [{ foundation_type: "spread_foot", quantity: 1, length_inches: 48, width_inches: 40, depth_inches: 35 }],
    poles: [{ height_inches: 240, mounts_to: 1 }],
  });
  assert.equal(draft.preview[0].fields.find(({ label }) => label === "Quantity").safeDefault, true);
});

test("Foundation blocks incomplete dimensions, unsupported types and unresolved pole mounts", () => {
  for (const draft of [
    { items: [{ foundation_type: "spread_foot", length_inches: 50, depth_inches: 25 }] },
    { items: [{ foundation_type: "continuous", length_inches: 50, width_inches: 50, depth_inches: 25 }] },
    { poles: [{ height_inches: 100, mounts_to: 1 }] },
    { poles: [{ height_inches: true }] },
    { items: [{ foundation_type: "pillar", diameter: 12, depth_inches: 36, quantity: 1.5 }] },
    {},
  ]) {
    const prepared = prepareFoundationDraft(draft);
    assert.equal(prepared.edit, null);
    assert.ok(prepared.issues.length);
  }
});
