import { validateFoundationProposal } from "../../../foundation/foundationModuleProposal.js";

export const foundationQuestionMap = Object.freeze({
  foundation_type: "Specify a Spread Footing or Pillar / Caisson. Other types must be entered manually.",
  depth_inches: "What depth is specified (inches)?",
  length_inches: "What length is specified (inches)?",
  width_inches: "What width is specified (inches)?",
  diameter: "What diameter is specified (inches)?",
  height_inches: "What pole height is specified (inches)?",
});

const dimensions = Object.freeze({
  spread_foot: ["length_inches", "width_inches", "depth_inches"],
  pillar: ["diameter", "depth_inches"],
});
const names = {
  foundation_type: "Type", quantity: "Quantity", length_inches: "Length (in)",
  width_inches: "Width (in)", depth_inches: "Depth (in)", diameter: "Diameter (in)",
  height_inches: "Height (in)", mounts_to: "Mounts to foundation",
};
const positive = (value) => {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const positiveInt = (value) => Number.isSafeInteger(positive(value)) ? Number(value) : null;

export function prepareFoundationDraft(draft) {
  const issues = [];
  const preview = [];
  const foundations = [];
  const poles = [];
  const show = (label, row, defaults = []) => preview.push({
    label,
    fields: Object.entries(row).map(([key, value]) => ({
      label: names[key], value: key === "foundation_type" ? value.replaceAll("_", " ") : value,
      safeDefault: defaults.includes(key),
    })),
  });
  const items = Array.isArray(draft?.items) ? draft.items : [];
  const proposedPoles = Array.isArray(draft?.poles) ? draft.poles : [];
  if (items.length > 20 || proposedPoles.length > 20) return { issues: ["The draft has too many foundation or pole rows to review at once."] };

  items.forEach((source, index) => {
    const label = `Foundation ${index + 1}`;
    const type = source?.foundation_type;
    if (typeof type !== "string" || !Object.hasOwn(dimensions, type)) {
      issues.push(`${label}: ${foundationQuestionMap.foundation_type}`);
      return;
    }
    const defaults = source.quantity == null || source.quantity === "" ? ["quantity"] : [];
    const row = { foundation_type: type, quantity: defaults.length ? 1 : positiveInt(source.quantity) };
    if (row.quantity === null) issues.push(`${label}: Quantity must be a positive whole number.`);
    for (const key of dimensions[type]) {
      const value = positive(source[key]);
      if (value === null) issues.push(`${label}: ${foundationQuestionMap[key]}`);
      else row[key] = value;
    }
    foundations.push(row);
    show(label, row, defaults);
  });
  proposedPoles.forEach((source, index) => {
    const label = `Pole ${index + 1}`;
    const height = positive(source?.height_inches);
    if (height === null) {
      issues.push(`${label}: ${foundationQuestionMap.height_inches}`);
      return;
    }
    const row = { height_inches: height };
    if (source.mounts_to != null && source.mounts_to !== "") {
      const position = positiveInt(source.mounts_to);
      if (position === null || position > items.length) issues.push(`${label}: Select an existing foundation in this draft.`);
      else row.mounts_to = position;
    }
    poles.push(row);
    show(label, row);
  });

  if (!issues.length) {
    const validation = validateFoundationProposal({ module_key: "foundation", schema_version: 1, items: foundations, poles });
    issues.push(...validation.issues.map(({ message }) => message));
  }
  return { issues, preview, edit: issues.length ? null : { foundations, poles } };
}
