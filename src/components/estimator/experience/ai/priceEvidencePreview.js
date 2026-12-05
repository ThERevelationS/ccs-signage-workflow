export function priceEvidenceKey(row) {
  if (row?.source_type === "inventory_record" && row.inventory_entity && row.inventory_part_id) {
    return JSON.stringify(["inventory", row.inventory_entity, row.inventory_part_id]);
  }
  if (row?.source_type === "vendor_page" && safeEvidenceLink(row)) {
    const url = new URL(row.url);
    url.hash = "";
    return JSON.stringify(["vendor", url.href]);
  }
  return null;
}

export function safeEvidenceLink(row) {
  if (typeof row?.url !== "string") return undefined;
  if (row.source_type === "inventory_record") {
    return row.url.startsWith("/MasterInventory?") ? row.url : undefined;
  }
  if (row.source_type !== "vendor_page") return undefined;
  try {
    const url = new URL(row.url);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* Ignore malformed evidence links. */ }
}

export function comparablePrice(row, unit) {
  return !!unit && !!priceEvidenceKey(row) && row.verification_status === "verified"
    && row.currency === "USD" && row.unit_label === unit
    && Number.isSafeInteger(row.unit_cost_cents) && row.unit_cost_cents >= 0 && row.unit_cost_cents <= 1_000_000_000;
}

const aliases = new Map([["each", "ea"], ["item", "ea"], ["lf", "ft"], ["sqft", "sf"]]);

export function comparisonUnit(partUnit) {
  const unit = String(partUnit || "").trim().toLowerCase();
  return aliases.get(unit) || unit;
}

export function confirmedPriceEvidence(rows, confirmed, unit) {
  const seen = new Set();
  const evidence = [];
  for (const row of rows) {
    const key = priceEvidenceKey(row);
    if (!confirmed.has(key) || seen.has(key) || !comparablePrice(row, unit)) continue;
    seen.add(key);
    evidence.push(row);
  }
  return evidence;
}

export function previewEvidenceMedian(rows, confirmed, unit) {
  const amounts = confirmedPriceEvidence(rows, confirmed, unit).map((row) => row.unit_cost_cents);
  amounts.sort((a, b) => a - b);
  const mid = Math.floor(amounts.length / 2);
  const cents = !amounts.length ? null : amounts.length % 2 ? amounts[mid]
    : amounts[mid - 1] + Math.round((amounts[mid] - amounts[mid - 1]) / 2);
  return { amounts, cents };
}

export function normalizePartPriceEvidence(rows, partUnit, unitCost) {
  const unit = comparisonUnit(partUnit);
  const keys = new Set(Array.isArray(rows) ? rows.map(priceEvidenceKey) : []);
  const fail = () => { throw new Error("The price evidence no longer matches the part unit cost. Check the price again."); };
  if (!Array.isArray(rows) || !rows.length || rows.length > 15 || keys.size !== rows.length) return fail();
  const { amounts, cents } = previewEvidenceMedian(rows, keys, unit);
  if (amounts.length !== rows.length || cents / 100 !== unitCost) return fail();
  return rows.map((row) => {
    const url = safeEvidenceLink(row);
    if (!url || url.length > 2048 || typeof row.quoted_text !== "string" || !row.quoted_text.trim() || row.quoted_text.length > 2000
      || typeof row.checked_at !== "string" || !Number.isFinite(Date.parse(row.checked_at))) return fail();
    const snapshot = {
      source_type: row.source_type, url, quoted_text: row.quoted_text,
      checked_at: new Date(row.checked_at).toISOString(),
      unit_cost_cents: row.unit_cost_cents, unit_label: unit, currency: "USD", verification_status: "verified",
    };
    if (row.source_type === "inventory_record") {
      if (typeof row.inventory_entity !== "string" || row.inventory_entity.length > 100
        || typeof row.inventory_part_id !== "string" || row.inventory_part_id.length > 128) return fail();
      snapshot.inventory_entity = row.inventory_entity;
      snapshot.inventory_part_id = row.inventory_part_id;
    }
    return snapshot;
  });
}
