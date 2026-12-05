import { comparisonUnit, normalizePartPriceEvidence, previewEvidenceMedian, priceEvidenceKey } from "../experience/ai/priceEvidencePreview.js";

export function stageCustomItemPrice(item, unitCost, rows) {
  const quantity = Number(item.quantity);
  const cents = Math.round(Math.round(unitCost * 100) * quantity);
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("Enter a positive quantity before using a suggested price.");
  }
  return {
    ...item,
    item_total_cost: cents / 100,
    price_evidence: normalizePartPriceEvidence(rows, item.unit || "item", unitCost),
  };
}

export function customItemEvidenceBasis(item) {
  const rows = item?.price_evidence;
  if (!Array.isArray(rows) || !rows.length || rows.length > 15) return null;
  const unit = comparisonUnit(item.unit || "item");
  const { cents } = previewEvidenceMedian(rows, new Set(rows.map(priceEvidenceKey)), unit);
  if (cents == null) return null;
  try {
    const priced = stageCustomItemPrice(item, cents / 100, rows);
    if (priced.item_total_cost !== item.item_total_cost) return null;
    return { rows: priced.price_evidence, unitCost: cents / 100 };
  } catch {
    return null;
  }
}
