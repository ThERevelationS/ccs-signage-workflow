import {
  createFoundationRecordWithRecovery,
  expectedFoundationFields,
  replaceFoundationFieldsIfUnchanged,
  sameFoundationValue,
} from "./opportunityFoundationPersistence.mjs";

const SOURCE_KEYS = new Set([
  "equipment", "substrates", "supplies", "vinyl", "sign_lighting", "sign_hardware",
  "labor_services", "sign_parts_supplies", "extruded_metals_poles", "concrete_stone",
]);
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const emailOf = (value) => String(value ?? "").trim().toLowerCase();
const PAGE_SIZE = 50;
const HARDWARE_TYPES = new Set([
  "standoff", "screw", "bolt", "nut", "washer", "anchor", "wedge_anchor", "drop_in_anchor",
  "toggle_bolt", "lag_screw", "threaded_rod", "bracket", "clip", "z_clip", "french_cleat",
  "hanger", "spacer", "rivet", "stud", "other",
]);
const UNIT_MODES = new Map([
  ["ea", "per_piece"], ["each", "per_piece"], ["per_piece", "per_piece"],
  ["box", "per_box"], ["per_box", "per_box"], ["pack", "per_pack"], ["per_pack", "per_pack"],
  ["ft", "per_foot"], ["per_foot", "per_foot"], ["roll", "per_roll"], ["per_roll", "per_roll"],
  ["gal", "per_gallon"], ["per_gallon", "per_gallon"], ["qt", "per_quart"], ["per_quart", "per_quart"],
  ["lb", "per_pound"], ["per_pound", "per_pound"], ["sf", "per_sqft"], ["per_sqft", "per_sqft"],
  ["sqft", "per_sqft"], ["per_linear_foot", "per_foot"], ["lf", "per_foot"],
  ["sheet", "per_sheet"], ["per_sheet", "per_sheet"], ["bag", "per_piece"], ["bags", "per_piece"],
  ["hr", "per_hour"], ["per_hour", "per_hour"], ["day", "per_day"], ["per_day", "per_day"],
  ["week", "per_week"], ["per_week", "per_week"], ["month", "per_month"], ["per_month", "per_month"],
  ["letter", "per_letter_flat"], ["per_letter_flat", "per_letter_flat"],
  ["per_raceway_foot", "per_raceway_foot"], ["job", "per_project_flat"], ["per_project_flat", "per_project_flat"],
  ["per_job", "per_project_flat"], ["flat", "per_project_flat"],
]);
const APPROVAL_TARGETS = new Map([
  ["labor_services", {
    entity: "LaborServiceInventory", nameField: "service_name", typeField: "service_category",
    types: new Set(["other"]),
    modes: ["per_hour", "per_day", "per_week", "per_month", "per_project_flat", "per_piece", "per_sqft"],
  }],
  ["extruded_metals_poles", {
    entity: "Inventory", typeField: "product_type",
    types: new Set(["Angle", "Channel", "Tube_Square", "Tube_Round", "Flat_Bar", "Round_Bar",
      "Sheet", "Plate", "I_Beam", "H_Beam", "Pipe", "Other"]),
    modes: ["per_foot", "per_piece", "per_pound", "per_sqft"],
  }],
  ["concrete_stone", {
    entity: "FoundationInventory", nameField: "material_name", typeField: "material_type",
    types: new Set(["brick_stone", "bagged_concrete"]), modes: ["per_piece"],
  }],
  ["equipment", {
    entity: "ChannelLetterInstallEquipment", nameField: "equipment_name", typeField: "equipment_type",
    types: new Set(["ladder", "scissor_lift", "boom_lift", "boom_truck", "scaffold", "truck", "car",
      "van", "flatbed", "hand_tool", "power_tool", "safety", "other"]),
    modes: ["per_hour", "per_day", "per_week", "per_month", "per_project_flat"],
  }],
  ["supplies", {
    entity: "ChannelLetterInstallInventory",
    modes: ["per_letter_flat", "per_raceway_foot", "per_project_flat"],
  }],
  ["sign_hardware", {
    entity: "SignHardwareInventory", typeField: "hardware_type", types: HARDWARE_TYPES,
    modes: ["per_piece", "per_box", "per_pack"],
  }],
  ["sign_lighting", {
    entity: "SignLightingInventory", typeField: "lighting_type",
    types: new Set(["led_module", "led_strip", "led_neon", "power_supply", "led_driver",
      "transformer", "ballast", "fluorescent_tube", "neon_tube", "photocell", "timer", "wire", "connector", "other"]),
    modes: ["per_piece", "per_foot", "per_roll", "per_box"],
  }],
  ["sign_parts_supplies", {
    entity: "SignPartsSuppliesInventory", typeField: "category",
    types: new Set(["trim_cap", "returns", "retainer", "j_bar", "raceway_cover", "edge_trim", "paint_ink",
      "primer", "adhesive_sealant", "tape", "abrasive_blade", "cleaner_solvent", "ppe_safety", "shop_consumable", "other"]),
    modes: ["per_piece", "per_foot", "per_roll", "per_box", "per_gallon", "per_quart", "per_pound", "per_sqft"],
  }],
  ["vinyl", {
    entity: "VinylInventory", nameField: "vinyl_name", typeField: "vinyl_category",
    types: new Set(["cast", "calendered", "intermediate", "translucent", "reflective", "perforated_window",
      "etched_glass", "fluorescent", "metallic", "carbon_fiber", "chrome", "magnetic", "wrap_film",
      "print_media", "laminate", "transfer_tape", "application_tape", "specialty"]),
    modes: ["per_roll", "per_sqft", "per_foot"],
  }],
  ["substrates", {
    entity: "DimensionalLetterMaterial", nameField: "material_name", typeField: "material_type",
    types: new Set(["acrylic", "pvc", "aluminum_composite", "aluminum_solid", "aluminum_sheet", "steel_sheet",
      "stainless_sheet", "galvanized_sheet", "polycarbonate", "styrene", "coroplast", "gatorboard",
      "wood", "mdf", "hdu", "foam", "other"]),
    modes: ["per_sheet"],
  }],
]);

const METAL_TYPES = ["Aluminum", "Steel", "Stainless_Steel", "Galvanized_Steel", "Brass", "Copper", "Plastic", "Other"];
const INSTALL_TYPES = ["flush_mount", "halo_lit", "raceway", "dimensional_lettering", "backer", "all"];
const REVIEW_INPUTS = {
  equipment: [["ownership", "Ownership", ["rented"]], ["delivery_pickup_cost", "Delivery + pickup (USD)", "number"]],
  supplies: [["applies_to", "Installation type", INSTALL_TYPES]],
  vinyl: [["roll_width_inches", "Roll width (in)", "number"], ["roll_length_yards", "Roll length (yd)", "number"]],
  substrates: [["sheet_length_inches", "Sheet length (in)", "number"], ["sheet_width_inches", "Sheet width (in)", "number"],
    ["thickness_inches", "Thickness (in)", "number"], ["yield_factor", "Usable yield (0 to 1)", "number"],
    ["needs_painting", "Requires painting", ["yes", "no"]]],
  labor_services: [["minimum_charge", "Minimum charge (USD)", "number"]],
  extruded_metals_poles: [["size", "Stock size", "text"], ["standard_length", "Stock length (ft)", "number"],
    ["thickness_gauge", "Thickness or gauge", "text", false]],
  concrete_stone: [["brick_length_inches", "Unit length (in)", "number", true, ["brick_stone"]],
    ["brick_width_inches", "Unit width (in)", "number", true, ["brick_stone"]],
    ["brick_height_inches", "Unit height (in)", "number", true, ["brick_stone"]]],
};

function reviewOptions() {
  return Object.fromEntries([...APPROVAL_TARGETS].map(([key, target]) => [key, {
    modes: target.modes, types: [...(target.types || [])],
    typeKey: target.typeField === "material_type" ? "material_type" : "product_type",
    inputs: [
      ...(key === "extruded_metals_poles" ? [["material_type", "Stock material", METAL_TYPES]] : []),
      ...(REVIEW_INPUTS[key] || []),
    ],
  }]));
}

function text(value, max, label) {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > max) throw bad(`Invalid ${label}.`);
  return value.trim();
}

function proposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("Part details are required.");
  const fields = {
    name: 120, description: 500, target_source_key: 64, material_type: 120, product_type: 120,
    unit_type: 40, supplier: 120, vendor_url: 1000, mfg_part_number: 120, notes: 1000, image_url: 1000,
  };
  const row = Object.fromEntries(Object.entries(fields).map(([key, max]) => [key, text(input[key], max, key)]));
  const cost = input.cost_per_unit;
  if (!row.name || !row.unit_type || !SOURCE_KEYS.has(row.target_source_key)
    || typeof cost !== "number" || !Number.isFinite(cost) || cost < 0 || cost > 10_000_000) {
    throw bad("Enter a part name, inventory category, unit, and nonnegative unit cost.");
  }
  for (const field of ["vendor_url", "image_url"]) {
    if (!row[field]) continue;
    const url = URL.canParse(row[field]) ? new URL(row[field]) : null;
    if (!url || url.protocol !== "https:" || url.username || url.password) throw bad(`${field} must be an HTTPS URL.`);
  }
  return { ...row, cost_per_unit: cost };
}

function catalogFields(target, proposed, body, key) {
  const mode = UNIT_MODES.get(proposed.unit_type.toLowerCase());
  const type = target.typeField === "material_type" ? proposed.material_type : proposed.product_type;
  const packaged = mode === "per_box" || mode === "per_pack";
  const packSize = body.units_per_box;
  if (!target.modes.includes(mode) || (target.types && !target.types.has(type))
    || (packaged && (!Number.isSafeInteger(packSize) || packSize < 1))) {
    throw bad("Choose a supported item type and pricing unit, with the units per package for boxes and packs.");
  }
  const catalog = {
    [target.nameField || "item_name"]: proposed.name, ...(target.typeField ? { [target.typeField]: type } : {}),
    supplier: proposed.supplier, image_url: proposed.image_url, creation_request_key: key,
    notes: [proposed.description, proposed.notes, proposed.vendor_url].filter(Boolean).join("\n"),
  };
  const positive = (field) => {
    const value = body[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw bad(`Enter a positive ${field.replaceAll("_", " ")}.`);
    return value;
  };
  const withPartNumber = [catalog.notes, proposed.mfg_part_number && `Mfg part #: ${proposed.mfg_part_number}`].filter(Boolean).join("\n");
  if (target.entity === "LaborServiceInventory") {
    const minimum = body.minimum_charge;
    if (typeof minimum !== "number" || !Number.isFinite(minimum) || minimum < 0 || minimum > 10_000_000) {
      throw bad("Enter a nonnegative minimum charge, including zero when there is no minimum.");
    }
    const pricingMode = { per_project_flat: "per_job", per_piece: "per_unit" }[mode] || mode;
    return {
      service_name: proposed.name, service_category: type, pricing_mode: pricingMode,
      default_rate: proposed.cost_per_unit, minimum_charge: minimum, vendor_name: proposed.supplier,
      description: proposed.description, notes: [withPartNumber, proposed.image_url].filter(Boolean).join("\n"),
      creation_request_key: key,
    };
  }
  if (target.entity === "Inventory") {
    const size = text(body.size, 120, "stock size");
    if (!size || !METAL_TYPES.includes(proposed.material_type)
      || body.is_pole === true) {
      throw bad("Choose a stock material and enter its size. Pole eligibility must be set in the catalog.");
    }
    return {
      material_type: proposed.material_type, product_type: type, size,
      thickness_gauge: text(body.thickness_gauge, 60, "thickness or gauge"), standard_length: positive("standard_length"),
      unit_type: mode, cost_per_unit: proposed.cost_per_unit, supplier: proposed.supplier, image_url: proposed.image_url,
      notes: [proposed.name, withPartNumber].filter(Boolean).join("\n"), is_pole: false, creation_request_key: key,
    };
  }
  if (target.entity === "FoundationInventory") {
    if (type === "bagged_concrete") {
      // Bagged concrete prices per bag with no dimensional inputs (2026-12-15).
      return {
        ...catalog, material_description: proposed.description, unit: "bag", cost_per_unit: proposed.cost_per_unit,
        notes: withPartNumber, show_in_foundation: true,
      };
    }
    return {
      ...catalog, material_description: proposed.description, unit: "each", cost_per_unit: proposed.cost_per_unit,
      brick_length_inches: positive("brick_length_inches"), brick_width_inches: positive("brick_width_inches"),
      brick_height_inches: positive("brick_height_inches"), notes: withPartNumber, show_in_foundation: true,
    };
  }
  if (target.entity === "ChannelLetterInstallEquipment") {
    const delivery = body.delivery_pickup_cost;
    if (body.ownership !== "rented" || typeof delivery !== "number" || !Number.isFinite(delivery)
      || delivery < 0 || delivery > 10_000_000) {
      throw bad("Confirm rented equipment and enter a nonnegative delivery and pickup cost.");
    }
    const costField = mode === "per_project_flat" ? "cost_flat" : `cost_${mode}`;
    return {
      equipment_name: proposed.name, equipment_type: type, ownership: "rented", rental_company: proposed.supplier,
      pricing_mode: mode, [costField]: proposed.cost_per_unit, delivery_pickup_cost: delivery,
      is_default_for_height: false, is_primary_owned: false, creation_request_key: key,
      notes: [catalog.notes, proposed.mfg_part_number && `Mfg part #: ${proposed.mfg_part_number}`, proposed.image_url].filter(Boolean).join("\n"),
    };
  }
  if (target.entity === "ChannelLetterInstallInventory") {
    const appliesTo = body.applies_to;
    if (!INSTALL_TYPES.includes(appliesTo)
      || (mode === "per_raceway_foot" && appliesTo !== "raceway")) {
      throw bad("Choose the installation type; raceway-foot pricing requires raceway.");
    }
    const costField = { per_letter_flat: "cost_per_letter", per_raceway_foot: "cost_per_foot", per_project_flat: "cost_flat" }[mode];
    return {
      ...catalog, pricing_mode: mode, [costField]: proposed.cost_per_unit, is_default: false,
      applies_to: appliesTo, applies_to_list: appliesTo === "all" ? [] : [appliesTo],
      notes: [catalog.notes, proposed.mfg_part_number && `Mfg part #: ${proposed.mfg_part_number}`].filter(Boolean).join("\n"),
    };
  }
  if (target.entity === "VinylInventory") {
    const pricingMode = mode === "per_foot" ? "per_linear_foot" : mode;
    return {
      ...catalog, supplier_sku: proposed.mfg_part_number, roll_width_inches: positive("roll_width_inches"),
      roll_length_yards: positive("roll_length_yards"),
      pricing_mode: pricingMode, [`cost_${pricingMode}`]: proposed.cost_per_unit,
    };
  }
  if (target.entity === "DimensionalLetterMaterial") {
    const yieldFactor = positive("yield_factor");
    if (yieldFactor > 1 || typeof body.needs_painting !== "boolean") {
      throw bad("Enter a yield factor greater than zero and at most one, and confirm whether painting is required.");
    }
    return {
      ...catalog, notes: [catalog.notes, proposed.mfg_part_number && `Mfg part #: ${proposed.mfg_part_number}`].filter(Boolean).join("\n"),
      sheet_length_inches: positive("sheet_length_inches"), sheet_width_inches: positive("sheet_width_inches"),
      thickness_inches: positive("thickness_inches"), yield_factor: yieldFactor, needs_painting: body.needs_painting,
      allow_laser: false, cost_per_sheet: proposed.cost_per_unit,
    };
  }
  return {
    ...catalog, supplier_sku: proposed.mfg_part_number, pricing_mode: mode, cost_per_unit: proposed.cost_per_unit,
    units_per_box: packaged ? packSize : 1,
  };
}

async function list(entity, query, limit, offset = 0) {
  const rows = await entity.filter(query, "-created_date", limit, offset);
  if (!Array.isArray(rows) || rows.some((row) => !row?.id ||
    Object.entries(query).some(([key, value]) => row[key] !== value))) {
    throw new Error("Inventory request lookup could not be verified.");
  }
  return rows;
}

async function get(entity, id) {
  try {
    const row = await entity.get(id);
    if (row?.id === id) return row;
  } catch (error) {
    if (Number(error?.status ?? error?.response?.status) !== 404) throw error;
  }
  throw bad("Record not found.", 404);
}

async function partOrigin(entities, partId, requestedEstimateId, approvedInventory = null) {
  const part = await get(entities.BuilderPart, partId);
  if (!part.builder_product_id || part.is_active === false
    || !["manual", "manual_addon"].includes(part.builder_sync_state)
    || part.inventory_link_state !== "manual"
    || (part.inventory_item_id && (part.inventory_item_id !== approvedInventory?.id || part.inventory_entity !== approvedInventory?.entity))) {
    throw bad("Only active, unlinked manual Parts can be submitted.", 409);
  }
  const product = await get(entities.BuilderProduct, part.builder_product_id);
  if (!product.estimate_id || (requestedEstimateId && product.estimate_id !== requestedEstimateId)) {
    throw bad("The Part is not on the supplied estimate.", 409);
  }
  const estimate = await get(entities.AllInOneEstimate, product.estimate_id);
  const lines = estimate.line_items?.filter((line) => line.builder_product_id === product.id);
  if (!lines?.length) {
    throw bad("The Part is no longer on an estimate product.", 409);
  }
  if (lines.some(line => String(line.price_acceptance_pending?.key || "").trim())) {
    throw bad("Finish the pending Product save before using this Part for inventory.", 409);
  }
  return { part, estimateId: estimate.id };
}

async function hints(entities, proposed, excludedId) {
  const target = APPROVAL_TARGETS.get(proposed?.target_source_key);
  if (!target) return { duplicate_hints: [], duplicate_scan_complete: false };
  const tokens = (value) => new Set(String(value ?? "").toLowerCase().match(/[a-z0-9]+/g) || []);
  const wanted = tokens(proposed.name);
  const matches = [];
  let complete = false;
  const seen = new Set();
  try {
    for (let page = 0; page < 3; page++) {
      const rows = await entities[target.entity].list("id", 100, page * 100);
      if (!Array.isArray(rows) || rows.some((row) => typeof row?.id !== "string" || !row.id || seen.has(row.id))
        || new Set(rows.map((row) => row.id)).size !== rows.length) break;
      for (const row of rows) {
        seen.add(row.id);
        if (row.id === excludedId || row.is_active === false || row.deleted === true || row.legacy_compatibility === true) continue;
        const name = target.entity === "Inventory"
          ? [row.material_type, row.product_type, row.size].filter(Boolean).join(" ")
          : row[target.nameField || "item_name"];
        const actual = tokens(name);
        const overlap = [...wanted].filter((token) => actual.has(token)).length;
        const score = overlap / Math.max(wanted.size, actual.size, 1);
        if (score >= 0.5) matches.push({ id: row.id, name, score });
      }
      if (rows.length < 100) { complete = true; break; }
    }
  } catch {
    // A failed advisory scan is not a verified absence of duplicates.
  }
  matches.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { duplicate_hints: matches.slice(0, 5), duplicate_scan_complete: complete };
}

function changeRequest(entity, row, patch, validateChange) {
  return replaceFoundationFieldsIfUnchanged({
    entity, recordId: row.id, expectedFields: expectedFoundationFields(row, patch), nextFields: patch,
    validateChange,
  });
}

async function approveRequest({ entities, entity, body, actor, now }) {
  const id = text(body.id, 128, "request ID");
  if (!id) throw bad("Request ID is required.");
  let row = await get(entity, id);
  if (row.status === "approved") {
    return { request: row, ...await hints(entities, row.proposed, row.created_inventory_id) };
  }
  if (row.status !== "pending") throw bad("Only pending requests can be approved.", 409);
  const key = `inventory-part-request:${id}`;
  let claim = row.approval_pending;
  if (claim && body.expected_catalog != null) throw bad("Approval already started. Reload the request to resume it.", 409);
  const proposed = claim ? claim.proposed : proposal({ ...row.proposed, ...body.proposed });
  const target = APPROVAL_TARGETS.get(proposed?.target_source_key);
  if (!target) throw bad("This inventory category is not supported for approval yet.");
  const inventory = entities[target.entity];
  const lookup = () => list(inventory, { creation_request_key: key }, 2);
  let item;
  if (!claim) {
    const catalog = catalogFields(target, proposed, body, key);
    if (body.expected_catalog != null && !sameFoundationValue(body.expected_catalog, catalog)) {
      throw bad("Approval details changed. Preview the request again.", 409);
    }
    if (row.source_builder_part_id) await partOrigin(entities, row.source_builder_part_id, row.estimate_id);
    claim = { token: crypto.randomUUID(), proposed, catalog, actor, reviewed_at: now() };
    row = await changeRequest(entity, row, { approval_pending: claim }, ({ current }) => {
      if (current.status !== "pending" || current.approval_pending) throw bad("Another decision is in progress.", 409);
    });
    if (row.approval_pending?.token !== claim.token) throw bad("Approval claim could not be verified.", 409);
    ({ record: item } = await createFoundationRecordWithRecovery({
      entity: inventory, data: catalog, readMatches: lookup, label: "Approved inventory item",
    }));
  } else {
    // Only the winning claim may issue a create. Recovery can read and link, but
    // cannot issue another create when the first attempt's outcome is unknown.
    const matches = await lookup();
    if (matches.length !== 1) throw bad("Approval needs reconciliation before continuing. No new inventory item was created by this retry.", 409);
    [item] = matches;
  }
  if (item?.creation_request_key !== key || !item.id || claim?.catalog?.creation_request_key !== key
    || !Object.entries(claim.catalog).every(([field, value]) => sameFoundationValue(item[field], value))) {
    throw bad("The approved inventory item could not be verified.", 409);
  }
  if (row.source_builder_part_id) {
    const { part } = await partOrigin(entities, row.source_builder_part_id, row.estimate_id, { id: item.id, entity: target.entity });
    const patch = { inventory_entity: target.entity, inventory_item_id: item.id, inventory_item_name: String(item[target.nameField || "item_name"] || "").slice(0, 120), manual_cost_override: true };
    await changeRequest(entities.BuilderPart, part, patch, ({ current }) => {
      if (current.builder_product_id !== part.builder_product_id || current.is_active === false
        || !["manual", "manual_addon"].includes(current.builder_sync_state) || current.inventory_link_state !== "manual"
        || (current.inventory_item_id && (current.inventory_item_id !== item.id || current.inventory_entity !== target.entity))) {
        throw bad("The source Part changed. No inventory link was overwritten.", 409);
      }
    });
  }
  const request = await changeRequest(entity, row, {
    status: "approved", proposed: claim.proposed, reviewer_email: claim.actor, reviewed_at: claim.reviewed_at,
    created_inventory_entity: target.entity, created_inventory_id: item.id,
  }, ({ current }) => {
    if (current.status !== "pending" || current.approval_pending?.token !== claim.token) {
      throw bad("The approval claim changed. Reload the request.", 409);
    }
  });
  return { request, ...await hints(entities, request.proposed, item.id) };
}

export async function runInventoryPartRequest({ entities, user, body, now = () => new Date().toISOString() }) {
  const actor = emailOf(user?.email);
  if (!actor) throw bad("Authentication required.", 401);
  const admin = user.role === "admin";
  const action = body?.action;
  const entity = entities.InventoryPartRequest;
  if (action === "review" || action === "preview_approval") {
    if (!admin) throw bad("Admin access required.", 403);
    const id = text(body.id, 128, "request ID");
    if (!id) throw bad("Request ID is required.");
    const row = await get(entity, id);
    if (row.status !== "pending") throw bad("Only pending requests can be reviewed.", 409);
    if (action === "review") return {
      request: row, options: reviewOptions(),
      unit_mode: UNIT_MODES.get(String(row.proposed?.unit_type ?? "").toLowerCase()) || "",
      ...await hints(entities, row.approval_pending?.proposed || row.proposed),
    };
    if (row.approval_pending) throw bad("Approval already started. Reload the request to resume it.", 409);
    const proposed = proposal({ ...row.proposed, ...body.proposed });
    const target = APPROVAL_TARGETS.get(proposed.target_source_key);
    if (!target) throw bad("This inventory category is not supported for approval yet.");
    const catalog = catalogFields(target, proposed, body, `inventory-part-request:${id}`);
    if (row.source_builder_part_id) await partOrigin(entities, row.source_builder_part_id, row.estimate_id);
    return { catalog, ...await hints(entities, proposed) };
  }
  if (action === "approve") {
    if (!admin) throw bad("Admin access required.", 403);
    return approveRequest({ entities, entity, body, actor, now });
  }
  if (action === "list_mine" || action === "list_pending") {
    if (action === "list_pending" && !admin) throw bad("Admin access required.", 403);
    const offset = body.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) throw bad("Invalid list offset.");
    const query = action === "list_mine" ? { requested_by_email: actor } : { status: "pending" };
    if (action === "list_mine" && body.id != null) {
      const id = text(body.id, 128, "request ID");
      if (!id) throw bad("Request ID is required.");
      query.id = id;
    }
    if (action === "list_mine" && body.source_builder_part_id != null) {
      const partId = text(body.source_builder_part_id, 128, "source Part");
      if (!partId) throw bad("Source Part is required.");
      query.source_builder_part_id = partId;
    }
    const rows = await list(entity, query, PAGE_SIZE + 1, offset);
    return { requests: rows.slice(0, PAGE_SIZE), next_offset: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null };
  }

  if (action === "submit") {
    const partId = text(body.source_builder_part_id, 128, "source Part");
    const requestedEstimateId = text(body.estimate_id, 128, "estimate");
    const requestId = text(body.request_id, 64, "submission ID");
    if (!/^[a-zA-Z0-9_-]{16,64}$/.test(requestId)) throw bad("A stable submission ID is required.");
    if (!partId && requestedEstimateId) throw bad("Estimate origin requires a source Part.");
    const key = `inventory-request:${actor}:${requestId}`;
    const lookup = () => list(entity, { creation_request_key: key }, 10);
    // Concurrent submits sharing one submission ID can each create a row before any
    // recovery read sees the others — the store offers no uniqueness constraint. When
    // duplicates surface, every caller converges on the same deterministic survivor and
    // CAS-voids the identical pending losers. Terminal rows (withdrawn/rejected) are inert
    // and never block resolution — including rows a concurrent resolver already voided.
    // The loop re-reads after voiding so rows that become visible late still converge.
    const resolveDuplicates = async (initialRows) => {
      let rows = initialRows;
      for (let round = 0; round < 5; round += 1) {
        const inert = (row) => (row.status === "withdrawn" || row.status === "rejected") && !row.created_inventory_id;
        const candidates = rows.filter((row) => row.status === "pending" && !row.approval_pending && !row.created_inventory_id);
        const blockers = rows.filter((row) => !inert(row) && !candidates.includes(row));
        if (blockers.length || !candidates.length) return null;
        const sorted = [...candidates].sort((a, b) => {
          const ca = String(a.created_date || "￿");
          const cb = String(b.created_date || "￿");
          if (ca !== cb) return ca < cb ? -1 : 1;
          return String(a.id) < String(b.id) ? -1 : 1;
        });
        const survivor = sorted[0];
        const identical = (row) => emailOf(row.requested_by_email) === emailOf(survivor.requested_by_email)
          && (row.source_builder_part_id || "") === (survivor.source_builder_part_id || "");
        if (!sorted.every(identical)) return null;
        if (sorted.length === 1) return survivor;
        for (const loser of sorted.slice(1)) {
          await entity.updateMany({ id: loser.id, updated_date: loser.updated_date }, {
            $set: {
              status: "withdrawn",
              decision_note: `Duplicate of submission ${survivor.id}; voided automatically. The identical request is still pending.`,
              reviewed_at: now(),
            },
          }).catch((err) => {
            console.warn("[inventoryPartRequest] duplicate void write failed; the resolution loop retries it next round", err);
            return null;
          });
        }
        // Let racer writes become visible before re-evaluating — immediate re-reads can
        // miss rows created milliseconds ago, stranding them outside every resolution set.
        await new Promise((resolve) => setTimeout(resolve, 150 + round * 150));
        rows = await lookup();
      }
      return null;
    };
    let matching = await lookup();
    if (matching.length > 1) {
      const survivor = await resolveDuplicates(matching);
      if (!survivor) throw bad("Multiple matching requests need review.", 409);
      matching = [survivor];
    }
    if (matching.length === 1) {
      if ((matching[0].source_builder_part_id || "") !== partId
        || (requestedEstimateId && matching[0].estimate_id !== requestedEstimateId)) {
        throw bad("Submission ID is already in use.", 409);
      }
      return { request: matching[0], reused: true, ...await hints(entities, matching[0].proposed, matching[0].created_inventory_id) };
    }

    let data;
    let readMatches = lookup;
    if (partId) {
      const { part, estimateId } = await partOrigin(entities, partId, requestedEstimateId);
      const meta = part.builder_data?.one_off_part;
      // The linked Part supplies the price and evidence, not the request body.
      const proposed = proposal({
        ...meta, name: part.part_name, unit_type: part.unit, cost_per_unit: part.frozen_unit_cost,
        target_source_key: meta?.categoryKey || part.builder_data?.catalog_category || body.proposed?.target_source_key,
      });
      data = {
        proposed, source_builder_part_id: partId, estimate_id: estimateId,
        price_evidence: Array.isArray(part.price_evidence) ? part.price_evidence : [],
      };
      readMatches = () => list(entity, { source_builder_part_id: partId, status: "pending" }, 2);
    } else {
      data = { proposed: proposal(body.proposed) };
    }
    let record;
    let status;
    try {
      ({ record, status } = await createFoundationRecordWithRecovery({
        entity, readMatches, label: "Inventory part request",
        data: {
          ...data, status: "pending", creation_request_key: key, requested_by_email: actor,
          requested_by_name: String(user.full_name || user.name || actor).slice(0, 120), requested_at: now(),
        },
      }));
    } catch (error) {
      if (error?.code !== "OPPORTUNITY_FOUNDATION_CREATE_AMBIGUOUS") throw error;
      // The create raced a concurrent twin: identical rows exist. Heal them deterministically
      // rather than leaving duplicates for manual review.
      const rows = await lookup();
      const survivor = rows.length === 1 ? rows[0] : rows.length > 1 ? await resolveDuplicates(rows) : null;
      if (!survivor) throw bad("Multiple matching requests need review.", 409);
      record = survivor;
      status = "reused";
    }
    if (record.requested_by_email !== actor) throw bad("A request for this Part is already pending.", 409);
    return { request: record, reused: status !== "created", ...await hints(entities, record.proposed, record.created_inventory_id) };
  }

  if (action === "reject" || action === "withdraw") {
    if (action === "reject" && !admin) throw bad("Admin access required.", 403);
    const id = text(body.id, 128, "request ID");
    if (!id) throw bad("Request ID is required.");
    const row = await get(entity, id);
    if (action === "withdraw" && emailOf(row.requested_by_email) !== actor) throw bad("Record not found.", 404);
    const status = action === "reject" ? "rejected" : "withdrawn";
    const note = text(body.decision_note, 1000, "decision note");
    if (action === "reject" && !note) throw bad("A rejection reason is required.");
    if (row.status === status && row.reviewer_email === actor && (row.decision_note || "") === note) return { request: row };
    if (row.status !== "pending" || row.approval_pending) throw bad("Only pending requests without an approval in progress can be changed.", 409);
    const patch = { status, reviewer_email: actor, reviewed_at: now(), decision_note: note };
    const request = await replaceFoundationFieldsIfUnchanged({
      entity, recordId: id, expectedFields: expectedFoundationFields(row, patch), nextFields: patch,
      validateChange: ({ current }) => {
        if (current.status !== "pending" || current.approval_pending || current.requested_by_email !== row.requested_by_email) {
          throw bad("The request changed while saving. Reload and try again.", 409);
        }
      },
    });
    return { request };
  }
  throw bad("Unsupported inventory request action.");
}
