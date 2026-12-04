export const vinylQuestionMap = Object.freeze({
  width_inches: "What is the finished width in inches?",
  height_inches: "What is the finished height in inches?",
  quantity: "How many copies are needed (positive whole number)?",
  bleed_inches: "How much bleed is needed on each side in inches?",
  allow_rotation: "Can the part rotate 90 degrees on the roll?",
});

// The Vinyl nester expands each copy before layout; large runs need manual review.
const MAX_COPIES = 500;
const numeric = (value) => {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return NaN;
  return Number(value);
};

export function prepareVinylDraft(draft) {
  const parts = draft?.parts;
  if (!Array.isArray(parts) || !parts.length || parts.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 finished part sizes for one workflow. Use a separate product for a different material or process."] };
  }
  const issues = [];
  const items = [];
  const preview = [];
  parts.forEach((part, index) => {
    const label = `Part ${index + 1}`;
    const width = numeric(part?.width_inches);
    const height = numeric(part?.height_inches);
    const quantity = numeric(part?.quantity);
    const defaultBleed = part?.bleed_inches == null || part.bleed_inches === "";
    const defaultRotation = part?.allow_rotation == null;
    const bleed = defaultBleed ? 0 : numeric(part.bleed_inches);
    const rotation = defaultRotation ? false : part.allow_rotation;
    const invalid = (key) => issues.push(`${label}: ${vinylQuestionMap[key]}`);
    if (!Number.isFinite(width) || width <= 0 || width > 1200) invalid("width_inches");
    if (!Number.isFinite(height) || height <= 0 || height > 1200) invalid("height_inches");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) invalid("quantity");
    if (!Number.isFinite(bleed) || bleed < 0 || bleed > 12) invalid("bleed_inches");
    if (typeof rotation !== "boolean") invalid("allow_rotation");
    const description = typeof part?.description === "string" ? part.description.trim().slice(0, 120) : "";
    items.push({ description, width_inches: width, height_inches: height, quantity, bleed_inches: bleed, allow_rotation: rotation });
    preview.push({ label, fields: [
      ...(description ? [{ label: "Description", value: description, safeDefault: false }] : []),
      { label: "Finished width (in)", value: width, safeDefault: false },
      { label: "Finished height (in)", value: height, safeDefault: false },
      { label: "Copies", value: quantity, safeDefault: false },
      { label: "Bleed per side (in)", value: bleed, safeDefault: defaultBleed },
      { label: "Allow roll rotation", value: rotation ? "Yes" : "No", safeDefault: defaultRotation },
    ] });
  });
  if (items.reduce((sum, { quantity }) => sum + (Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0), 0) > MAX_COPIES) {
    issues.push(`Enter runs above ${MAX_COPIES} copies manually in the builder.`);
  }
  return {
    edit: issues.length ? null : { items },
    issues,
    preview,
    warnings: ["Parts only. Verify stock, machines, print/cut and finish steps, and any installation work in the builder before saving."],
  };
}

export function canApplyVinylDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft"
    && project.workflows?.length === 1 && !project.workflows[0]?.items?.length
    && !project.items?.length;
}
