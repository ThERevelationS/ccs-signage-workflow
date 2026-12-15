import { metalStrictNumber } from "../../../metal/metalPricingAvailability.js";

const itemTypes = ["channel_letters", "cabinet_sign", "monument_sign", "pole_sign", "flat_cut_letters", "fabricated_letters", "frame_assembly", "custom_brackets"];
const typeLabels = Object.fromEntries(itemTypes.map((t) => [t, t.replace(/_/g, " ")]));

export const metalQuestionMap = Object.freeze({
  item_type: `Which fabricated structure is this? Supported types: ${itemTypes.map((t) => typeLabels[t]).join(", ")}.`,
  quantity: "How many identical units are needed (positive whole number)?",
  material_length_ft: "Is the linear feet of metal stock explicitly stated? Omit it when unknown — do not estimate stock length.",
});

export function prepareMetalDraft(draft) {
  // The planner sometimes flattens a single fabrication group onto the draft root
  // (observed live 2026-12-14); a root-level item_type with no items array is one group.
  const rows = Array.isArray(draft?.items) ? draft.items
    : draft?.item_type != null ? [draft] : null;
  if (!rows?.length || rows.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 fabrication item groups."] };
  }
  const issues = [];
  const items = [];
  const preview = [];
  for (const [index, row] of rows.entries()) {
    const label = `Fabrication group ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${metalQuestionMap[field]}`);
    const before = issues.length;
    const type = typeof row?.item_type === "string"
      ? itemTypes.find((t) => t === row.item_type.trim().toLowerCase().replace(/[\s-]+/g, "_")) : null;
    const quantity = metalStrictNumber(row?.quantity);
    const lengthPresent = row?.material_length_ft !== undefined && row.material_length_ft !== null && row.material_length_ft !== "";
    const length = metalStrictNumber(row?.material_length_ft);
    if (!type) ask("item_type");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) ask("quantity");
    if (lengthPresent && (length === null || length <= 0 || length > 10000)) ask("material_length_ft");
    if (issues.length !== before) continue;

    const description = typeof row.description === "string" ? row.description.trim().slice(0, 120) : "";
    const item = { item_type: type, description, quantity };
    if (lengthPresent) item.material_length_ft = length;
    items.push(item);
    preview.push({ label, fields: [
      ["Type", typeLabels[type]],
      ...(description ? [["Description", description]] : []),
      ["Quantity", quantity],
      ...(lengthPresent ? [["Stated stock length (ft)", length]] : []),
    ].map(([field, value]) => ({ label: field, value, safeDefault: false })) });
  }
  return {
    issues, preview, edit: issues.length ? null : { items },
    warnings: ["Labor hours, Master Inventory material links, supplies, and pricing remain with the estimator. Items with a stated stock length cannot be saved until a Master Inventory material is linked."],
  };
}

export function canApplyMetalDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft" && project.items?.length === 0;
}
