import {
  CHANNEL_INTERVIEW_FIELDS,
  channelInterviewIssues,
  channelInterviewToProjectDraft,
  sanitizeChannelInterview,
} from "../../../../channelLetterInstall/channelInterviewModel.js";

export const channelLettersQuestionMap = Object.freeze({
  ...Object.fromEntries(CHANNEL_INTERVIEW_FIELDS.map(({ key, label }) => [key, `Confirm ${label.toLowerCase()}.`])),
  project_scope: "Is the customer supplying the letters and asking for installation only?",
  wall_construction: "Confirm whether the wall is thick or hollow.",
  poor_site_access: "Confirm whether site access is restricted.",
  after_hours: "Confirm whether work must be after hours or on a weekend.",
  parapet_routing: "Confirm there is no parapet work, or that it routes over the roof.",
});

const wallIds = Object.freeze({ eifs: "eifs", brick: "brick", concrete: "poured_concrete", metal_panel: "metal_panel" });
const sizeBands = [[8, "extra_small"], [12, "small"], [24, "medium"], [48, "large"], [60, "extra_large"]];
const sectionLabels = { sign_set: "Letter set", mounting: "Mounting", electrical: "Electrical", site: "Site access" };
const unmappedFields = new Set(["structural_backing", "artwork_ref", "electrical_scope", "site_address"]);
const display = (value) => typeof value === "boolean" ? (value ? "Yes" : "No") : value;

export function prepareChannelLettersDraft(draft) {
  const issues = [];
  if (draft?.project_scope !== "install_only") {
    issues.push("Intake can add installation-only Channel Letters. For supply or fabrication, add the product manually.");
  }
  const interview = draft?.interview;
  const raw = {};
  for (const field of CHANNEL_INTERVIEW_FIELDS) {
    if (!interview || !Object.hasOwn(interview, field.key) || unmappedFields.has(field.key)) continue;
    const value = interview[field.key];
    if (value == null || value === "") continue;
    if (field.kind === "number" || field.kind === "integer") {
      if (typeof value === "number" || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) raw[field.key] = value;
      else issues.push(channelLettersQuestionMap[field.key]);
    } else if (typeof value === "boolean" && field.kind === "boolean") raw[field.key] = value;
    else if (typeof value === "string") raw[field.key] = value.trim().slice(0, 300);
    else issues.push(channelLettersQuestionMap[field.key]);
  }
  // An AI interview can relay a reported condition, but cannot verify it.
  if (raw.electrical_access === "verified") raw.electrical_access = "accessible_unverified";

  const { answers } = sanitizeChannelInterview(raw);
  for (const field of CHANNEL_INTERVIEW_FIELDS) {
    if (!field.required && Object.hasOwn(raw, field.key) && answers[field.key] === null) {
      issues.push(channelLettersQuestionMap[field.key]);
    }
  }
  const interviewIssues = channelInterviewIssues(answers);
  const warnings = interviewIssues.filter(({ kind }) => kind === "unverified_assumption").map(({ message }) => message);
  for (const { kind, field, message } of interviewIssues) {
    if (kind !== "unverified_assumption") issues.push(kind === "missing" ? channelLettersQuestionMap[field] : message);
  }
  if (answers.letter_count === 0) issues.push("Letter count must be positive.");
  if (answers.letter_height_inches === 0) issues.push("Letter height must be positive.");
  if (answers.illumination === "unknown") issues.push(channelLettersQuestionMap.illumination);
  if ((answers.illumination === "unlit" && answers.illumination_powered === true)
    || (answers.illumination && answers.illumination !== "unlit" && answers.illumination_powered === false)) {
    issues.push("Illumination and electrical scope conflict. Confirm whether the letters need power.");
  }
  if (answers.letter_type === "raceway" || answers.letter_type === "capsule_logo_pillbox") {
    issues.push("Raceway-only hardware and capsule/logo installs need manual setup.");
  }
  const expectedMount = {
    channel_flush_mounted: ["flush_mount"],
    channel_halo_lit: ["halo_lit"],
    channel_raceway_mounted: ["raceway"],
    dimensional_letters: ["dimensional_lettering", "dimensional_lettering_with_backer"],
  }[answers.letter_type];
  if (expectedMount && answers.installation_type && !expectedMount.includes(answers.installation_type)) {
    issues.push("Letter type and installation type do not match.");
  }
  if (answers.installation_type === "dimensional_lettering_with_backer" && answers.backer_panel !== true) {
    issues.push(channelLettersQuestionMap.backer_panel);
  }
  if (answers.mounting_substrate && !Object.hasOwn(wallIds, answers.mounting_substrate)) {
    issues.push("Confirm EIFS, brick veneer, solid poured concrete, or metal panel. Other substrates need manual setup.");
  }
  if (answers.electrical_access === "unknown" || answers.electrical_access === "poor") {
    issues.push("Unknown or poor electrical access needs manual setup to review the allowance or severity.");
  }
  if (answers.poor_site_access === true) issues.push("Restricted site access needs manual setup to review severity.");
  for (const key of ["wall_construction", "poor_site_access", "after_hours"]) {
    if (answers[key] === null) issues.push(channelLettersQuestionMap[key]);
  }
  if (!["none", "roof"].includes(answers.parapet_routing)) issues.push(channelLettersQuestionMap.parapet_routing);
  // Use the same size bands as purchase-to-install sync, rather than the blank item's Medium default.
  if (issues.length) return { issues: [...new Set(issues)], warnings, preview: [], edit: null };
  const mapped = channelInterviewToProjectDraft(answers);
  const letterSize = sizeBands.find(([max]) => answers.letter_height_inches <= max)?.[1] || "extra_extra_large";
  const [item] = mapped.items;
  const edit = {
    ...mapped,
    project_scope: "install_only",
    items: [{
      ...item,
      letter_size: letterSize,
      wall_material: wallIds[answers.mounting_substrate],
      parapet: answers.parapet_routing === "roof",
      poor_electrical_access: false,
    }],
  };
  const groups = {
    sign_set: [
      { label: "Scope", value: "Installation only (customer supplies letters)", safeDefault: false },
      { label: "Install size band", value: letterSize.replaceAll("_", " "), safeDefault: false },
    ],
  };
  for (const { key, section, label, kind } of CHANNEL_INTERVIEW_FIELDS) {
    if (answers[key] == null) continue;
    const value = kind === "enum" ? answers[key].replaceAll("_", " ") : display(answers[key]);
    (groups[section] ??= []).push({ label, value, safeDefault: false });
  }
  return {
    issues: [],
    warnings: [...warnings, "The builder calculates standard installation materials from its catalog. Letter purchases are not included."],
    preview: Object.entries(groups).map(([section, fields]) => ({ label: sectionLabels[section], fields })),
    edit,
  };
}
