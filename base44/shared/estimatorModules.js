// estimatorModules — WS-X/X2-01a additive shared module registry.
// Pure data + pure functions: zero imports, zero I/O, safe for the Vite
// frontend, Node tests, and the Base44 functions runtime.
//
// ============================================================================
// Inventory behind this registry (2026-12-02)
// ============================================================================
//
// Live stored-data scan (read-only, production; legacy imports included):
//
//   surface                         result
//   ------------------------------  -----------------------------------------
//   AllInOneEstimate                10,290 rows / 26,857 line_items
//   line_items[].module_key         <missing>: 26,853; foundation: 2 active;
//                                   vinyl: 1 active + 1 deleted
//   line_items[].module             absent on all 26,857 lines
//   line_items[].product_type       absent on all 26,857 lines
//   line_items[].builder_type       absent on all 26,857 lines
//   BuilderProduct                  5 rows: foundation x2, vinyl x2,
//                                   module_key missing x1
//   WorkOrder                       3,213 rows; every products[] array empty.
//                                   module_key/module/product_type/builder_type
//                                   have no stored product values. Legacy
//                                   product_1..product_6, production_type,
//                                   order_type and type are also empty;
//                                   project_type is "Signage" once and is not
//                                   an estimator module key.
//   QuickProduct                    0 rows
//   ProjectTemplate                 0 rows
//   EstimateClipboardItem           0 rows
//   CustomerSummary                 5 rows; linked_projects[].module values:
//                                   channel_letter_installation x3,
//                                   foundation x2, cnc x1
//   module project rows             FoundationProject 34,
//                                   ChannelLetterInstallation 2, VinylProject 2,
//                                   CNCProject 1, LaserProject 4, MetalProject 2,
//                                   BrickStoneProject 0, MaintenanceProject 0,
//                                   Project (painting) 12, CustomItemsProject 0
//
// Interpretation: almost every historical estimate line predates module_key,
// so the live scan cannot establish a majority spelling for most modules. The
// canonical keys below therefore follow the current project-backed write paths
// (the builder pages and moduleRegistry), while legacy/parallel vocabularies
// are retained as aliases. No canonical key was chosen from a UI-only registry
// when it conflicted with stored line/product data.
//
// lineModuleValues below are compatibility values that estimate-line writers
// use today, not a recommendation. For eight modules no live row exists yet,
// but their current builder save path writes the canonical value into
// line_items[].module_key. `custom` is included for custom_items because the
// Blank/Custom Product, kit, CSV/import and template fallback paths write
// module_key:"custom" on estimate lines. Those lines are parts-driven and do
// NOT have a CustomItemsProject; resolving them to custom_items is only a
// consolidation convenience for reporting/AI scope, not proof that the two
// custom product implementations are identical. X2-01b must decide that
// semantic migration explicitly.
//
// Current canonical write-path inventory:
//
//   key            line write path / registration
//   -------------  ------------------------------------------------------------
//   foundation     src/pages/FoundationEstimator.jsx:112,1208
//   channel_letters src/pages/ChannelLetterEstimator.jsx:90,632,1263
//   vinyl          src/pages/VinylEstimator.jsx:55,437,924
//   cnc            src/pages/CNCEstimator.jsx:64,380,1601
//   laser          src/pages/LaserEstimator.jsx:75,449,2005
//   metal          src/pages/MetalEstimator.jsx:53,306,1504
//   brick_stone    src/pages/BrickStoneEstimator.jsx:22,231,462
//   maintenance    src/pages/MaintenanceEstimator.jsx:70,296,729
//   painting       src/pages/PaintingEstimator.jsx:53,285,661
//   custom_items   src/pages/CustomItemsEstimator.jsx:20
//   custom         src/pages/EstimateDetail.jsx:640;
//                   src/components/estimator/products/blankProductService.js:204;
//                   src/components/estimator/products/kitService.js:63;
//                   src/components/estimator/importEstimates.js:181,238,433
//
// Registry/drift inventory:
//
//   file / registry                         keys or spelling inventory
//   --------------------------------------  ----------------------------------
//   src/components/estimator/moduleRegistry.js:3-14
//     foundation, channel_letters, vinyl, cnc, laser, metal, brick_stone,
//     maintenance, painting, custom_items (10 project-backed modules)
//   src/components/estimator/aio/InlineProductEditor.jsx:17-28
//     same 10 keys, mapped to the embedded builder pages
//   src/components/estimator/aio/AddProductGrid.jsx:18,27-100
//     consumes moduleRegistry; META covers nine keys and has no custom_items
//     meta row (default tile rendering is used); Blank/Custom is separate
//   src/components/estimator/estimatorModuleKeys.js:14-23,141-152
//     foundation, channel_letters, maintenance, painting, laser, cnc, neon,
//     vinyl. Missing metal/brick_stone/custom_items; `neon` is phantom.
//   base44/shared/estimatorAiModelPolicy.js:4-6
//     foundation, channel_letters, maintenance, painting, laser, cnc, metal,
//     vinyl. Missing brick_stone/custom_items.
//   base44/shared/estimatorDesignActionWire.ts:46-63
//     foundation, brick_stone, channel, cabinet, monument, pylon, custom.
//     `channel` is drift for channel_letters; cabinet/monument/pylon are
//     phantom module keys (sign types, not estimator builders).
//   base44/functions/ensureNewEstimate/entry.ts:92-104
//     canonical 10 plus sign_hardware and digital_print, neither of which has
//     a builder page/entity in this app; both are phantom copy-registry keys.
//   base44/entities/DefaultModuleSettings.jsonc and ModuleStatus.jsonc
//     painting, laser, cnc, metal_fabrication, channel_letter_installation,
//     foundation, brick_stone, sign_maintenance, vinyl_estimator
//   base44/entities/CustomerSummary.jsonc linked_projects[].module enum;
//   base44/functions/ensureCustomerSummary/entry.ts:5-15;
//   src/components/markup/projectCategorizer.jsx:261-269
//     legacy parallel vocabulary: channel_letter_installation, foundation,
//     brick_stone, paint, laser, cnc, metal_fabrication, vinyl/sign maintenance
//     variants (vinyl_estimator/sign_maintenance; projectCategorizer also has
//     maintenance rather than sign_maintenance)
//   base44/shared/foundationPricingWire.ts:252-254
//     foundation, foundation_project, concrete, masonry,
//     concrete_masonry_poles, poles
//   base44/shared/channelPricingWire.ts:175-177
//     channel_letters, channel_letter, channel_letter_installation
//   base44/shared/brickPricingWire.ts:194-196
//     brick_stone, brick, brickstone, brick_stone_project, masonry
//   base44/shared/maintenancePricingWire.ts:196-199
//     maintenance, sign_maintenance, maintenance_project,
//     sign_maintenance_project, service, maintenance_service
//   base44/functions/queueFeed/entry.ts:90-132,231-235 and
//   base44/shared/queueFeedModel.mjs:237-249
//     transport/project module_key but do not validate spelling; WO fallback
//     fields are project_type, order_type, module, type.
//   src/components/estimator/workOrderConversion.js:142-153
//     WO products carry module_key from the estimate line; product_type is the
//     separate production taxonomy (line.production_product_type), never a
//     builder/module fallback.
//
// Non-module lookalikes:
//   - dimensional_letters/dimensional are letter_type/sign-type values inside
//     the channel-letter and maintenance builders, not standalone builders.
//     There is no DimensionalLetterEstimator page.
//   - cabinet, monument and pylon are sign types / foundation or maintenance
//     concepts, not estimator builder modules.
//   - neon, sign_hardware and digital_print appear in stale registries but have
//     no current builder page, project entity, or stored estimator line values.
//   - masonry appears in both foundationPricingWire and brickPricingWire. It is
//     genuinely ambiguous, so it is deliberately NOT an alias here and resolves
//     to null rather than guessing.
//   - permitting is already an operational status/stage word elsewhere, but it
//     is not an estimator line module yet. X3 defines the new product as key
//     `permitting`, label "Permits & Fees", entity PermitFeeProject and page
//     PermittingEstimator.
//
// Canonical-key decisions:
//   foundation, vinyl, cnc and laser are uncontested current/legacy spellings.
//   channel_letters wins for estimate lines because the current builder writes
//   it and no stored estimate line uses channel/channel_letter_installation;
//   channel_letter_installation only appears in CustomerSummary/legacy maps.
//   metal, brick_stone, maintenance and painting follow current line writes;
//   metal_fabrication/sign_maintenance/paint are legacy parallel vocabulary.
//   custom_items remains the project-backed builder key because that is the
//   only custom module with a projectEntity/builderPath. `custom` is a real
//   line value for non-project blank/imported products and is preserved as a
//   compatibility value/alias.
// ============================================================================

const freezeModule = ({
  key,
  label,
  builderPath,
  projectEntity,
  lineModuleValues,
  aliases,
}) => Object.freeze({
  key,
  label,
  builderPath,
  projectEntity,
  lineModuleValues: Object.freeze([...lineModuleValues]),
  aliases: Object.freeze([...aliases]),
});

export const ESTIMATOR_MODULES = Object.freeze([
  freezeModule({
    key: "foundation",
    label: "Concrete | Masonry | Poles",
    builderPath: "/FoundationEstimator",
    projectEntity: "FoundationProject",
    lineModuleValues: ["foundation"],
    aliases: ["foundation_project", "concrete", "concrete_masonry_poles", "poles"],
  }),
  freezeModule({
    key: "channel_letters",
    label: "Channel & Dimensional Letters",
    builderPath: "/ChannelLetterEstimator",
    projectEntity: "ChannelLetterInstallation",
    lineModuleValues: ["channel_letters"],
    aliases: ["channel", "channel_letter", "channel_letter_installation"],
  }),
  freezeModule({
    key: "vinyl",
    label: "Vinyl & Graphics",
    builderPath: "/VinylEstimator",
    projectEntity: "VinylProject",
    lineModuleValues: ["vinyl"],
    aliases: ["vinyl_estimator"],
  }),
  freezeModule({
    key: "cnc",
    label: "CNC Router",
    builderPath: "/CNCEstimator",
    projectEntity: "CNCProject",
    lineModuleValues: ["cnc"],
    aliases: [],
  }),
  freezeModule({
    key: "laser",
    label: "Laser",
    builderPath: "/LaserEstimator",
    projectEntity: "LaserProject",
    lineModuleValues: ["laser"],
    aliases: [],
  }),
  freezeModule({
    key: "metal",
    label: "Metal Fabrication",
    builderPath: "/MetalEstimator",
    projectEntity: "MetalProject",
    lineModuleValues: ["metal"],
    aliases: ["metal_fabrication"],
  }),
  freezeModule({
    key: "brick_stone",
    label: "Brick & Stone",
    builderPath: "/BrickStoneEstimator",
    projectEntity: "BrickStoneProject",
    lineModuleValues: ["brick_stone"],
    aliases: ["brick", "brickstone", "brick_stone_project"],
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
      "maintenance_service",
    ],
  }),
  freezeModule({
    key: "painting",
    label: "Painting",
    builderPath: "/PaintingEstimator",
    projectEntity: "Project",
    lineModuleValues: ["painting"],
    aliases: ["paint"],
  }),
  freezeModule({
    key: "custom_items",
    label: "Custom line items",
    builderPath: "/CustomItemsEstimator",
    projectEntity: "CustomItemsProject",
    lineModuleValues: ["custom_items", "custom"],
    aliases: ["custom"],
  }),
]);

// X3's Permitting product is intentionally separate from the ten existing
// project-backed modules in this additive unit. The entity/page are forward
// references for the X3 implementation; this record does not create them.
export const PERMITTING_MODULE = Object.freeze({
  key: "permitting",
  label: "Permits & Fees",
  builderPath: "/PermittingEstimator",
  projectEntity: "PermitFeeProject",
  lineModuleValues: Object.freeze(["permitting"]),
  aliases: Object.freeze([]),
});

export const MODULE_KEYS = Object.freeze(ESTIMATOR_MODULES.map((m) => m.key));

const normalizeModuleInput = (input) => {
  if (typeof input !== "string") return "";
  return input.trim().toLowerCase().replace(/[\s-]+/g, "_");
};

const buildLookup = () => {
  const lookup = new Map();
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

const MODULE_LOOKUP = buildLookup();

// Resolve a canonical key, current line value, or documented legacy/drift
// spelling to its canonical module key. Unknown, phantom, non-string, empty,
// and deliberately ambiguous inputs return null.
export function canonicalModuleKey(input) {
  return MODULE_LOOKUP.get(normalizeModuleInput(input)) || null;
}

// True when input resolves to any estimator module, including the separate
// forward-registered permitting product. Use MODULE_KEYS when the caller means
// only the ten existing project-backed builders.
export function isEstimatorModule(input) {
  return canonicalModuleKey(input) !== null;
}
