// base44/shared/estimatorModules.js
var freezeModule = ({
  key,
  label,
  builderPath,
  projectEntity,
  lineModuleValues,
  aliases
}) => Object.freeze({
  key,
  label,
  builderPath,
  projectEntity,
  lineModuleValues: Object.freeze([...lineModuleValues]),
  aliases: Object.freeze([...aliases])
});
var ESTIMATOR_MODULES = Object.freeze([
  freezeModule({
    key: "foundation",
    label: "Concrete | Masonry | Poles",
    builderPath: "/FoundationEstimator",
    projectEntity: "FoundationProject",
    lineModuleValues: ["foundation"],
    aliases: ["foundation_project", "concrete", "concrete_masonry_poles", "poles"]
  }),
  freezeModule({
    key: "channel_letters",
    label: "Channel & Dimensional Letters",
    builderPath: "/ChannelLetterEstimator",
    projectEntity: "ChannelLetterInstallation",
    lineModuleValues: ["channel_letters"],
    aliases: ["channel", "channel_letter", "channel_letter_installation"]
  }),
  freezeModule({
    key: "vinyl",
    label: "Vinyl & Graphics",
    builderPath: "/VinylEstimator",
    projectEntity: "VinylProject",
    lineModuleValues: ["vinyl"],
    aliases: ["vinyl_estimator"]
  }),
  freezeModule({
    key: "cnc",
    label: "CNC Router",
    builderPath: "/CNCEstimator",
    projectEntity: "CNCProject",
    lineModuleValues: ["cnc"],
    aliases: []
  }),
  freezeModule({
    key: "laser",
    label: "Laser",
    builderPath: "/LaserEstimator",
    projectEntity: "LaserProject",
    lineModuleValues: ["laser"],
    aliases: []
  }),
  freezeModule({
    key: "metal",
    label: "Metal Fabrication",
    builderPath: "/MetalEstimator",
    projectEntity: "MetalProject",
    lineModuleValues: ["metal"],
    aliases: ["metal_fabrication"]
  }),
  freezeModule({
    key: "brick_stone",
    label: "Brick & Stone",
    builderPath: "/BrickStoneEstimator",
    projectEntity: "BrickStoneProject",
    lineModuleValues: ["brick_stone"],
    aliases: ["brick", "brickstone", "brick_stone_project"]
  }),
  freezeModule({
    key: "maintenance",
    label: "Sign Maintenance",
    builderPath: "/MaintenanceEstimator",
    projectEntity: "MaintenanceProject",
    lineModuleValues: ["maintenance"],
    aliases: [
      "sign_maintenance",
      "maintenance_project",
      "sign_maintenance_project",
      "service",
      "maintenance_service"
    ]
  }),
  freezeModule({
    key: "painting",
    label: "Painting",
    builderPath: "/PaintingEstimator",
    projectEntity: "Project",
    lineModuleValues: ["painting"],
    aliases: ["paint"]
  }),
  freezeModule({
    key: "custom_items",
    label: "Custom line items",
    builderPath: "/CustomItemsEstimator",
    projectEntity: "CustomItemsProject",
    lineModuleValues: ["custom_items", "custom"],
    aliases: ["custom"]
  })
]);
var PERMITTING_MODULE = Object.freeze({
  key: "permitting",
  label: "Permits & Fees",
  builderPath: "/PermittingEstimator",
  projectEntity: "PermitFeeProject",
  lineModuleValues: Object.freeze(["permitting"]),
  aliases: Object.freeze([])
});
var MODULE_KEYS = Object.freeze(ESTIMATOR_MODULES.map((m) => m.key));
var KNOWN_ESTIMATOR_MODULE_KEYS = Object.freeze([...MODULE_KEYS, PERMITTING_MODULE.key]);
var normalizeModuleInput = (input) => {
  if (typeof input !== "string") return "";
  return input.trim().toLowerCase().replace(/[\s-]+/g, "_");
};
var buildLookup = () => {
  const lookup = /* @__PURE__ */ new Map();
  const add = (value, canonical) => {
    const normalized = normalizeModuleInput(value);
    if (!normalized) return;
    if (!lookup.has(normalized)) lookup.set(normalized, canonical);
  };
  for (const mod of [...ESTIMATOR_MODULES, PERMITTING_MODULE]) {
    add(mod.key, mod.key);
    for (const value of mod.lineModuleValues) add(value, mod.key);
    for (const value of mod.aliases) add(value, mod.key);
  }
  return lookup;
};
var MODULE_LOOKUP = buildLookup();

// base44/shared/estimatorAiModelPolicy.js
var ESTIMATOR_AI_MODEL = "gpt_6_2_sol";

// src/components/estimator/foundation/foundationAiReview.js
var FOUNDATION_AI_REVIEW_POLICY = "foundation-preliminary-review.v1";
var record = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function scalar(value, label) {
  if (value === null || value === void 0) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && value.length <= 2e3) return value;
  throw new Error(`${label} cannot be included in a preliminary AI review. Correct the input before retrying.`);
}
function collection(value, label, maximum = 100) {
  if (value === null || value === void 0) return [];
  if (!Array.isArray(value) || value.length > maximum || value.some((item) => !record(item))) {
    throw new Error(`${label} must contain at most ${maximum} valid records for a preliminary AI review.`);
  }
  return value;
}
function select(value, fields, label) {
  if (value === null || value === void 0) return null;
  if (!record(value)) throw new Error(`${label} is malformed; correct it before requesting AI review.`);
  return Object.fromEntries(fields.map((field) => [field, scalar(value[field], label)]));
}
function activeDesign(raw) {
  if (raw === null || raw === void 0) return null;
  if (!record(raw)) throw new Error("The active reinforcement design is malformed; correct it before requesting AI review.");
  const spread = raw.spread, pillar = raw.pillar;
  if (spread != null && !record(spread) || pillar != null && !record(pillar)) {
    throw new Error("The active reinforcement sections are malformed; correct them before requesting AI review.");
  }
  return {
    ...select(raw, ["version", "bar_diameter_inches"], "Reinforcement design"),
    cover_inches: select(raw.cover_inches, ["side", "top", "bottom"], "Concrete cover"),
    supports: select(raw.supports, ["mode", "reason"], "Reinforcement supports"),
    spread: {
      mats: spread?.mats == null ? null : collection(spread.mats, "Reinforcement mats", 256).map((mat) => select(
        mat,
        ["id", "bearing_elevation_inches", "max_spacing_x_inches", "max_spacing_z_inches"],
        "Reinforcement mat"
      )),
      inter_mat_ties: spread?.inter_mat_ties == null ? null : collection(spread.inter_mat_ties, "Inter-mat ties", 2048).map((tie) => select(
        tie,
        ["id", "from_mat_id", "to_mat_id", "x_inches", "z_inches", "cut_length_inches"],
        "Inter-mat tie"
      ))
    },
    pillar: {
      hoops: pillar?.hoops == null ? null : collection(pillar.hoops, "Pillar hoops", 256).map((hoop) => select(
        hoop,
        ["id", "center_y_inches", "centerline_diameter_inches", "cut_allowance_inches"],
        "Pillar hoop"
      )),
      longitudinal: select(
        pillar?.longitudinal,
        ["count", "radius_inches", "bottom_end_inches", "top_end_inches"],
        "Pillar longitudinal bars"
      )
    }
  };
}
function prepareFoundationAiReview(project) {
  if (!record(project)) throw new Error("Foundation design is unavailable for review.");
  const items = collection(project.items, "Foundations"), poles = collection(project.poles, "Poles");
  if (!items.length && !poles.length) throw new Error("Add a foundation or pole before requesting an AI review.");
  const input = {
    units: "Dimensions are provided in inches; missing values are unknown.",
    foundations: items.map((item, index) => {
      const selected = {
        number: index + 1,
        type: scalar(item.foundation_type, "Foundation type"),
        quantity: scalar(item.quantity, "Foundation quantity"),
        length_inches: scalar(item.length_inches, "Foundation length"),
        width_inches: scalar(item.width_inches, "Foundation width"),
        diameter_inches: scalar(item.diameter, "Foundation diameter"),
        depth_inches: scalar(item.depth_inches, "Foundation depth"),
        grade_offset_inches: scalar(item.grade_offset_inches, "Foundation grade"),
        include_rebar: scalar(item.include_rebar, "Reinforcement selection"),
        rebar_size_label: scalar(item.rebar_size, "Reinforcement size label"),
        reinforcement_calculation_version: scalar(item.reinforcement_calculation_version, "Reinforcement version"),
        attached_pole_height_inches: scalar(item.pole_total_height_inches, "Attached pole height")
      };
      if (item.reinforcement_calculation_version === 2) {
        selected.reinforcement_design = activeDesign(item.reinforcement_design);
      }
      return selected;
    }),
    poles: poles.map((pole, index) => ({
      number: index + 1,
      height_inches: scalar(pole.height_inches, "Pole height"),
      sign_count: Array.isArray(pole.signs) ? pole.signs.length : null
    })),
    concrete_mix_label: scalar(project.project_concrete_type, "Concrete mix"),
    // O-079 -- operator-supplied reference photos, treated as context only;
    // the model never derives engineering truth from an image URL.
    reference_photos: (Array.isArray(project.reference_photos) ? project.reference_photos : []).map((p, i) => ({ number: i + 1, url: scalar(typeof p === "string" ? p : p?.url, `Photo ${i + 1}`), caption: scalar(p?.caption, `Photo ${i + 1} caption`) })),
    information_not_verified: [
      "Site-specific wind criteria, exposure, code jurisdiction and design standard",
      "Soil bearing, lateral resistance, groundwater and frost depth",
      "Sign area, weight, eccentricity and pole/connection capacities",
      "Engineering-reviewed loading, overturning, embedment and reinforcement/support detailing"
    ]
  };
  const context = JSON.stringify(input);
  if (context.length > 64e3) throw new Error("This design is too large for the preliminary AI review. Review smaller sections with a qualified engineer.");
  const key = JSON.stringify({
    id: scalar(project.id, "Project identity"),
    updated_date: scalar(project.updated_date, "Project version"),
    input
  });
  return {
    key,
    context: input
  };
}
function foundationAiReviewPatch(response, { sourceKey, generatedAt } = {}) {
  if (!record(response) || Object.keys(response).some((key) => !["recommendation_markdown", "information_gaps"].includes(key))) {
    throw new Error("The AI returned unexpected fields. No review or estimate changes were applied.");
  }
  const markdown = response.recommendation_markdown;
  const gaps = response.information_gaps;
  if (typeof markdown !== "string" || !markdown.trim() || markdown.length > 6e3 || !Array.isArray(gaps) || gaps.length > 12 || gaps.some((value) => typeof value !== "string" || !value.trim() || value.length > 240) || typeof sourceKey !== "string" || !sourceKey || typeof generatedAt !== "string" || !Number.isFinite(Date.parse(generatedAt))) {
    throw new Error("The AI review response could not be verified. No review or estimate changes were applied.");
  }
  return {
    ai_engineering_recommendation: markdown,
    ai_engineering_data: {
      review_status: "preliminary_only",
      engineering_approved: false,
      information_gaps: [...gaps],
      model: ESTIMATOR_AI_MODEL,
      policy_version: FOUNDATION_AI_REVIEW_POLICY,
      source_key: sourceKey,
      generated_at: generatedAt
    }
  };
}
export {
  FOUNDATION_AI_REVIEW_POLICY,
  foundationAiReviewPatch,
  prepareFoundationAiReview
};
