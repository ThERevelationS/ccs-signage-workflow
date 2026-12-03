export const PERMIT_FEE_QUOTE_NOTICE = "Permit fees \u2014 to be determined at filing (billed at actual cost).";

export function hasPermitFeeQuoteNotice(estimate) {
  return Array.isArray(estimate?.line_items) &&
    estimate.line_items.some((line) => line?.module_key === "permitting" && !!line.project_id);
}

function cents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const rounded = Math.round((value + Number.EPSILON) * 100);
  return Number.isSafeInteger(rounded) ? rounded : null;
}

export function summarizePermitFees(sections = []) {
  let placeholderCount = 0;
  let actual = 0;
  let uninvoiced = 0;
  for (const section of sections) {
    const status = section?.status;
    if (status === "placeholder") {
      placeholderCount += 1;
      continue;
    }
    if (status !== "amount_entered" && status !== "paid" && status !== "waived") continue;
    const amount = status === "waived" ? 0 : cents(section.actual_amount);
    if (amount === null) continue;
    const billed = section.invoiced_invoice_id ? cents(section.invoiced_amount) : 0;
    actual += amount;
    // An existing invoice without a valid amount needs reconciliation, not a new charge.
    if (billed !== null) uninvoiced += amount - billed;
  }
  return { placeholderCount, actualTotal: actual / 100, uninvoicedTotal: uninvoiced / 100 };
}

export function pricePermitFeeProject(project) {
  const sections = Array.isArray(project?.fee_sections) ? project.fee_sections : [];
  const service = project?.service_section;
  let quantity = 0;
  if (service?.enabled === true) {
    if (service.mode === "flat") quantity = 1;
    if (service.mode === "per_office") {
      // One office can have multiple fee sections; count the office only once.
      quantity = new Set(sections
        .filter((section) => section?.status !== "removed" && section?.locality_office_id)
        .map((section) => JSON.stringify([section.locality_id, section.locality_office_id]))).size;
    }
  }
  const rate = cents(service?.rate);
  const total = (rate ?? 0) * quantity;
  return {
    serviceQuantity: quantity,
    // Only the service is a quoted cost; jurisdiction fees are post-quote actuals.
    quoteCost: Number.isSafeInteger(total) ? total / 100 : 0,
    serviceTaxable: service?.enabled === true && service?.taxable === true,
    permitFees: summarizePermitFees(sections),
  };
}
