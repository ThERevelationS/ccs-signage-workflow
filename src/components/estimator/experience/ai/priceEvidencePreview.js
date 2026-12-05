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
    && Number.isSafeInteger(row.unit_cost_cents) && row.unit_cost_cents >= 0;
}

export function previewEvidenceMedian(rows, confirmed, unit) {
  const seen = new Set();
  const amounts = [];
  for (const row of rows) {
    const key = priceEvidenceKey(row);
    if (!confirmed.has(key) || seen.has(key) || !comparablePrice(row, unit)) continue;
    seen.add(key);
    amounts.push(row.unit_cost_cents);
  }
  amounts.sort((a, b) => a - b);
  const mid = Math.floor(amounts.length / 2);
  const cents = !amounts.length ? null : amounts.length % 2 ? amounts[mid]
    : amounts[mid - 1] + Math.round((amounts[mid] - amounts[mid - 1]) / 2);
  return { amounts, cents };
}
