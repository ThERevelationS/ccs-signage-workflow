const contexts = {
  cnc: ["machine", "labor"],
  laser: ["machine", "supplies", "labor"],
  custom_items: ["line_cost"],
  painting: ["paint_mask", "paint_supplies", "labor"],
  metal: ["materials", "supplies", "fabrication", "welding", "finishing"],
  vinyl: ["materials", "machine", "labor", "equipment", "personnel", "travel", "supplies", "markup"],
  brick_stone: ["materials", "mortar", "labor", "markup"],
  maintenance: ["labor", "materials", "supplies", "equipment", "personnel", "travel", "markup"],
  channel_letters: ["letters", "labor", "materials", "supplies", "equipment", "personnel", "travel", "markup"],
  foundation: ["footings", "concrete_delivery", "walls", "wall_caps", "poles", "equipment", "signage_cabinets", "landscape"],
};

const moduleNotes = {
  custom_items: " For custom items, line cost means an already extended cost for a whole line.",
  channel_letters: " For channel letters, crew pricing replaces flat-rate install labor rather than adding to it.",
};

export async function explainEstimateNumber(llm, moduleKey, input) {
  const allowed = Object.hasOwn(contexts, moduleKey) ? contexts[moduleKey] : [];
  const supplied = input?.categories;
  const list = Array.isArray(supplied) ? supplied : [];
  // Every module category is required; "added_parts" is the one optional extra,
  // present only when the product carries manual parts priced outside the
  // calculator, so the explanation can account for them (2026-12-15).
  const valid = allowed.length > 0
    && list.every((category) => typeof category === "string")
    && new Set(list).size === list.length
    && allowed.every((category) => list.includes(category))
    && list.every((category) => allowed.includes(category) || category === "added_parts");
  if (!valid) {
    throw Object.assign(new Error("A supported builder cost breakdown is required."),
      { status: 400, code: "invalid_input" });
  }
  const partsNote = list.includes("added_parts")
    ? " Added parts means manual one-off parts priced outside the calculator, which add to the module cost."
    : "";
  const schema = { type: "object", required: ["explanation"], properties: { explanation: { type: "string" } } };
  const result = await llm(`In one or two plain-language sentences, describe how these possible builder cost categories combine into a builder cost. Some categories may be zero; never say a category is present on this job.${moduleNotes[moduleKey] || ""}${partsNote} Do not calculate, supply amounts, suggest prices, name specific work or assumptions, or describe customer quote pricing.
Builder: ${moduleKey}
Categories: ${list.join(", ")}`, schema, [], false);
  const explanation = typeof result?.explanation === "string" ? result.explanation.trim() : "";
  if (!explanation || explanation.length > 520 || /[\p{N}\p{Sc}]/u.test(explanation)) {
    throw new Error("The explanation did not meet the read-only cost explanation format.");
  }
  return { explanation };
}
