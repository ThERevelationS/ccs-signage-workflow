import { cncStrictNumber } from "../../../cnc/cncPricingAvailability.js";

const materials = ["Acrylic", "Wood", "MDF", "Plywood", "PVC", "HDPE", "Aluminum", "Corian"];
const thicknesses = new Set(["1/16", "1/8", "3/16", "1/4", "3/8", "1/2", "5/8", "3/4", "7/8", "1", "1-1/4", "1-1/2", "2", "2-1/2", "3", "3-1/2", "4"]);

export const cncQuestionMap = Object.freeze({
  item_type: "Confirm this is a rectangular perimeter cut only. Internal cuts, lettering and carving need manual setup.",
  length: "What is the finished length in inches?",
  width: "What is the finished width in inches?",
  quantity: "How many identical panels need cutting (positive whole number)?",
  material_type: "Which supported CNC material is specified?",
  material_thickness: "What is the exact material thickness from the builder's inch options?",
});

export function prepareCncDraft(draft) {
  if (!Array.isArray(draft?.items) || !draft.items.length || draft.items.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 rectangular panel groups."] };
  }
  const issues = [];
  const items = [];
  const preview = [];
  for (const [index, row] of draft.items.entries()) {
    const label = `Panel group ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${cncQuestionMap[field]}`);
    const before = issues.length;
    // The planner model may emit length_inches/width_inches (the foundation and vinyl
    // convention); both spellings are accepted and validated the same way.
    const length = cncStrictNumber(row?.length ?? row?.length_inches);
    const width = cncStrictNumber(row?.width ?? row?.width_inches);
    const quantity = cncStrictNumber(row?.quantity);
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
      ["Operation", "Rectangular perimeter cut only"],
      ["Length (in)", length], ["Width (in)", width], ["Panels", quantity],
      ["Material", material], ["Thickness (in)", thickness],
    ].map(([field, value]) => ({ label: field, value, safeDefault: false })) });
  }
  return {
    issues, preview, edit: issues.length ? null : { items },
    warnings: ["Set a cut speed and review tooling and workholding in the CNC builder before saving. This draft does not produce machine instructions."],
  };
}

export function canApplyCncDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft" && project.items?.length === 0;
}
