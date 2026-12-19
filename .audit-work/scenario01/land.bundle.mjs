// src/components/masterInventory/inventoryNormalization.js
var STRICT_SIGNED_DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
var STRICT_UNSIGNED_EXPONENT = /^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
var strictNumber = (value, { unsignedExponent = false } = {}) => {
  if (typeof value !== "number" && (typeof value !== "string" || !(unsignedExponent ? STRICT_UNSIGNED_EXPONENT : STRICT_SIGNED_DECIMAL).test(value.trim()))) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
var inventoryNonnegativeNumber = (value) => {
  const number = strictNumber(value);
  return number !== null && number >= 0 ? number : null;
};
var inventoryPositiveNumber = (value) => {
  const number = strictNumber(value, { unsignedExponent: true });
  return number !== null && number > 0 ? number : null;
};

// src/components/estimator/foundation/landscapeMaterials.js
var LANDSCAPE_MATERIALS = [
  { key: "dirt", label: "Dirt (Eraser)", color: "#a1866f", cost_per_sqft: 0 },
  { key: "grass", label: "Grass", color: "#4ade80", cost_per_sqft: 0.75 },
  { key: "concrete", label: "Concrete", color: "#cbd5e1", cost_per_sqft: 8 },
  { key: "asphalt", label: "Asphalt", color: "#475569", cost_per_sqft: 5 },
  { key: "gravel", label: "Gravel", color: "#94a3b8", cost_per_sqft: 2.25 },
  { key: "sand", label: "Sand", color: "#fcd34d", cost_per_sqft: 1.75 },
  { key: "mulch", label: "Mulch", color: "#92400e", cost_per_sqft: 1.25 },
  { key: "wood_decking", label: "Wood Decking", color: "#d97706", cost_per_sqft: 14 },
  { key: "water", label: "Water", color: "#38bdf8", cost_per_sqft: 6 },
  // O-069 (CMP-F02) -- additional sqft-priced site materials. These bill by
  // coverage like the base set; per-count objects (trees, lights, boulders)
  // need a count-priced model -- they are intentionally absent rather than
  // billed per square foot.
  { key: "pavers", label: "Pavers", color: "#a8a29e", cost_per_sqft: 12 },
  { key: "flagstone", label: "Flagstone", color: "#b45309", cost_per_sqft: 16, pattern: "stone" },
  { key: "river_rock", label: "River Rock", color: "#78716c", cost_per_sqft: 3.5, pattern: "pebble" },
  { key: "sod", label: "Sod (installed)", color: "#16a34a", cost_per_sqft: 1.5, pattern: "grass" },
  { key: "artificial_turf", label: "Artificial Turf", color: "#059669", cost_per_sqft: 11, pattern: "turf" },
  { key: "ground_cover", label: "Ground Cover", color: "#65a30d", cost_per_sqft: 4, pattern: "foliage" },
  { key: "planting_bed", label: "Planting Bed", color: "#7c3f00", cost_per_sqft: 6, pattern: "soil" }
];
var patternForKey = (key) => LANDSCAPE_MATERIALS.find((m) => m.key === key)?.pattern ?? null;
var materialByKey = (key) => LANDSCAPE_MATERIALS.find((m) => m.key === key);
var configuredMaterialPrice = (key, overrides) => {
  const ov = isRecord(overrides) ? overrides[key] : null;
  const up = ov ? Number(ov.unit_price) : null;
  if (Number.isFinite(up) && up >= 0) return { rate: up, catalog_id: typeof ov.catalog_id === "string" && ov.catalog_id !== "" ? ov.catalog_id : null, configured: true };
  return { rate: null, catalog_id: null, configured: false };
};
var verificationForKey = (key) => {
  const m = LANDSCAPE_ASSET_MANIFEST?.materials?.find((e) => e.key === key) || LANDSCAPE_ASSET_MANIFEST?.visual_objects?.find((e) => e.key === key);
  return m?.verification ?? null;
};
var LANDSCAPE_VISUAL_OBJECTS = [
  { key: "tree", label: "Tree", color: "#166534", height_inches: 96, radius_inches: 24 },
  { key: "shrub", label: "Shrub", color: "#15803d", height_inches: 18, radius_inches: 12 },
  { key: "light", label: "Light", color: "#f59e0b", height_inches: 72, radius_inches: 2 },
  { key: "boulder", label: "Boulder", color: "#57534e", height_inches: 30, radius_inches: 18 }
];
var VISUAL_PREFIX = "visual:";
var isVisualCellKey = (key) => typeof key === "string" && key.startsWith(VISUAL_PREFIX);
var visualObjectByKey = (key) => isVisualCellKey(key) ? LANDSCAPE_VISUAL_OBJECTS.find((o) => o.key === key.slice(VISUAL_PREFIX.length)) : void 0;
var LANDSCAPE_COUNT_OBJECTS = [
  { key: "tree", label: "Tree", unit_cost: 350, height_inches: 96, radius_inches: 24 },
  { key: "shrub", label: "Shrub", unit_cost: 45, height_inches: 18, radius_inches: 12 },
  { key: "light", label: "Light", unit_cost: 120, height_inches: 72, radius_inches: 2 },
  { key: "boulder", label: "Boulder", unit_cost: 180, height_inches: 30, radius_inches: 18 },
  // O-069 (CMP-F02) -- additional placed-object types: grass clumps / flower
  // beds / small rocks / a fountain bill by authored unit_cost per placed
  // object (count-priced, NOT sqft coverage -- the same count-priced model
  // the base objects use).
  { key: "grass_clump", label: "Grass clump", unit_cost: 12, height_inches: 12, radius_inches: 6 },
  { key: "flower_bed", label: "Flower bed", unit_cost: 65, height_inches: 14, radius_inches: 10 },
  { key: "small_rock", label: "Small rock", unit_cost: 25, height_inches: 10, radius_inches: 8 },
  { key: "fountain", label: "Fountain", unit_cost: 850, height_inches: 54, radius_inches: 22 }
];
var countObjectByKey = (key) => LANDSCAPE_COUNT_OBJECTS.find((o) => o.key === key);
var LANDSCAPE_BORDER_TYPES = [
  { key: "steel_edging", label: "Steel edging", cost_per_ft: 4.5 },
  { key: "plastic_edging", label: "Plastic edging", cost_per_ft: 1.75 },
  { key: "brick_border", label: "Brick border", cost_per_ft: 8 },
  { key: "concrete_curb", label: "Concrete curb", cost_per_ft: 12 }
];
var borderTypeByKey = (key) => LANDSCAPE_BORDER_TYPES.find((b) => b.key === key);
var GRID_COLS = 24;
var GRID_ROWS = 16;
var LANDSCAPE_ASSET_MANIFEST = Object.freeze({
  license_policy: "CC0 or shop-licensed, individually curated per object type -- no blanket packs",
  source_kind: "procedural shop-authored primitives",
  materials: LANDSCAPE_MATERIALS.map((m) => ({
    key: m.key,
    label: m.label,
    kind: "billable material",
    source: "shop-authored color tile",
    license: "shop-authored",
    // O-075 (CMP-F08) -- manifest metadata: author/provenance, original scale,
    // preview, optimized-file hash, bounds/pivot, and a fallback representation.
    // Shop-authored primitives carry the primitive itself as the fallback.
    author: "shop",
    original_scale_inches: null,
    preview: null,
    file_hash: null,
    bounds_inches: null,
    pivot: "center-bottom",
    fallback: "color tile",
    // O-077 (CMP-F10) -- asset-verification checklist: procedural primitives
    // have no textures/CORS/foliage (not_applicable) but scale comes from the
    // authored material coverage (verified). Re-check when real assets land.
    verification: {
      transparent_foliage: "not_applicable",
      shadows: "procedural",
      scale: "verified",
      thumbnail: "procedural",
      cors: "not_applicable",
      unavailable_asset: "not_applicable",
      low_power_fallback: "procedural-fallback"
    }
  })),
  visual_objects: LANDSCAPE_VISUAL_OBJECTS.map((o) => ({
    key: o.key,
    label: o.label,
    kind: "decorative object",
    source: "shop-authored primitive shape",
    license: "shop-authored",
    author: "shop",
    original_scale_inches: o.height_inches ?? null,
    preview: null,
    file_hash: null,
    bounds_inches: o.height_inches != null && o.radius_inches != null ? { h: o.height_inches, r: o.radius_inches } : null,
    pivot: "center-bottom",
    fallback: "primitive shape",
    verification: {
      transparent_foliage: "not_applicable",
      shadows: "procedural",
      scale: "verified",
      thumbnail: "procedural",
      cors: "not_applicable",
      unavailable_asset: "not_applicable",
      low_power_fallback: "procedural-fallback"
    }
  }))
});
var isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function landscapeInputIssues(landscape) {
  const issues = [];
  if (landscape === void 0 || landscape === null) return issues;
  const add = (field, code, message) => issues.push({
    kind: "landscape",
    index: null,
    componentId: null,
    field,
    code,
    message: `Landscape: ${message}`
  });
  const rawCells = landscape.cells;
  const cells = isRecord(rawCells) ? rawCells : null;
  if (rawCells !== void 0 && rawCells !== null && cells === null) {
    add(
      "cells",
      "landscape_cells_unavailable",
      "the recorded site grid is malformed  -  -  -  -  -  -  - ? repair or clear it before repricing"
    );
    return issues;
  }
  const painted = Object.entries(cells || {}).filter(([, key]) => key && key !== "dirt");
  if (!painted.length) return issues;
  if (inventoryPositiveNumber(landscape.cell_size_inches) === null) {
    add(
      "cell_size_inches",
      "landscape_cell_size_unavailable",
      "record a finite, positive cell size in inches before repricing site materials"
    );
  }
  const reported = /* @__PURE__ */ new Set();
  for (const [, key] of painted) {
    if (reported.has(key)) continue;
    reported.add(key);
    if (isVisualCellKey(key)) {
      if (!visualObjectByKey(key)) {
        add(
          "cells",
          "landscape_visual_unavailable",
          `decorative object ${JSON.stringify(key)} is not in the visual catalog -- pick a listed object or erase it before repricing`
        );
      }
      continue;
    }
    const mat = materialByKey(key);
    if (!mat) {
      add(
        "cells",
        "landscape_material_unavailable",
        `site material ${JSON.stringify(key)} is not in the landscape catalog  -  -  -  -  -  -  - ? pick a catalog material or erase it before repricing`
      );
    } else if (inventoryNonnegativeNumber(mat.cost_per_sqft) === null) {
      add(
        "cost_per_sqft",
        "landscape_material_price_unavailable",
        `record a finite, nonnegative cost per sq ft for "${mat.label}" before repricing`
      );
    }
  }
  return issues;
}
var landscapeSummary = (landscape) => {
  const cells = isRecord(landscape?.cells) ? landscape.cells : {};
  const cellSize = inventoryPositiveNumber(landscape?.cell_size_inches);
  const sqftPerCell = cellSize === null ? null : Math.pow(cellSize / 12, 2);
  const waste = Number.isFinite(landscape?.waste_fraction) && landscape.waste_fraction >= 0 ? landscape.waste_fraction : 0;
  const labor = landscape?.labor_cost == null ? null : Number.isFinite(Number(landscape.labor_cost)) && Number(landscape.labor_cost) >= 0 ? Number(landscape.labor_cost) : null;
  const laborInvalid = landscape?.labor_cost != null && labor === null;
  const bedDepth = Number.isFinite(landscape?.bed_depth_inches) && landscape.bed_depth_inches > 0 ? landscape.bed_depth_inches : null;
  const counts = {};
  const rows = {};
  let plantCount = 0;
  Object.values(cells).forEach((key) => {
    if (!key || key === "dirt") return;
    if (isVisualCellKey(key)) {
      plantCount += 1;
      return;
    }
    counts[key] = (counts[key] || 0) + 1;
    if (sqftPerCell !== null) rows[key] = (rows[key] || 0) + sqftPerCell;
  });
  const lines = Object.entries(counts).map(([key, count]) => {
    const mat = materialByKey(key);
    const sqft = sqftPerCell === null ? null : rows[key] * (1 + waste);
    const configured = configuredMaterialPrice(key, landscape?.material_overrides);
    const rate = configured.configured ? configured.rate : mat ? inventoryNonnegativeNumber(mat.cost_per_sqft) : null;
    return {
      key,
      label: mat?.label || key,
      color: mat?.color || "#999",
      cells: count,
      sqft,
      volume_cuft: sqft === null || bedDepth === null ? null : sqft * bedDepth / 12,
      cost_per_sqft: rate,
      configured_catalog_id: configured.catalog_id,
      cost: sqft === null || rate === null ? null : sqft * rate
    };
  });
  const materialsTotal = lines.every((l) => l.cost !== null) ? lines.reduce((s, l) => s + l.cost, 0) : null;
  const objectLines = (Array.isArray(landscape?.objects) ? landscape.objects : []).map((o) => {
    const catalog = countObjectByKey(o?.type);
    const qty = Number(o?.qty);
    const validQty = Number.isFinite(qty) && qty > 0;
    const unit = catalog ? Number(catalog.unit_cost) : null;
    return {
      key: o?.type || "unknown",
      label: catalog?.label || (o?.type || "Object"),
      qty: validQty ? qty : null,
      unit_cost: unit,
      cost: validQty && unit !== null ? qty * unit : null,
      invalid: !catalog || !validQty || unit === null
    };
  });
  const objectsTotal = objectLines.length === 0 ? 0 : objectLines.every((l) => l.cost !== null) ? objectLines.reduce((s, l) => s + l.cost, 0) : null;
  const borderLines = (Array.isArray(landscape?.borders) ? landscape.borders : []).map((b) => {
    const type = borderTypeByKey(b?.type);
    const feet = Number(b?.linear_feet);
    const validFeet = Number.isFinite(feet) && feet > 0;
    const rate = type ? Number(type.cost_per_ft) : null;
    return {
      key: b?.type || "unknown",
      label: type?.label || (b?.type || "Border"),
      linear_feet: validFeet ? feet : null,
      cost_per_ft: rate,
      cost: validFeet && rate !== null ? feet * rate : null,
      invalid: !type || !validFeet || rate === null
    };
  });
  const bordersTotal = borderLines.length === 0 ? 0 : borderLines.every((l) => l.cost !== null) ? borderLines.reduce((s, l) => s + l.cost, 0) : null;
  const bedLines = (Array.isArray(landscape?.beds) ? landscape.beds : []).map((b) => {
    const mat = materialByKey(b?.material);
    const sqft = Number(b?.sqft);
    const validSqft = Number.isFinite(sqft) && sqft > 0;
    const rate = mat ? inventoryNonnegativeNumber(mat.cost_per_sqft) : null;
    return {
      key: b?.material || "unknown",
      label: mat?.label || (b?.material || "Bed"),
      sqft: validSqft ? sqft : null,
      cost_per_sqft: rate,
      cost: validSqft && rate !== null ? sqft * rate : null,
      invalid: !mat || !validSqft || rate === null
    };
  });
  const bedsTotal = bedLines.length === 0 ? 0 : bedLines.every((l) => l.cost !== null) ? bedLines.reduce((s, l) => s + l.cost, 0) : null;
  const bedsSqft = bedLines.reduce((s, l) => s + (Number.isFinite(l.sqft) ? l.sqft : 0), 0);
  const bedVolumeCy = bedDepth !== null && bedLines.every((l) => l.sqft !== null) && bedsSqft > 0 ? bedsSqft * bedDepth / 324 : null;
  const total = laborInvalid || objectsTotal === null || materialsTotal === null || bordersTotal === null || bedsTotal === null ? null : materialsTotal + (labor === null ? 0 : labor) + objectsTotal + bordersTotal + bedsTotal;
  const groups = {};
  (Array.isArray(landscape?.objects) ? landscape.objects : []).forEach((o, i) => {
    const key = o?.group;
    if (!key) return;
    const l = objectLines[i];
    const g = groups[key] || (groups[key] = { count: 0, cost: 0 });
    g.count += 1;
    if (l && Number.isFinite(l.cost)) g.cost += l.cost;
  });
  return {
    lines,
    object_lines: objectLines,
    border_lines: borderLines,
    bed_lines: bedLines,
    total,
    materials_total: materialsTotal,
    objects_total: objectsTotal,
    borders_total: bordersTotal,
    beds_total: bedsTotal,
    labor_cost: labor,
    plant_count: plantCount,
    groups,
    bed_volume_cy: bedVolumeCy,
    issues: landscapeInputIssues(landscape)
  };
};
export {
  GRID_COLS,
  GRID_ROWS,
  LANDSCAPE_ASSET_MANIFEST,
  LANDSCAPE_BORDER_TYPES,
  LANDSCAPE_COUNT_OBJECTS,
  LANDSCAPE_MATERIALS,
  LANDSCAPE_VISUAL_OBJECTS,
  VISUAL_PREFIX,
  borderTypeByKey,
  configuredMaterialPrice,
  countObjectByKey,
  isVisualCellKey,
  landscapeInputIssues,
  landscapeSummary,
  materialByKey,
  patternForKey,
  verificationForKey,
  visualObjectByKey
};
