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

// Invoicing/attention-feed ledger helpers (§6.4b). `billedBySectionFromInvoices`
// folds every non-void invoice line breakdown into a per-section billed map;
// `uninvoicedPermitFeeRows` then compares live PermitLineItem fees against it.
// Positive `uninvoiced` is billable to the customer; negative is a credit owed.
export function billedBySectionFromInvoices(invoices = []) {
  const map = new Map();
  for (const inv of invoices) {
    if (!inv || inv.status === "void") continue;
    for (const item of Array.isArray(inv.line_items) ? inv.line_items : []) {
      if (!Array.isArray(item?.permit_fee_breakdown)) continue;
      for (const entry of item.permit_fee_breakdown) {
        const sid = String(entry?.section_id || "").trim();
        const amount = cents(entry?.amount);
        if (!sid || amount === null) continue;
        map.set(sid, (map.get(sid) || 0) + amount);
      }
    }
  }
  return map;
}

export function uninvoicedPermitFeeRows(permitLineItems = [], billedBySection = new Map()) {
  const rows = [];
  for (const line of permitLineItems) {
    if (!line?.id || line.jurisdiction_fee_status === "waived") continue;
    const fee = cents(line.jurisdiction_fee_amount);
    if (fee === null || fee <= 0) continue;
    const sectionId = String(line.permit_fee_section_id || "").trim();
    if (!sectionId) continue;
    const billed = billedBySection.get(sectionId) || 0;
    const uninvoiced = fee - billed;
    if (uninvoiced === 0) continue;
    rows.push({ line, sectionId, fee: fee / 100, billed: billed / 100, uninvoiced: uninvoiced / 100 });
  }
  return rows;
}

const idstr = (value) => typeof value === "string" && value.length <= 128 ? value.trim() : "";

// Read-only overlay of live PermitLineItem fee data onto a project's linked
// fee sections (§6.4b: the line item is the single source of truth; section
// amount/status are derived at read time, never dual-written). Fail-closed:
// any link that does not verify exactly (row identity, work order, estimate,
// project, section) derives as "unavailable" rather than trusting it.
// Used by permitFeeAction.get_project and the customer portal estimate view.
export async function mergePermitFeeSectionActuals({ PermitLineItem, project, estimate, batchSize = 5 }) {
  const sections = Array.isArray(project?.fee_sections) ? project.fee_sections : [];
  const linked = sections.filter((section) => section?.status !== "removed" && idstr(section?.permit_line_item_id));
  const actuals = [];
  for (let offset = 0; offset < linked.length; offset += batchSize) {
    const batch = await Promise.all(linked.slice(offset, offset + batchSize).map(async (section) => {
      const lineId = idstr(section.permit_line_item_id);
      const workOrderId = idstr(project.work_order_id);
      const row = workOrderId && estimate?.work_order_id === workOrderId
        ? await PermitLineItem.get(lineId).catch(() => null)
        : null;
      const section_id = section.id;
      if (row?.id !== lineId || row.work_order_id !== workOrderId || row.estimate_id !== estimate?.id ||
          row.permit_fee_project_id !== project?.id || row.permit_fee_section_id !== section_id) {
        return { section_id, status: "unavailable" };
      }
      if (row.jurisdiction_fee_status === "waived") return { section_id, status: "waived" };
      const amount = row.jurisdiction_fee_amount;
      if (amount == null) return { section_id, status: "placeholder" };
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
        return { section_id, status: "unavailable" };
      }
      return { section_id, status: row.jurisdiction_fee_status === "paid" ? "paid" : "amount_entered", amount };
    }));
    actuals.push(...batch);
  }
  return actuals;
}

// Customer-facing rollup of merged actuals: the sum of known (entered/paid)
// jurisdiction fees and the count of sections still unresolved. Waived
// sections contribute nothing by design (§6.4b); "unavailable" links count
// as unresolved so the display never claims completeness it cannot verify.
export function summarizePermitFeeActuals(actuals = []) {
  let knownCents = 0;
  let unresolved = 0;
  for (const actual of actuals) {
    if (actual?.status === "amount_entered" || actual?.status === "paid") {
      const amount = cents(actual.amount);
      if (amount !== null) knownCents += amount;
    } else if (actual?.status === "placeholder" || actual?.status === "unavailable") {
      unresolved += 1;
    }
  }
  return { actualTotal: knownCents / 100, unresolvedCount: unresolved };
}
