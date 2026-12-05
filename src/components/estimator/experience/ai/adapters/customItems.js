export const CUSTOM_ITEM_TYPES = ["fabrication", "material", "labor", "equipment", "shipping", "other"];

export const customItemsQuestionMap = Object.freeze({
  description: "What explicitly requested item or service should this line describe?",
  quantity: "How many identical items or services were requested? Provide a positive whole count, not labor hours.",
  item_type: "Which category applies: fabrication, material, labor, equipment, shipping, or other?",
});

export function prepareCustomItemsDraft(draft) {
  if (!Array.isArray(draft?.items) || !draft.items.length || draft.items.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 custom item lines."] };
  }
  const issues = [];
  const items = [];
  const preview = [];
  for (const [index, row] of draft.items.entries()) {
    const label = `Line ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${customItemsQuestionMap[field]}`);
    const before = issues.length;
    const description = typeof row?.description === "string" ? row.description.trim() : "";
    const rawQuantity = row?.quantity;
    const quantity = typeof rawQuantity === "string" && /^\d+$/.test(rawQuantity.trim())
      ? Number(rawQuantity) : rawQuantity;
    const type = row?.item_type;
    if (!description || description.length > 240) ask("description");
    if (!Number.isSafeInteger(quantity) || quantity < 1) ask("quantity");
    if (!CUSTOM_ITEM_TYPES.includes(type)) ask("item_type");
    if (issues.length !== before) continue;

    items.push({ description, quantity, item_type: type, unit: "item" });
    preview.push({ label, fields: [
      { label: "Description", value: description, safeDefault: false },
      { label: "Count", value: quantity, safeDefault: false },
      { label: "Category", value: type, safeDefault: false },
      { label: "Unit", value: "item", safeDefault: true },
    ] });
  }
  return {
    issues, preview, edit: issues.length ? null : { items },
    warnings: ["No costs are transferred. Enter an extended cost for each line in the builder before saving."],
  };
}

export function canApplyCustomItemsDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft"
    && (project.items == null || (Array.isArray(project.items) && !project.items.length))
    && (project.total_cost == null || project.total_cost === 0);
}

export function hasUnpricedCustomItems(items) {
  return items.some(({ item_total_cost: cost }) => !Number.isFinite(cost) || cost < 0);
}
