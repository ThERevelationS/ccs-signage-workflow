import { acceptedCustomerUnitPrice } from "./customerPricing";

// Customer pricing waterfall for an All-In-One estimate:
// accepted customer unit price -> quantity -> per-section adjustments ->
// discount -> contingency -> fees -> tax -> deposit.
// Historical lines without a dedicated customer snapshot fall back to the old
// total_snapshot value so existing quotes remain unchanged.
export function computePricing(estimate) {
  const lines = estimate.line_items || [];

  const sections = lines.map((line) => {
    const unitRaw = acceptedCustomerUnitPrice(line);
    const quantity = Math.max(0, Number(line.customer_quantity ?? 1) || 0);
    const raw = unitRaw * quantity;
    const adj = Number(line.adjustment_percent || 0) + Number(estimate?.category_adjustments?.[line.product_category] || 0);
    return { ...line, unitRaw, quantity, raw, adjusted: raw * (1 + adj / 100) };
  });

  const rawTotal = sections.reduce((s, l) => s + l.raw, 0);
  const subtotal = sections.reduce((s, l) => s + l.adjusted, 0);

  const discount = subtotal * (Number(estimate.discount_percent || 0) / 100);
  const afterDiscount = subtotal - discount;
  const contingency = afterDiscount * (Number(estimate.contingency_percent || 0) / 100);
  const fees = Number(estimate.shipping_fee || 0) + Number(estimate.permit_fee || 0);
  const preTaxTotal = afterDiscount + contingency + fees;
  const permitSections = sections.filter((line) => line.module_key === "permitting");
  const nonTaxableService = permitSections.reduce((sum, line) =>
    sum + (line.permit_service_taxable_snapshot === false ? line.adjusted : 0), 0);
  // Discount and contingency apply proportionally to the nontaxable service.
  const taxableBase = nonTaxableService === 0 ? preTaxTotal : preTaxTotal -
    nonTaxableService * (1 - Number(estimate.discount_percent || 0) / 100) *
    (1 + Number(estimate.contingency_percent || 0) / 100);
  const tax = taxableBase * (Number(estimate.tax_percent || 0) / 100);
  const quoteTotal = estimate.round_quote_total ? Math.round(preTaxTotal + tax) : preTaxTotal + tax;
  const deposit = quoteTotal * (Number(estimate.deposit_percent || 0) / 100);
  const amount = (value) => Number.isFinite(value) ? value : 0;
  const permitFees = permitSections.reduce((summary, line) => {
    const snapshot = line.permit_actuals_snapshot;
    summary.placeholderCount += amount(snapshot?.placeholderCount);
    summary.actualTotal += Math.round(amount(snapshot?.actualTotal) * 100);
    summary.uninvoicedTotal += Math.round(amount(snapshot?.uninvoicedTotal) * 100);
    return summary;
  }, { placeholderCount: 0, actualTotal: 0, uninvoicedTotal: 0 });
  permitFees.actualTotal /= 100;
  permitFees.uninvoicedTotal /= 100;

  return {
    sections,
    rawTotal,
    subtotal,
    discount,
    contingency,
    fees,
    permitFees,
    tax,
    quoteTotal,
    deposit,
    balance: quoteTotal - deposit,
  };
}

export const money = (n) =>
  `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;