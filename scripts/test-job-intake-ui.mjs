import assert from "node:assert/strict";
import test from "node:test";
import { blockingJobQuestions } from "../src/components/estimator/experience/ai/jobIntakeModel.js";
import { prepareFoundationDraft } from "../src/components/estimator/experience/ai/adapters/foundation.js";
import { prepareChannelLettersDraft } from "../src/components/estimator/experience/ai/adapters/channelLetters.js";
import { canApplyVinylDraft, prepareVinylDraft } from "../src/components/estimator/experience/ai/adapters/vinyl.js";
import { canApplyPaintingDraft, preparePaintingDraft } from "../src/components/estimator/experience/ai/adapters/painting.js";
import { calculatePaintingItem } from "../src/components/estimator/paint/paintCalc.js";
import { canApplyCncDraft, prepareCncDraft } from "../src/components/estimator/experience/ai/adapters/cnc.js";
import { calcCncPricing } from "../src/components/estimator/cnc/cncPricingAvailability.js";
import { canApplyLaserDraft, prepareLaserDraft } from "../src/components/estimator/experience/ai/adapters/laser.js";
import { deriveLaserItem } from "../src/components/estimator/laser/laserItemDerivation.js";
import { canApplyMetalDraft, prepareMetalDraft } from "../src/components/estimator/experience/ai/adapters/metal.js";
import { calcMetalProject, deriveMetalItemCosts } from "../src/components/estimator/metal/metalPricingAvailability.js";
import { build } from "esbuild";
import { canApplyCustomItemsDraft, hasUnpricedCustomItems, prepareCustomItemsDraft } from "../src/components/estimator/experience/ai/adapters/customItems.js";
import { preparePermittingDraft } from "../src/components/estimator/experience/ai/adapters/permitting.js";

test("Permitting previews distinct name pairs without an edit or catalog IDs", () => {
  const office = { jurisdiction: " Example City ", office_name: "Planning Desk", office_id: "fake", fee: 500 };
  const result = preparePermittingDraft({ offices: [
    office, { jurisdiction: "example city", office_name: "planning desk" },
    { jurisdiction: "Example City", office_name: "https://example.invalid" },
    { office_name: "Missing jurisdiction" },
  ] });
  assert.equal(result.edit, null);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.preview, [{ label: "Office lead 1", fields: [
    { label: "Jurisdiction", value: "Example City", safeDefault: false },
    { label: "Office", value: "Planning Desk", safeDefault: false },
  ] }]);
  assert.equal(preparePermittingDraft({ offices: [{ jurisdiction: "Example City" }] }).issues.length, 1);
});

test("Custom Items imports only counted scope, leaving pricing to staff", () => {
  const line = { description: "Crating", quantity: "2", item_type: "shipping" };
  const result = prepareCustomItemsDraft({ items: [{ ...line, unit: "hour", item_total_cost: 300, labor_hours: 10 }] });
  assert.deepEqual(result.edit, { items: [{ ...line, quantity: 2, unit: "item" }] });
  assert.deepEqual(result.preview[0].fields.filter(({ safeDefault }) => safeDefault).map(({ label }) => label), ["Unit"]);
  assert.equal(hasUnpricedCustomItems(result.edit.items), true);
  assert.equal(hasUnpricedCustomItems([{ item_total_cost: -1 }]), true);
  assert.equal(hasUnpricedCustomItems([{ item_total_cost: 0 }]), false);
  for (const change of [{ description: "" }, { quantity: 1.5 }, { item_type: "unknown" }]) {
    assert.equal(prepareCustomItemsDraft({ items: [line, { ...line, ...change }] }).edit, null);
  }
  const blank = { id: "custom", status: "draft", items: [], total_cost: 0 };
  assert.equal(canApplyCustomItemsDraft(blank, "custom"), true);
  assert.equal(canApplyCustomItemsDraft(blank, "stale"), false);
  assert.equal(canApplyCustomItemsDraft({ ...blank, items: [line] }, "custom"), false);
});

const brickBundle = await build({
  stdin: {
    contents: `
      export { canApplyBrickStoneDraft, prepareBrickStoneDraft } from "./experience/ai/adapters/brickStone.js";
      export { calcBrickStoneAvailability } from "./brick/brickPricingAvailability.js";
    `,
    resolveDir: "src/components/estimator",
  },
  bundle: true, format: "esm", platform: "node", write: false,
});
const { canApplyBrickStoneDraft, prepareBrickStoneDraft, calcBrickStoneAvailability } = await import(
  `data:text/javascript;base64,${Buffer.from(brickBundle.outputFiles[0].contents).toString("base64")}`
);

test("Brick & Stone maps only explicit masonry counts and holds pricing without a catalog material", () => {
  const counts = { bricks_along_length: 8, bricks_along_width: 4, courses_high: 6, layers: 2 };
  const confirmed = { base_type: "hollow_rectangular", ...counts };
  const result = prepareBrickStoneDraft({ ...confirmed, selected_material_id: "spoof", mortar_gap: 0, waste_factor: 0, labor_rate_per_hour: 900 });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.edit, counts);
  assert.ok(result.preview[0].fields.every(({ safeDefault }) => !safeDefault));
  assert.ok(calcBrickStoneAvailability(result.edit, null).issues.some(({ code }) => code === "brick_material_unavailable"));
  for (const change of [{ base_type: "solid" }, { layers: undefined }, { courses_high: 2.5 }, { bricks_along_width: 0 }]) {
    assert.equal(prepareBrickStoneDraft({ ...confirmed, ...change }).edit, null);
  }
});

test("Brick & Stone can replace only untouched draft geometry", () => {
  const blank = { id: "base", status: "draft", bricks_along_length: 6, bricks_along_width: 9, courses_high: 5, layers: 1 };
  assert.equal(canApplyBrickStoneDraft(blank, "base"), true);
  assert.equal(canApplyBrickStoneDraft(blank, "other"), false);
  for (const change of [{ layers: 2 }, { base_length: 40 }, { status: "calculated" }]) {
    assert.equal(canApplyBrickStoneDraft({ ...blank, ...change }, "base"), false);
  }
});

const { outputFiles } = await build({
  entryPoints: ["src/components/estimator/experience/ai/adapters/maintenance.js"],
  bundle: true, format: "esm", platform: "node", write: false,
});
const { canApplyMaintenanceDraft, prepareMaintenanceDraft } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const serviceItem = {
  sign_type: "monument_sign", size: "cab_small", qty: 1,
  installation_height_feet: 0, actions: ["clean", "reseal"],
};

const panel = {
  item_type: "panel", length: 48, width: 24, thickness: "1/2",
  quantity: 2, paint_sides: "both_sides", paint_colors: ["Blue"],
};

const cncPanel = { item_type: "panel", perimeter_only: true, length: 24, width: 12,
  quantity: 2, material_type: "plywood", material_thickness: "3/4" };

const metalItem = { item_type: "frame assembly", quantity: 3, description: "Sign frames", material_length_ft: 24 };

test("Metal captures fabrication scope only — labor, inventory links and prices stay with the estimator", () => {
  const result = prepareMetalDraft({ items: [{ ...metalItem, fabrication_hours: 4, supplies_cost: 50, inventory_item_id: "spoof" }] });
  assert.deepEqual(result.issues, []);
  const [item] = result.edit.items;
  assert.deepEqual(item, { item_type: "frame_assembly", description: "Sign frames", quantity: 3, material_length_ft: 24 });
  const derived = deriveMetalItemCosts({ fabrication_hours: 0, welding_hours: 0, finishing_hours: 0, ...item },
    { fabrication_rate: 65, welding_rate: 75, finishing_rate: 55 }, []);
  assert.equal(derived.fabrication_cost, 0);
  assert.ok(!("material_cost" in item));
  // A stated stock length without an inventory link holds the save — by design.
  const issues = calcMetalProject({ items: [{ ...item, fabrication_hours: 0 }], fabrication_rate: 65, welding_rate: 75, finishing_rate: 55 },
    { inventory: [] }).issues;
  assert.ok(issues.some(({ code }) => code === "metal_inventory_item_unavailable"));
  assert.ok(result.preview[0].fields.every(({ safeDefault }) => safeDefault === false));
});

test("Metal accepts a single group flattened onto the draft root — the live planner shape", () => {
  // Reproduced from production job_plan output 2026-12-14: the model emitted
  // item fields at the draft root instead of inside an items array.
  const flat = { item_type: "frame_assembly", quantity: 3, material: "steel",
    description: "Three identical shop-fabricated frames for wall signs. Installation excluded." };
  const result = prepareMetalDraft({ ...flat });
  assert.deepEqual(result.issues, []);
  const [item] = result.edit.items;
  assert.equal(item.item_type, "frame_assembly");
  assert.equal(item.quantity, 3);
  assert.ok(!("material" in item));
  // The flattened shape still fails validation when its values are bad.
  assert.equal(prepareMetalDraft({ item_type: "lettering", quantity: 3 }).edit, null);
  assert.equal(prepareMetalDraft({ item_type: "frame_assembly", quantity: 0 }).edit, null);
});

test("Metal rejects unknown types, bad quantities and stock length guesses, and protects existing drafts", () => {
  for (const patch of [{ item_type: "rocket" }, { quantity: 0 }, { quantity: 2.5 }, { material_length_ft: -3 }, { material_length_ft: "lots" }]) {
    assert.equal(prepareMetalDraft({ items: [metalItem, { ...metalItem, ...patch }] }).edit, null);
  }
  const blank = { id: "metal", status: "draft", items: [] };
  assert.equal(canApplyMetalDraft(blank, "metal"), true);
  assert.equal(canApplyMetalDraft(blank, "other"), false);
  assert.equal(canApplyMetalDraft({ ...blank, items: [metalItem] }, "metal"), false);
  assert.equal(canApplyMetalDraft({ ...blank, status: "calculated" }, "metal"), false);
});

const laserPanel = { ...cncPanel, material_type: "acrylic", material_thickness: "1/4" };

test("Laser passes measured geometry to the existing deriver, not AI-supplied machine inputs", () => {
  const result = prepareLaserDraft({ items: [{ ...laserPanel, cut_speed_ipm: 999, engrave_area_sqin: 20, total_cut_length_inches: 42 }] });
  assert.deepEqual(result.issues, []);
  const [item] = result.edit.items;
  assert.deepEqual(item, { item_type: "panel", description: "", length: 24, width: 12,
    quantity: 2, material_type: "Acrylic", material_thickness: "1/4" });
  const derived = deriveLaserItem({ ...item, engrave_area_sqin: 0 }, "item_type", { cut_speed_1_4: 6, acrylic_cut_multiplier: 2 });
  assert.equal(derived.total_cut_length_inches, 144);
  assert.equal(derived.cut_speed_ipm, 12);
  assert.equal(derived.engrave_area_sqin, 0);
  assert.ok(result.preview[0].fields.every(({ safeDefault }) => safeDefault === false));
});

test("Laser rejects unsupported operations, material and thickness, and protects existing drafts", () => {
  for (const patch of [{ perimeter_only: false }, { item_type: "engrave_and_cut" }, { width: true },
    { quantity: 0 }, { material_type: "PVC" }, { material_thickness: "1" }]) {
    assert.equal(prepareLaserDraft({ items: [laserPanel, { ...laserPanel, ...patch }] }).edit, null);
  }
  const blank = { id: "laser", status: "draft", items: [] };
  assert.equal(canApplyLaserDraft(blank, "laser"), true);
  assert.equal(canApplyLaserDraft(blank, "other"), false);
  assert.equal(canApplyLaserDraft({ ...blank, items: [laserPanel] }, "laser"), false);
  assert.equal(canApplyLaserDraft({ ...blank, status: "calculated" }, "laser"), false);
});

test("CNC ignores fabricated fabrication settings and holds pricing until a cut speed is supplied", () => {
  const result = prepareCncDraft({ items: [{ ...cncPanel, cut_speed_ipm: 50, workholding_method: "spoof", machine_cost: 20 }] });
  assert.deepEqual(result.issues, []);
  const [item] = result.edit.items;
  assert.deepEqual(item, { item_type: "panel", length: 24, width: 12, quantity: 2,
    material_type: "Plywood", material_thickness: "3/4", description: "" });
  const project = { items: [item], machine_rate_per_hour: 75, labor_rate: 45, setup_time_percentage: 20, fixed_setup_hours: 0 };
  assert.ok(calcCncPricing(project).issues.some(({ code }) => code === "cnc_cut_speed_unavailable"));
  assert.ok(!calcCncPricing({ ...project, items: [{ ...item, cut_speed_ipm: 50 }] })
    .issues.some(({ code }) => code === "cnc_cut_speed_unavailable"));
});

test("Planner length_inches/width_inches shape validates for CNC, Laser and Painting", () => {
  // Live job_plan output uses the foundation/vinyl inches-suffixed convention —
  // reproduced from production drafts 2026-12-14. Both spellings must validate.
  const inchesCnc = { ...cncPanel, length: undefined, width: undefined, length_inches: 24, width_inches: 12 };
  delete inchesCnc.length; delete inchesCnc.width;
  const cncResult = prepareCncDraft({ items: [inchesCnc] });
  assert.deepEqual(cncResult.issues, []);
  assert.equal(cncResult.edit.items[0].length, 24);
  assert.equal(cncResult.edit.items[0].width, 12);
  const inchesLaser = { item_type: "panel", perimeter_only: true, length_inches: 8, width_inches: 5,
    quantity: 3, material_type: "acrylic", material_thickness: "1/8" };
  const laserResult = prepareLaserDraft({ items: [inchesLaser] });
  assert.deepEqual(laserResult.issues, []);
  assert.equal(laserResult.edit.items[0].length, 8);
  const inchesPaint = { ...panel, length: undefined, width: undefined, length_inches: 48, width_inches: 24 };
  delete inchesPaint.length; delete inchesPaint.width;
  const paintResult = preparePaintingDraft({ items: [inchesPaint] });
  assert.deepEqual(paintResult.issues, []);
  assert.equal(paintResult.edit.items[0].length, 48);
  // A bad value in either spelling still fails validation.
  assert.equal(prepareCncDraft({ items: [{ ...inchesCnc, width_inches: 0 }] }).edit, null);
  assert.equal(prepareLaserDraft({ items: [{ ...inchesLaser, length_inches: "abc" }] }).edit, null);
});

test("CNC requires confirmed perimeter cuts and only applies to the empty draft", () => {
  for (const patch of [{ perimeter_only: undefined }, { item_type: "lettering" }, { width: 0 },
    { quantity: 2.5 }, { material_type: "unknown" }, { material_thickness: "0.73" }]) {
    assert.equal(prepareCncDraft({ items: [cncPanel, { ...cncPanel, ...patch }] }).edit, null);
  }
  const blank = { id: "cnc", status: "draft", items: [] };
  assert.equal(canApplyCncDraft(blank, "cnc"), true);
  assert.equal(canApplyCncDraft(blank, "other"), false);
  assert.equal(canApplyCncDraft({ ...blank, items: [cncPanel] }, "cnc"), false);
  assert.equal(canApplyCncDraft({ ...blank, status: "calculated" }, "cnc"), false);
});

test("Painting maps confirmed panel geometry into the existing face-and-edge calculation", () => {
  const result = preparePaintingDraft({ items: [{ ...panel, paint_cost: 900, paint_mask_sqft: 100, builder_item_id: "spoof" }] });
  assert.deepEqual(result.issues, []);
  const [item] = result.edit.items;
  assert.deepEqual(item, { ...panel, description: "" });
  assert.equal(calculatePaintingItem(item).paintable_sqft, 16.5);
  assert.ok(result.preview[0].fields.every(({ safeDefault }) => safeDefault === false));
});

test("Painting requires supported panel scope and cannot overwrite existing work", () => {
  for (const patch of [{ item_type: "lettering" }, { length: true }, { width: 0 },
    { thickness: "0.49" }, { quantity: 2.5 }, { paint_sides: undefined },
    { paint_colors: ["Blue", "White"] }, { paint_colors: ["TBD"] }]) {
    assert.equal(preparePaintingDraft({ items: [panel, { ...panel, ...patch }] }).edit, null);
  }
  const blank = { id: "panel", status: "draft", items: [] };
  assert.equal(canApplyPaintingDraft(blank, "panel"), true);
  assert.equal(canApplyPaintingDraft(blank, "stale"), false);
  assert.equal(canApplyPaintingDraft({ ...blank, items: [panel] }, "panel"), false);
  assert.equal(canApplyPaintingDraft({ ...blank, status: "calculated" }, "panel"), false);
});
const maintenance = (row) => prepareMaintenanceDraft({ install_environment: "exterior", items: [row] });

test("Maintenance maps measured scope without accepting AI pricing, materials or defaults", () => {
  const result = maintenance({ ...serviceItem, description: "Wash and seal", linear_feet: "12.5", materials: ["spoof"], unit_cost: 999 });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.edit, { install_environment: "exterior", items: [{ ...serviceItem, description: "Wash and seal", linear_feet: 12.5 }] });
  assert.ok(result.preview[0].fields.every(({ safeDefault }) => safeDefault === false));
});

test("Maintenance blocks incompatible bands, unsupported work, and applying to nonblank or stale products", () => {
  for (const fields of [{ size: "medium" }, { actions: ["clean", "rewire"] }, { actions: ["clean", "clean"] },
    { installation_height_feet: undefined }, { qty: false }, { qty: 1.5 }, { face_sqft: 0 }]) {
    assert.equal(maintenance({ ...serviceItem, ...fields }).edit, null);
  }
  assert.equal(prepareMaintenanceDraft({ items: [serviceItem] }).edit, null);
  const blank = { id: "new", status: "draft", items: [] };
  assert.equal(canApplyMaintenanceDraft(blank, "new"), true);
  assert.equal(canApplyMaintenanceDraft(blank, "stale"), false);
  assert.equal(canApplyMaintenanceDraft({ ...blank, items: [serviceItem] }, "new"), false);
  assert.equal(canApplyMaintenanceDraft({ ...blank, status: "calculated" }, "new"), false);
});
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

const channelInterview = {
  letter_text: "TEST", letter_count: 4, letter_height_inches: 36,
  letter_type: "channel_flush_mounted", illumination: "front_lit", installation_type: "flush_mount",
  mounting_substrate: "concrete", electrical_access: "accessible_unverified", install_environment: "exterior",
  installation_height_feet: 18, wall_construction: false, poor_site_access: false, after_hours: false,
  parapet_routing: "none",
};

test("Vinyl maps finished geometry only, with visible conservative defaults", () => {
  const draft = prepareVinylDraft({ vinyl_id: "spoof", parts: [{
    description: "Door graphic", width_inches: "24.5", height_inches: 18, quantity: 2, id: "spoof", unit_cost: 99,
  }] });
  assert.deepEqual(draft.issues, []);
  assert.deepEqual(draft.edit, { items: [{
    description: "Door graphic", width_inches: 24.5, height_inches: 18, quantity: 2, bleed_inches: 0, allow_rotation: false,
  }] });
  assert.deepEqual(draft.preview[0].fields.filter((field) => field.safeDefault).map(({ label }) => label),
    ["Bleed per side (in)", "Allow roll rotation"]);
});

test("Vinyl rejects unsafe quantities and cannot apply to a stale or populated builder", () => {
  const part = { width_inches: 24, height_inches: 18, quantity: 2 };
  for (const patch of [{ width_inches: true }, { height_inches: 0 }, { quantity: 1.5 },
    { quantity: undefined }, { quantity: 501 }, { bleed_inches: -1 }, { allow_rotation: "true" }]) {
    assert.equal(prepareVinylDraft({ parts: [{ ...part, ...patch }] }).edit, null);
  }
  assert.equal(prepareVinylDraft({ parts: [{ ...part, quantity: 300 }, { ...part, quantity: 300 }] }).edit, null);
  const blank = { id: "test", status: "draft", workflows: [{ vinyl_id: "selected-stock", items: [] }] };
  assert.equal(canApplyVinylDraft(blank, "test"), true);
  assert.equal(canApplyVinylDraft(blank, "other"), false);
  assert.equal(canApplyVinylDraft({ ...blank, status: "calculated" }, "test"), false);
  assert.equal(canApplyVinylDraft({ ...blank, workflows: [{ items: [part] }] }, "test"), false);
});
const channel = (interview, fields = {}) => prepareChannelLettersDraft({
  project_scope: "install_only", interview: { ...channelInterview, ...interview }, ...fields,
});

test("Channel Letters validates an install-only interview and maps only supported builder inputs", () => {
  const result = channel({
    unit_cost: 17, materials: [{ unit_cost: 20 }], structural_backing: true,
    electrical_access: "verified", site_address: "not allowed to override the linked estimate address",
  }, { letter_purchases: [{ unit_cost: 1 }], customer_id: "untrusted" });
  assert.deepEqual(result.issues, []);
  assert.equal(result.edit.project_scope, "install_only");
  assert.equal(result.edit.install_environment, "exterior");
  assert.equal(result.edit.site_address, undefined);
  assert.equal(result.edit.letter_purchases, undefined);
  assert.equal(result.edit.customer_id, undefined);
  const [item] = result.edit.items;
  assert.equal(item.wall_material, "poured_concrete");
  assert.equal(item.qty_letters, 4);
  assert.equal(item.letter_size, "large");
  assert.equal(item.parapet, false);
  assert.equal(item.structural_backing, undefined);
  assert.equal(item.materials, undefined);
  assert.equal(item.unit_cost, undefined);
  assert.match(result.warnings.join(" "), /accessible_unverified/i);
  assert.ok(result.preview.every(({ fields }) => fields.every(({ safeDefault }) => safeDefault === false)));
});

test("Channel Letters holds incomplete and conflicting facts rather than filling a priced default", () => {
  for (const [draft, message] of [
    [channel({}, { project_scope: "full" }), /installation-only/],
    [channel({ installation_height_feet: true }), /install height/i],
    [channel({ letter_count: 3 }), /does not match/],
    [channel({ letter_type: "channel_raceway_mounted", installation_type: "raceway" }), /needs a raceway length/],
    [channel({ electrical_access: "none" }), /electrical access/],
    [channel({ illumination_powered: false }), /electrical scope conflict/],
    [channel({ mounting_substrate: "unknown" }), /substrates need manual/],
    [channel({ after_hours: undefined }), /after hours/],
    [channel({ poor_site_access: true }), /restricted site access/i],
  ]) {
    assert.equal(draft.edit, null);
    assert.match(draft.issues.join(" "), message);
  }
});
test("Blocking adapter issues become answerable intake questions, prefixed and deduplicated", () => {
  const adapters = { maintenance: prepareMaintenanceDraft, custom_items: prepareCustomItemsDraft };
  const blocked = {
    module_key: "maintenance", label: "Monument sign service",
    draft: { install_environment: "exterior", items: [{ sign_type: "monument_sign", qty: 1, actions: ["clean"] }] },
  };
  const questions = blockingJobQuestions([blocked], adapters);
  assert.ok(questions.length > 0, "blocked product contributes questions");
  assert.ok(questions.every((q) => q.startsWith("Monument sign service: ")), "product label prefixes each question");
  assert.ok(questions.some((q) => /working height/i.test(q)), "the height question is answerable");
  assert.ok(questions.some((q) => /size band/i.test(q)), "the size question is answerable");

  // An approvable product contributes nothing.
  const ready = {
    module_key: "maintenance", label: "Ready service",
    draft: { install_environment: "exterior", items: [{ sign_type: "monument_sign", size: "cab_small", qty: 1, installation_height_feet: 0, actions: ["clean"] }] },
  };
  assert.deepEqual(blockingJobQuestions([ready], adapters), []);

  // Permitting, unknown modules and non-array input contribute nothing.
  assert.deepEqual(blockingJobQuestions([{ module_key: "permitting", draft: {} }], adapters), []);
  assert.deepEqual(blockingJobQuestions([{ module_key: "unknown_module", draft: {} }], adapters), []);
  assert.deepEqual(blockingJobQuestions(null, adapters), []);
  assert.deepEqual(blockingJobQuestions([blocked], null), []);

  // Identical questions across two blocked products deduplicate; the cap holds at 8.
  const second = { ...blocked, label: "Monument sign service" };
  const deduped = blockingJobQuestions([blocked, second], adapters);
  assert.equal(deduped.length, questions.length, "identical questions collapse");
  assert.ok(blockingJobQuestions([blocked], adapters).length <= 8);
});

