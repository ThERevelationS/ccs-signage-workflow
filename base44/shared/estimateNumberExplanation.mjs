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
  if (!Array.isArray(supplied) || supplied.length !== allowed.length || !allowed.length
    || !allowed.every((category) => supplied.includes(category))) {
    throw Object.assign(new Error("A supported builder cost breakdown is required."),
      { status: 400, code: "invalid_input" });
  }
  const schema = { type: "object", required: ["explanation"], properties: { explanation: { type: "string" } } };
  const result = await llm(`In one or two plain-language sentences, describe how these possible builder cost categories combine into a builder cost. Some categories may be zero; never say a category is present on this job.${moduleNotes[moduleKey] || ""} Do not calculate, supply amounts, suggest prices, name specific work or assumptions, or describe customer quote pricing.
Builder: ${moduleKey}
Categories: ${allowed.join(", ")}`, schema, [], false);
  const explanation = typeof result?.explanation === "string" ? result.explanation.trim() : "";
  if (!explanation || explanation.length > 520 || /[\p{N}\p{Sc}]/u.test(explanation)) {
    throw new Error("The explanation did not meet the read-only cost explanation format.");
  }
  return { explanation };
}
