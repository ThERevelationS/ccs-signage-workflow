// X4-05 materials shortage model — pure, dependency-free so it bundles under
// esbuild for tests. Compares the estimate's inventory-linked BuilderParts
// against live stock: needed is the part quantity summed per inventory item
// across the whole estimate (multiple parts and products can draw the same
// item). A shortage is needed > on_hand; a reorder warning is when fulfilling
// the need would drop stock below the item's reorder point even when it
// covers the need.

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const str = (v) => String(v ?? "").trim();

export function analyzeMaterialsShortage(parts = [], inventoryRows = []) {
  const inventoryById = new Map(
    (Array.isArray(inventoryRows) ? inventoryRows : [])
      .filter((row) => row?.id && row?.deleted !== true)
      .map((row) => [str(row.id), row])
  );
  // Sum needed per inventory item, remembering which parts draw it.
  const neededByItem = new Map();
  for (const part of Array.isArray(parts) ? parts : []) {
    if (!part || part.is_active === false) continue;
    const itemId = str(part.inventory_item_id);
    if (!itemId) continue;
    const quantity = Math.max(0, num(part.quantity, 1));
    if (!(quantity > 0)) continue;
    const entry = neededByItem.get(itemId) || { needed: 0, parts: [] };
    entry.needed += quantity;
    entry.parts.push({
      builder_part_id: str(part.id),
      part_name: str(part.part_name) || str(part.client_label) || str(part.inventory_item_name) || "Part",
      quantity,
    });
    neededByItem.set(itemId, entry);
  }

  const rows = [];
  const missing = [];
  for (const [itemId, entry] of neededByItem) {
    const item = inventoryById.get(itemId);
    if (!item) {
      // Linked inventory row is gone or unreadable — surface honestly rather
      // than pretending stock is zero (which would overstate shortages).
      missing.push({ inventory_item_id: itemId, needed: entry.needed, parts: entry.parts });
      continue;
    }
    const onHand = num(item.quantity_on_hand);
    const reorderPoint = num(item.reorder_point, NaN);
    const shortage = Math.max(0, entry.needed - onHand);
    const remaining = onHand - entry.needed;
    const belowReorder = Number.isFinite(reorderPoint) && reorderPoint > 0 && remaining < reorderPoint;
    rows.push({
      inventory_item_id: itemId,
      item_name: str(item.item_name) || str(item.name) || str(item.material_name) || entry.parts[0]?.part_name || "Inventory item",
      unit: str(item.unit) || str(entry.parts[0]?.unit),
      needed: entry.needed,
      on_hand: onHand,
      shortage,
      below_reorder: belowReorder,
      reorder_point: Number.isFinite(reorderPoint) ? reorderPoint : null,
      cost_per_unit: num(item.cost_per_unit),
      supplier: str(item.supplier),
      parts: entry.parts,
    });
  }
  // Deterministic order: shortages first (largest first), then reorder
  // warnings, then covered items by name.
  rows.sort((a, b) =>
    (b.shortage - a.shortage)
    || ((b.below_reorder ? 1 : 0) - (a.below_reorder ? 1 : 0))
    || a.item_name.localeCompare(b.item_name));
  return { rows, missing };
}

// Group shortage rows into draft-PO payloads, one per vendor. Rows with no
// supplier land in a single unassigned group — staff fill the vendor before
// sending, the draft is honest about it. Only rows with an actual shortage
// produce lines; reorder warnings are advisory.
export function groupShortagesByVendor(rows = []) {
  const shortageRows = (Array.isArray(rows) ? rows : []).filter((row) => row.shortage > 0);
  const groups = new Map();
  for (const row of shortageRows) {
    const vendor = str(row.supplier);
    const key = vendor.toLowerCase() || "";
    const group = groups.get(key) || { vendor_name: vendor, lines: [] };
    group.lines.push({
      description: row.item_name,
      quantity: row.shortage,
      unit_cost: row.cost_per_unit,
      inventory_item_id: row.inventory_item_id,
    });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.vendor_name.localeCompare(b.vendor_name));
}
