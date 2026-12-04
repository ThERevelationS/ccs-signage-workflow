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

// src/components/estimator/moduleRegistry.js
var ESTIMATOR_MODULES2 = ESTIMATOR_MODULES.map(({ key, label, projectEntity, builderPath }) => ({
  key,
  label,
  entity: projectEntity,
  page: builderPath.slice(1)
}));

// src/components/estimator/navConfig.js
var ESTIMATOR_TABS = [
  {
    label: "Home",
    to: "/SalesHome",
    items: [
      { label: "My work", to: "/SalesHome" },
      { label: "Notifications & Activity", to: "/SalesHome" }
    ]
  },
  {
    label: "Estimates",
    to: "/EstimatorQueues",
    items: [
      { label: "New Estimate", to: "/NewAllInOneEstimate" },
      { label: "All Estimates", to: "/EstimatorQueues" },
      { label: "In Draft", to: "/EstimatorQueues?status=draft" },
      { label: "Awaiting Approval", to: "/EstimatorQueues?status=sent" },
      { label: "Approved", to: "/EstimatorQueues?status=approved" },
      { label: "Archived", to: "/EstimatorQueues?status=archived" },
      { label: "Cancelled", to: "/EstimatorQueues?status=cancelled" },
      { label: "Sync Issues", to: "/EstimatorQueues?status=sync_issues" },
      { label: "Card view", to: "/Estimator" },
      { label: "Quick Price", to: "/QuickPrice" },
      { label: "QUICK ESTIMATORS", header: true },
      ...ESTIMATOR_MODULES2.map((m) => ({
        label: m.label,
        to: `/QuickPrice?module=${m.key}`
      }))
    ]
  },
  {
    label: "Customers",
    to: "/EstimatorCustomers",
    items: [
      { label: "All Customers", to: "/EstimatorCustomers" },
      { label: "CRM Events", to: "/CrmEvents" },
      { label: "Statements", to: "/CustomerStatements" },
      { label: "Follow-ups", to: "/CommsFollowups" },
      { label: "Active", to: "/EstimatorCustomers?status=active" },
      { label: "Prospects", to: "/EstimatorCustomers?status=prospect" },
      { label: "Inactive", to: "/EstimatorCustomers?status=inactive" }
    ]
  },
  {
    label: "Products & Parts",
    to: "/EstimatorProducts",
    items: [
      { label: "Product Library", to: "/EstimatorProducts" },
      { label: "Quick Products", to: "/EstimatorProducts?view=quick" },
      { label: "PRODUCT BUILDERS", header: true },
      ...ESTIMATOR_MODULES2.map((m) => ({
        label: m.label,
        to: `/EstimatorProducts?module=${m.key}`
      })),
      { label: "PARTS", header: true },
      { label: "Part Library", to: "/EstimatorParts" }
    ]
  }
];
var ESTIMATOR_RIGHT_TABS = [
  {
    label: "Tools",
    to: "/EstimatorTools",
    items: [
      { label: "Tools Home", to: "/EstimatorTools" },
      { label: "Walk-in Sale", to: "/WalkIn" },
      { label: "Sales Pipeline", to: "/SalesPipeline" },
      { label: "Main Workflow", to: "/MainWorkflow" },
      { label: "Reports", to: "/FeatureReports" },
      { label: "WORK QUEUES", header: true },
      { label: "Design Products", to: "/ProductQueues?queue=design" },
      { label: "Production Products", to: "/ProductQueues?queue=production" },
      { label: "Fulfillment Products", to: "/ProductQueues?queue=fulfillment" },
      { label: "Job Workspace", to: "/JobWorkspace" },
      { label: "ADMIN", header: true },
      { label: "Ops Reports", to: "/OpsReports" },
      { label: "Reconciliation", to: "/Reconciliation" },
      { label: "Imports", to: "/Imports" },
      { label: "CB Migration", to: "/CbMigration" }
    ]
  },
  {
    label: "Settings",
    to: "/EstimatorSettings",
    items: [
      { label: "Estimator Settings", to: "/EstimatorSettings" },
      { label: "AI Usage", to: "/SettingsAiUsage" },
      { label: "Foundation Catalog", to: "/FoundationCatalog" },
      { label: "Foundation Settings", to: "/FoundationSettings" },
      { label: "Painting Settings", to: "/PaintingSettings" },
      { label: "CNC Settings", to: "/CNCSettings" },
      { label: "Laser Settings", to: "/LaserSettings" },
      { label: "Metal Settings", to: "/MetalSettings" },
      { label: "Maintenance Settings", to: "/MaintenanceSettings" },
      { label: "Installation Settings", to: "/InstallationSettings" },
      { label: "Quote Defaults", to: "/QuoteSettings" },
      { label: "Pricing Admin", to: "/PricingAdmin" },
      { label: "Vinyl Inventory", to: "/VinylInventory" },
      { label: "Vinyl Settings", to: "/VinylSettings" },
      { label: "Admin Settings", to: "/AdminSettings" },
      { label: "My Info", to: "/UserSettings" }
    ]
  }
];
export {
  ESTIMATOR_RIGHT_TABS,
  ESTIMATOR_TABS
};
