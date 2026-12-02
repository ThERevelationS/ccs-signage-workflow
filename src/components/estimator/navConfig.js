import { ESTIMATOR_MODULES } from "@/components/estimator/moduleRegistry";

// Top tab bar of the Estimator. Each tab has a landing page and a dropdown of
// shortcuts into that area. (X1-08 regrouped: Home + Estimates + Customers +
// Products & Parts; every prior destination is preserved somewhere in the two
// tab arrays — scripts/test-estimator-home.mjs pins that superset invariant.)
export const ESTIMATOR_TABS = [
  {
    label: "Home",
    to: "/SalesHome",
    items: [
      { label: "My work", to: "/SalesHome" },
      { label: "Notifications & Activity", to: "/SalesHome" },
    ],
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
      ...ESTIMATOR_MODULES.map((m) => ({
        label: m.label,
        to: `/QuickPrice?module=${m.key}`,
      })),
    ],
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
      { label: "Inactive", to: "/EstimatorCustomers?status=inactive" },
    ],
  },
  {
    label: "Products & Parts",
    to: "/EstimatorProducts",
    items: [
      { label: "Product Library", to: "/EstimatorProducts" },
      { label: "Quick Products", to: "/EstimatorProducts?view=quick" },
      { label: "PRODUCT BUILDERS", header: true },
      ...ESTIMATOR_MODULES.map((m) => ({
        label: m.label,
        to: `/EstimatorProducts?module=${m.key}`,
      })),
      { label: "PARTS", header: true },
      { label: "Part Library", to: "/EstimatorParts" },
    ],
  },
];

export const ESTIMATOR_RIGHT_TABS = [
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
      { label: "CB Migration", to: "/CbMigration" },
    ],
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
      { label: "My Info", to: "/UserSettings" },
    ],
  },
];