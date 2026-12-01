// X1-10 — help drawer articles. Plain strings (no markdown loader in this repo).
// Each describes what the page actually does today — 120–250 words.

export const HELP_ARTICLES = {
  sales_home: {
    title: "My work",
    body: `This is your estimator home. The cards at the top break your estimates into buckets so you can see what needs attention first: Drafts you haven't finished, estimates Awaiting a customer answer, quotes Expiring soon, Follow-ups due today, work Ready to convert into a work order, and anything with Sync issues.

Each card shows a count and the most urgent rows. Click a row to open that estimate.

The Mine / Everyone toggle switches between your estimates and the whole team's. In Guided mode it starts on Mine; in Pro it starts on Everyone.

"+ New estimate" starts a new estimate. Below the buckets you'll find your stats and the recent activity feed, so you can see what's changed across the team.

Tip: a quote that expires shows up in Expiring — customers respond better when you catch it before the date passes.`,
  },
  queues: {
    title: "Estimates",
    body: `This page lists every estimate, organized by where it is in the lifecycle. Use the queue lenses at the top — All, In Draft, Awaiting Approval, Approved, and so on — to narrow the list, or search for a customer, address, or estimate number.

Each row shows the estimate number, customer, status, total, and when it was last touched. Click a row to open the estimate detail.

Sync Issues is the queue to watch: estimates land there when the copy that feeds the Sales Pipeline didn't update, usually after a conflict or an offline save. Open the estimate and retry the sync from the banner.

Counts on the lenses come from the shared estimate feed, so the numbers match what the rest of the module shows.`,
  },
  new_estimate: {
    title: "New estimate",
    body: `Step 1 of an estimate collects the essentials: pick the Customer (search, recent, or create new), give the estimate a Description, and confirm the Site Address — you can pick a saved location from the customer's record.

Everything else — PO number, terms, contacts, salesperson, sales center, tax group — lives under "More details" in Guided mode, and is always visible in Pro.

"Start from" lets you begin blank, from a template, or by duplicating an existing estimate. Duplicating copies the products and pricing, not the customer.

When a customer is tax-exempt you'll see a notice so the tax group doesn't surprise you later.

Press Next when the essentials look right — products come next.`,
  },
  estimate_detail: {
    title: "Estimate detail",
    body: `An estimate moves through three steps.

**Step 1 · Details** — customer, description, site address, and the commercial fields (terms, tax group, salesperson).

**Step 2 · Products** — what you're selling. "Pick a product type" opens the product grid: builders like Channel Letters or Vinyl open their own editor; Quick Products drop in a finished line. The estimate total builds itself from the products you add. Each product shows a readiness status — anything missing is listed before you can send.

**Step 3 · Pricing** — totals, discounts, deposit, and the customer-facing quote. Set quote validity days here; that's what drives the Expiring bucket on Home.

Save writes the whole estimate. The ⋯ menu has history, duplicate, and archive. If a product says "Price changed" its costs moved underneath it — reprice from the menu or the product to refresh.`,
  },
  products: {
    title: "Product library",
    body: `The library is the catalog the estimators price from. Each module (Channel Letters, Vinyl, CNC, and so on) has its own builders and materials.

Use the module tabs to browse. Builder rows are the reusable product configurations; clicking one opens it in that module's builder so you can see how it's priced or save a variant.

Quick Products are flat, ready-made items — pick one on an estimate and it drops in with a price, no builder needed.

Templates save a builder's setup (materials, labor settings, waste) so the next estimate starts configured instead of blank. "Save as template" inside any builder captures it.

Items marked "my" in a group are only visible to you and admins; "global" items are shared with the whole team.`,
  },
  parts: {
    title: "Part library",
    body: `Parts are the components that make up a product's bill of materials — LEDs, power supplies, fasteners, lamps, brackets. A builder's BOM pulls from this library, so a part's cost flows into every product that uses it.

Each part carries a cost, a supplier, and a category. Editing a part's cost marks dependent products "Price changed" until they're repriced — that's deliberate, so stale costs never ship on a quote.

Parts can be attached to a specific product or kept detached and shared. Groups organize them ("Electrical", "Fasteners") and the "my"/"global" ownership works the same as the product library.

If a part looks missing on an estimate, check that it wasn't deleted from the library — the estimate keeps the last known price and flags it rather than failing.`,
  },
  quick_price: {
    title: "Quick Price",
    body: `Quick Price is the counter tool: a customer walks in, you need a number now, not a full estimate.

Pick a module, enter the basics, and you get a sell price built from the same pricing logic the builders use — materials, labor, markup. Nothing is saved and no customer record is touched.

Use it for ballparks and over-the-counter quotes. If the customer says yes, create a real estimate — "New estimate" carries more detail (site, terms, tax) and flows into a work order when approved.

Each module has its own quick estimator with a trimmed-down field set; the full builder stays in the estimate flow.`,
  },
};

// pathname -> article key. Longest-prefix wins for EstimateDetail subroutes.
export const ROUTE_ARTICLES = [
  ["/SalesHome", "sales_home"],
  ["/EstimatorQueues", "queues"],
  ["/NewAllInOneEstimate", "new_estimate"],
  ["/EstimateDetail", "estimate_detail"],
  ["/EstimatorProducts", "products"],
  ["/EstimatorParts", "parts"],
  ["/QuickPrice", "quick_price"],
];

export const GLOSSARY = [
  ["Product", "A priced thing you sell — a sign, a service, a printed piece. Built by a module builder or added as a Quick Product."],
  ["Builder", "The editor a module (Channel Letters, Vinyl, CNC…) uses to configure and price a product."],
  ["Part", "A component in a product's bill of materials — LEDs, power supplies, fasteners. Part costs feed product prices."],
  ["BOM", "Bill of materials — the list of parts and quantities a product consumes."],
  ["Quick Product", "A ready-made item with a set price — drops into an estimate without opening a builder."],
  ["Revision", "A numbered change to a sent quote — each resend bumps the revision so history stays honest."],
  ["Readiness check", "The per-product check that flags missing inputs before an estimate can be sent."],
  ["Guided mode", "The simplified experience — plain labels, sensible defaults shown, fewer fields up front."],
  ["Pro mode", "The full experience — every field, cost summary cards, templates, and power shortcuts."],
  ["Quote total", "The customer-facing price for the estimate — what appears on the quote document."],
  ["Deposit", "The amount collected up front, set on the pricing step."],
  ["Detached parts", "Parts not bound to one product — shared inventory the BOM can pull from."],
  ["Price changed", "Flag on a product whose underlying part or material costs moved since it was priced. Reprice to refresh."],
  ["Work Order", "The job ticket created when an estimate is approved — production works from it."],
  ["Tax group", "The tax rate profile applied to the quote — driven by the customer/site, skipped for tax-exempt customers."],
  ["Draft", "An estimate not yet sent to the customer."],
  ["Awaiting approval", "A sent estimate waiting on the customer's answer."],
  ["Sync issue", "The estimate's copy in the Sales Pipeline didn't update — retry sync from the estimate's banner."],
  ["Template", "A saved builder setup — materials and settings you can reload instead of starting blank."],
  ["Follow-up date", "The next date you plan to touch base with the customer — drives the Follow-ups bucket."],
  ["Sync pending", "The estimate changed and its pipeline copy hasn't caught up yet."],
  ["Card view", "The visual board of estimates (replaces the table) — same data, grouped by stage."],
];
