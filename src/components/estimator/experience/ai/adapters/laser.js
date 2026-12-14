import { laserStrictNumber } from "../../../laser/laserPricingAvailability.js";

const materials = ["Acrylic", "Wood", "Leather"];
const thicknesses = new Set(["1/16", "1/8", "3/16", "1/4", "3/8", "1/2", "3/4"]);

export const laserQuestionMap = Object.freeze({
  item_type: "Confirm a rectangular perimeter cut only. Engraving, lettering and internal cuts need manual setup.",
  length: "What is the finished length in inches?",
  width: "What is the finished width in inches?",
  quantity: "How many identical panels are needed (positive whole number)?",
  material_type: "Which specified material does the job use: acrylic, wood, or leather?",
  material_thickness: "What is the exact stock thickness from the builder's inch options?",
});

export function prepareLaserDraft(draft) {
  if (!Array.isArray(draft?.items) || !draft.items.length || draft.items.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 rectangular panel groups."] };
  }
  const issues = [];
  const items = [];
  const preview = [];
  for (const [index, row] of draft.items.entries()) {
    const label = `Panel group ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${laserQuestionMap[field]}`);
    const before = issues.length;
    // The planner model may emit length_inches/width_inches; both spellings validate the same way.
    const length = laserStrictNumber(row?.length ?? row?.length_inches);
    const width = laserStrictNumber(row?.width ?? row?.width_inches);
    const quantity = laserStrictNumber(row?.quantity);
    const material = typeof row?.material_type === "string"
      ? materials.find((name) => name.toLowerCase() === row.material_type.trim().toLowerCase()) : null;
    const thickness = typeof row?.material_thickness === "string" ? row.material_thickness.trim() : "";
    if (row?.item_type !== "panel" || row.perimeter_only !== true) ask("item_type");
    if (length === null || length <= 0 || length > 1200) ask("length");
    if (width === null || width <= 0 || width > 1200) ask("width");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) ask("quantity");
    if (!material) ask("material_type");
    if (!thicknesses.has(thickness)) ask("material_thickness");
    if (issues.length !== before) continue;

    const description = typeof row.description === "string" ? row.description.trim().slice(0, 120) : "";
    items.push({ item_type: "panel", description, length, width, quantity, material_type: material, material_thickness: thickness });
    preview.push({ label, fields: [
      ...(description ? [["Description", description]] : []),
      ["Operation", "Laser perimeter cut only"],
      ["Length (in)", length], ["Width (in)", width], ["Panels", quantity],
      ["Material", material], ["Thickness (in)", thickness],
    ].map(([field, value]) => ({ label: field, value, safeDefault: false })) });
  }
  return {
    issues, preview, edit: issues.length ? null : { items },
    warnings: ["The builder derives estimate values from shop settings. Verify actual stock compatibility, machine fit, and setup before saving. This draft is not a toolpath."],
  };
}

export function canApplyLaserDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft" && project.items?.length === 0;
}
