import { acceptedCustomerUnitPrice } from "./customerPricing";

// Deterministic pre-send readiness checklist for an All-In-One estimate.
// Pure module — no SDK imports. estimateMutationGuard stays SDK-backed, so the
// caller resolves pendingRecovery itself (getPendingEstimatePriceAcceptance)
// and passes it in. Display only: `ready` is advisory, nothing is blocked.
//
// estimateReadiness(estimate, {
//   pricing,                    // computePricing(estimate) result
//   pendingRecovery = null,     // getPendingEstimatePriceAcceptance(estimate)
//   quoteDaysLeft = null,       // days until the sent quote expires (null when N/A)
//   unitPriceOf = acceptedCustomerUnitPrice,  // injectable for tests
// })
// → { items: [{id, level, message, lineId?, fix:{step, action?}}],
//     counts: {blocker, warning, tip}, ready: blocker === 0 }
const LEVEL_ORDER = { blocker: 0, warning: 1, tip: 2 };

// Modules whose product is physically installed somewhere — a missing site
// address is a real gap for them.
const SITE_MODULES = ["foundation", "channel_letters", "maintenance", "brick_stone", "permitting"];

const lineName = (l) => l?.client_product_name || l?.project_name || "a product";

export function estimateReadiness(estimate, {
  pricing = null,
  pendingRecovery = null,
  quoteDaysLeft = null,
  unitPriceOf = acceptedCustomerUnitPrice,
} = {}) {
  const e = estimate || {};
  const items = [];
  const push = (id, level, message, fix, lineId) =>
    items.push({ id, level, message, ...(lineId ? { lineId } : {}), fix });

  const allLines = Array.isArray(e.line_items) ? e.line_items : [];
  // Customer-visible products only — explicitly excluded lines (internal
  // sections) don't gate sending.
  const products = allLines.filter((l) => l?.include_in_customer !== false);

  if (!e.customer_id && !String(e.client_name || "").trim()) {
    push("no_customer", "blocker", "No customer is set — pick or create the customer on the Details step.", { step: 1 });
  }
  if (!String(e.project_name || "").trim()) {
    push("no_description", "blocker", "The estimate has no description — add a project name on the Details step.", { step: 1 });
  }
  if (!allLines.length) {
    push("no_products", "blocker", "No products on the estimate — add at least one product on Products & Parts.", { step: 2 });
  }
  if (pendingRecovery) {
    const line = pendingRecovery.line || pendingRecovery;
    push("recovery_pending", "blocker",
      `A Builder change on "${lineName(line)}" didn't finish — open Products & Parts and resume it.`,
      { step: 2 }, line?.line_id);
  }

  let anyNoPrice = false;
  for (const line of products) {
    const lid = line?.line_id;
    const name = lineName(line);
    if (line?.needs_reattach_review || line?.price_state === "detached_parts") {
      push("parts_reattach", "warning", `"${name}" has detached parts — open it and re-check the part links before sending.`, { step: 2 }, lid);
    }
    if (line?.price_recalc_required) {
      push("price_recalc", "warning", `"${name}" must be recalculated in its Builder before its price is trusted.`, { step: 2 }, lid);
    }
    if (line?.price_state === "changed") {
      push("price_changed", "warning", `"${name}" changed price since it was saved — review the new price.`, { step: 2 }, lid);
    }
    const lineTotal = Number(unitPriceOf(line)) * Math.max(0, Number(line?.customer_quantity ?? 1) || 0);
    if (lineTotal <= 0) {
      anyNoPrice = true;
      push("no_price", "blocker", `"${name}" has no price yet — open it and set a price.`, { step: 2 }, lid);
    }
  }

  // Zero total only adds noise when a line already explains it (no_price).
  if (products.length && !anyNoPrice && pricing && Number(pricing.quoteTotal) <= 0) {
    push("zero_total", "blocker", "The quote total is $0 — review product pricing and adjustments.", { step: 3 });
  }
  if (e.pipeline_sync_pending === true) {
    push("sync_pending", "blocker", "The last save didn't finish syncing everywhere — retry the pipeline sync.", { step: 3, action: "retry_pipeline_sync" });
  }
  if (quoteDaysLeft !== null && quoteDaysLeft < 0) {
    push("quote_expired", "warning", "The customer quote has expired — re-issue it or extend its validity.", { step: 3 });
  } else if (quoteDaysLeft !== null && quoteDaysLeft <= 7) {
    push("quote_expiring", "tip", `The quote expires in ${quoteDaysLeft} day${quoteDaysLeft === 1 ? "" : "s"} — follow up or extend it.`, { step: 3 });
  }
  if (!String(e.tax_group || "").trim() && Number(e.tax_percent || 0) === 0) {
    push("no_tax", "warning", "No tax group is set and tax is 0% — choose a tax group or confirm the customer is tax-exempt.", { step: 1 });
  }
  if (!String(e.site_address || "").trim() && products.some((l) => SITE_MODULES.includes(l?.module_key))) {
    push("no_site_address", "warning", "No site address — this kind of product is installed on location, so add the job site on the Details step.", { step: 1 });
  }

  items.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
  const counts = { blocker: 0, warning: 0, tip: 0 };
  for (const item of items) counts[item.level] += 1;
  return { items, counts, ready: counts.blocker === 0 };
}
