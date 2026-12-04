import { ACTIONS_BY_ID, ACTIONS_FOR_SIGN_TYPE, SIGN_TYPES_BY_ID, sizeOptionsFor } from "../../../../signMaintenance/constants.jsx";

export const maintenanceQuestionMap = Object.freeze({
  install_environment: "Is this service indoors or outdoors?",
  sign_type: "What type of sign will be serviced?",
  size: "What is the sign's measured size band?",
  qty: "How many letters, logo elements, or cabinets of this size will be serviced?",
  installation_height_feet: "What is the working height in feet (0 for ground level)?",
  actions: "Confirm cleaning, resealing, or both. Other work needs manual setup.",
  face_sqft: "What is the positive work area in square feet, if measured?",
  linear_feet: "What is the positive work length in feet, if measured?",
});

const routineActions = new Set(["clean", "reseal"]);
const number = (value) => {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return NaN;
  return Number(value);
};

export function prepareMaintenanceDraft(draft) {
  if (!Array.isArray(draft?.items) || !draft.items.length || draft.items.length > 20) {
    return { edit: null, issues: ["Provide 1 to 20 service items for the same indoor or outdoor environment."] };
  }
  const issues = [];
  const environment = draft.install_environment;
  if (environment !== "interior" && environment !== "exterior") issues.push(maintenanceQuestionMap.install_environment);
  const items = [];
  const preview = [];
  for (const [index, row] of draft.items.entries()) {
    const label = `Service item ${index + 1}`;
    const ask = (field) => issues.push(`${label}: ${maintenanceQuestionMap[field]}`);
    const before = issues.length;
    const type = typeof row?.sign_type === "string" && Object.hasOwn(SIGN_TYPES_BY_ID, row.sign_type)
      ? SIGN_TYPES_BY_ID[row.sign_type] : null;
    const size = type && sizeOptionsFor(type.id).find(({ id }) => id === row.size);
    const actions = row?.actions;
    const qty = number(row?.qty);
    const height = number(row?.installation_height_feet);
    if (!type) ask("sign_type");
    if (!size) ask("size");
    if (!Number.isSafeInteger(qty) || qty <= 0) ask("qty");
    if (!Number.isFinite(height) || height < 0) ask("installation_height_feet");
    if (!Array.isArray(actions) || !actions.length || actions.length > routineActions.size
      || actions.some((action) => !routineActions.has(action) || !ACTIONS_FOR_SIGN_TYPE[type?.id]?.includes(action))
      || new Set(actions).size !== actions.length) ask("actions");
    const measurements = {};
    for (const field of ["face_sqft", "linear_feet"]) {
      if (row?.[field] == null || row[field] === "") continue;
      const value = number(row[field]);
      if (!Number.isFinite(value) || value <= 0) ask(field);
      else measurements[field] = value;
    }
    if (issues.length !== before) continue;
    const description = typeof row.description === "string" ? row.description.trim().slice(0, 120) : "";
    items.push({ description, sign_type: type.id, size: size.id, qty, installation_height_feet: height, actions: [...actions], ...measurements });
    preview.push({ label, fields: [
      ...(description ? [["Description", description]] : []),
      ["Service environment", environment],
      ["Sign type", type.label],
      ["Size band", `${size.label} (${size.range})`],
      [type.family === "cabinet" ? "Cabinets / signs" : "Letters / logo elements", qty],
      ["Working height (ft)", height],
      ["Work", actions.map((action) => ACTIONS_BY_ID[action].label).join(", ")],
      ...Object.entries(measurements).map(([key, value]) => [key === "face_sqft" ? "Work area (sq ft)" : "Work length (ft)", value]),
    ].map(([field, value]) => ({ label: field, value, safeDefault: false })) });
  }
  return {
    issues, preview, edit: issues.length ? null : { install_environment: environment, items },
    warnings: ["Review working access, crew, travel, and catalog materials. Add any measurements required by the material rules before saving."],
  };
}

export function canApplyMaintenanceDraft(project, projectId) {
  return !!projectId && project?.id === projectId && project.status === "draft" && project.items?.length === 0;
}
