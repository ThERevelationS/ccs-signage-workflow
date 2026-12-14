import { PAINT_THICKNESSES, paintStrictNumber } from "../../../paint/paintCalc.js";

export const paintingQuestionMap = Object.freeze({
  item_type: "Confirm this is a rectangular panel. Lettering and complex shapes need manual setup.",
  length: "What is the measured panel length in inches?",
  width: "What is the measured panel width in inches?",
  thickness: "What is the measured panel thickness in inches? Use a builder thickness without rounding.",
  quantity: "How many identical panels need painting (positive whole number)?",
  paint_sides: "Are we painting one face plus edges, or both faces plus edges? Other coverage needs manual setup.",
  paint_colors: "What single color will be used? Multicolor or unspecified finishes need manual setup.",
});

export function preparePaintingDraft(draft) {
  if (!Array.isArray(draft?.items) || !draft.items.length || draft.items.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 rectangular panel groups for this product."] };
  }

  const issues = [];
  const items = [];
  const preview = [];
  for (const [index, row] of draft.items.entries()) {
    const label = `Panel group ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${paintingQuestionMap[field]}`);
    const before = issues.length;
    // The planner model may emit length_inches/width_inches; both spellings validate the same way.
    const length = paintStrictNumber(row?.length ?? row?.length_inches);
    const width = paintStrictNumber(row?.width ?? row?.width_inches);
    const quantity = paintStrictNumber(row?.quantity);
    const thickness = typeof row?.thickness === "string" ? row.thickness.trim() : "";
    const sides = row?.paint_sides;
    const colors = row?.paint_colors;
    const color = Array.isArray(colors) && colors.length === 1 && typeof colors[0] === "string" ? colors[0].trim() : "";
    if (row?.item_type !== "panel") ask("item_type");
    if (length === null || length <= 0 || length > 1200) ask("length");
    if (width === null || width <= 0 || width > 1200) ask("width");
    if (!PAINT_THICKNESSES.includes(thickness)) ask("thickness");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) ask("quantity");
    if (sides !== "one_side" && sides !== "both_sides") ask("paint_sides");
    if (!color || color.length > 120 || /^(unknown|unspecified|tbd|not specified|n\/a)$/i.test(color)) ask("paint_colors");
    if (issues.length !== before) continue;

    const description = typeof row.description === "string" ? row.description.trim().slice(0, 120) : "";
    items.push({ item_type: "panel", description, length, width, thickness, quantity, paint_sides: sides, paint_colors: [color] });
    preview.push({ label, fields: [
      ...(description ? [["Description", description]] : []),
      ["Type", "Rectangular panel"],
      ["Length (in)", length],
      ["Width (in)", width],
      ["Thickness (in)", thickness],
      ["Panels", quantity],
      ["Paint coverage", sides === "both_sides" ? "Both faces + edges" : "One face + edges"],
      ["Color", color],
    ].map(([field, value]) => ({ label: field, value, safeDefault: false })) });
  }
  return {
    issues,
    preview,
    edit: issues.length ? null : { items },
    warnings: ["Confirm panel prep, coatings, and any waste or supplies in the Painting builder before saving."],
  };
}

export function canApplyPaintingDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft" && project.items?.length === 0;
}
