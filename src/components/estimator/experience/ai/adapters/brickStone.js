import { brickNumber } from "../../../brick/brickPricingAvailability.js";

const geometry = [
  ["bricks_along_length", "Units along length", 6],
  ["bricks_along_width", "Units along width", 9],
  ["courses_high", "Courses high", 5],
  ["layers", "Layers (depth)", 1],
];

export const brickStoneQuestionMap = Object.freeze({
  base_type: "Confirm a single hollow rectangular masonry base. Other shapes and solid bases need manual setup.",
  bricks_along_length: "How many masonry units are specified along the length?",
  bricks_along_width: "How many masonry units are specified along the width?",
  courses_high: "How many courses high is the base?",
  layers: "How many masonry layers deep is the base?",
});

export function prepareBrickStoneDraft(draft) {
  const issues = [];
  const edit = {};
  if (draft?.base_type !== "hollow_rectangular") issues.push(brickStoneQuestionMap.base_type);
  for (const [field] of geometry) {
    const value = brickNumber(draft?.[field]);
    if (!Number.isSafeInteger(value) || value < 1 || value > 10000) issues.push(brickStoneQuestionMap[field]);
    else edit[field] = value;
  }
  return {
    issues,
    edit: issues.length ? null : edit,
    preview: issues.length ? [] : [{
      label: "Hollow rectangular masonry base",
      fields: geometry.map(([field, label]) => ({ label, value: edit[field], safeDefault: false })),
    }],
    warnings: ["Confirm the catalog material, mortar gap, waste, and derived footprint before saving. These counts do not verify structural suitability."],
  };
}

export function canApplyBrickStoneDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft"
    && (project.base_type == null || project.base_type === "hollow_rectangular")
    && geometry.every(([key, , defaultValue]) => project[key] == null || project[key] === defaultValue)
    && ["base_length", "base_width", "base_height", "calculated_bricks", "calculated_surface_area"]
      .every((key) => project[key] == null || project[key] === 0);
}
