const UNITS: Record<string, string> = {
  per_piece: "ea", each: "ea", piece: "ea", per_foot: "ft", per_linear_foot: "ft",
  linear_foot: "ft", lf: "ft", per_pound: "lb", per_lb: "lb", per_sqft: "sf", sqft: "sf",
  per_roll: "roll", per_box: "box", per_pack: "pack", per_gallon: "gal", per_quart: "qt",
  per_hour: "hr", per_day: "day", per_week: "week", per_month: "month", per_job: "job",
  per_mile: "mile", per_cy: "cy", per_pallet: "pallet", flat: "job",
};

const joined = (...values: unknown[]) => values
  .filter((value) => typeof value === "string" || typeof value === "number").join(" ").trim();
const rental = (row: any) => [["day", row.cost_per_day], ["week", row.cost_per_week], ["month", row.cost_per_month]];
const specs = (row: any) => joined(row.material_type, row.product_type, row.size, row.thickness_gauge, row.model_number, row.supplier_sku, row.color_name);
const sources = [
  ["Inventory", "extruded_metals_poles", (r: any) => joined(r.material_type, r.product_type), (r: any) => [[r.unit_type, r.cost_per_unit]]],
  ["FoundationInventory", "", (r: any) => r.material_name, (r: any) => [
    ...(r.pole_pricing_mode === "stock_price" ? [["stock", r.pole_stock_price]] :
      [[r.pole_pricing_mode === "per_foot" ? "ft" : r.unit, r.cost_per_unit]]),
    ...rental(r),
  ]],
  ["ChannelLetterInstallEquipment", "equipment", (r: any) => r.equipment_name, (r: any) => [
    ...rental(r), ["hr", r.cost_per_hour], ...(r.pricing_mode === "per_project_flat" ? [["job", r.cost_flat]] : []),
  ]],
  ["ChannelLetterInstallInventory", "supplies", (r: any) => r.item_name, (r: any) => {
    if (r.pricing_mode === "per_letter_flat") return [["letter", r.cost_per_letter]];
    if (r.pricing_mode === "per_raceway_foot") return [["ft", r.cost_per_foot]];
    if (r.pricing_mode === "per_project_flat") return [["job", r.cost_flat]];
    return [];
  }],
  ["DimensionalLetterMaterial", "substrates", (r: any) => r.material_name, (r: any) => [["sheet", r.cost_per_sheet]]],
  ["VinylInventory", "vinyl", (r: any) => r.vinyl_name, (r: any) => [[r.pricing_mode,
    { per_roll: r.cost_per_roll, per_sqft: r.cost_per_sqft, per_linear_foot: r.cost_per_linear_foot }[r.pricing_mode as string]]]],
  ["SignLightingInventory", "sign_lighting", (r: any) => r.item_name, (r: any) => [[r.pricing_mode, r.cost_per_unit]]],
  ["SignHardwareInventory", "sign_hardware", (r: any) => r.item_name, (r: any) => [[r.pricing_mode, r.cost_per_unit]]],
  ["LaborServiceInventory", "labor_services", (r: any) => r.service_name, (r: any) => [[r.pricing_mode, r.default_rate]]],
  ["SignPartsSuppliesInventory", "sign_parts_supplies", (r: any) => r.item_name, (r: any) => [[r.pricing_mode, r.cost_per_unit]]],
] as const;

const tokens = (value: string) => [...new Set(value.toLowerCase().match(/[a-z0-9]+/g) || [])];
const BASE_UNITS = new Set(["ea", "ft", "lb", "sf", "roll", "box", "pack", "gal", "qt",
  "hr", "day", "week", "month", "job", "mile", "cy", "pallet", "stock", "letter", "sheet", "bag", "set"]);
const normalizeUnit = (value: unknown) => {
  const key = String(value ?? "").trim().toLowerCase();
  return Object.hasOwn(UNITS, key) ? UNITS[key] : BASE_UNITS.has(key) ? key : "";
};

export function parseInventorySearch(body: any) {
  const description = typeof body?.item_description === "string" ? body.item_description.trim() : "";
  const unit = normalizeUnit(body?.unit_label);
  if (description.length < 2 || description.length > 500 || !tokens(description).length || !unit) {
    throw Object.assign(new Error("Provide an item description and a supported inventory unit."), { status: 400 });
  }
  return { description, unit };
}

const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const MAX_RESULTS = 10;

export async function searchInventoryPrices(entities: any, { description, unit }: ReturnType<typeof parseInventorySearch>) {
  const query = tokens(description);
  const checkedAt = new Date().toISOString();
  const evidence = [];
  const incompleteSources = [];
  // Sequential paging keeps service-role reads within the shared entity budget.
  for (const [entity, tab, titleOf, pricesOf] of sources) {
    const seen = new Set();
    let complete = false;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const rows = await entities[entity].list("id", PAGE_SIZE, page * PAGE_SIZE);
        if (!Array.isArray(rows) || rows.some((row) => typeof row?.id !== "string")) break;
        if (new Set(rows.map((row) => row.id)).size !== rows.length || rows.some((row) => seen.has(row.id))) break;
        for (const row of rows) {
          seen.add(row.id);
          if (row.deleted === true || row.is_active === false || row.active === false || row.legacy_compatibility === true) continue;
          const title = joined(titleOf(row)).slice(0, 240);
          if (!title) continue;
          const specification = joined(specs(row), row.sheet_length_inches && row.sheet_width_inches
            ? `${row.sheet_length_inches}x${row.sheet_width_inches} in` : "", row.thickness_inches,
            row.pole_stock_length_ft ? `${row.pole_stock_length_ft} ft stock` : "",
            row.units_per_box ? `${row.units_per_box} per box` : "").slice(0, 300);
          const rowTokens = new Set(tokens(joined(title, specification)));
          const overlap = query.filter((token) => rowTokens.has(token));
          if (query.some((token) => /\d/.test(token) && !rowTokens.has(token))) continue;
          const score = overlap.length / query.length;
          if (score < 0.75 || overlap.length === 0) continue;
          const amounts = pricesOf(row).filter(([basis]) => normalizeUnit(basis) === unit).map(([, cost]) => cost);
          if (amounts.length !== 1) continue;
          const cost = amounts[0];
          if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0 || cost > 10_000_000) continue;
          const cents = Math.round(cost * 100);
          if (!cents) continue;
          const sourceTab = tab || (row.pole_pricing_mode ? "extruded_metals_poles" : ["excavation_equipment", "attachment", "sub_attachment"].includes(row.material_type) ? "equipment" : "concrete_stone");
          evidence.push({
            source_type: "inventory_record", inventory_entity: entity, inventory_part_id: row.id,
            item_description: title, spec_text: specification, vendor_name: joined(row.supplier || row.vendor_name).slice(0, 200),
            url: `/MasterInventory?${new URLSearchParams({ src: sourceTab, q: title })}`,
            quoted_text: `${title}: $${(cents / 100).toFixed(2)} per ${unit}`,
            unit_cost_cents: cents, unit_label: unit, currency: "USD", checked_at: checkedAt,
            source_updated_at: typeof row.updated_date === "string" ? row.updated_date : null,
            verification_status: "verified", match_score: score, requires_match_confirmation: true,
          });
        }
        if (rows.length < PAGE_SIZE) { complete = true; break; }
      }
    } catch {
      // A missing source is not equivalent to a successful empty scan.
    }
    if (!complete) incompleteSources.push(entity);
  }
  evidence.sort((a, b) => b.match_score - a.match_score
    || a.item_description.localeCompare(b.item_description, "en")
    || a.inventory_entity.localeCompare(b.inventory_entity, "en") || a.inventory_part_id.localeCompare(b.inventory_part_id, "en"));
  return { evidence: evidence.slice(0, MAX_RESULTS), incomplete_sources: incompleteSources };
}
