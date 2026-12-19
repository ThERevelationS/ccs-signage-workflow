import { foundationItemGeometryIssues as foundationItemInputIssues } from "./foundationGeometryInputs";
import { foundationRulesForDomain } from "./foundationRuleRegistry";

const MAX_GEOMETRY = 4096;
const less = (a, b) => a < b - 16 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const emptyQuantities = () => ({
  horizontal_count: 0, horizontal_length_inches: 0,
  longitudinal_count: 0, longitudinal_length_inches: 0,
  hoop_count: 0, hoop_length_inches: 0,
  inter_mat_tie_count: 0, inter_mat_tie_length_inches: 0,
  mat_crossings: 0, hoop_bar_crossings: 0, tie_ends: 0,
});

function modelContext(item, design, geometryLimit) {
  const issues = [], groups = [], geometry = [], ids = new Set();
  const counts = emptyQuantities();
  let missing = false;
  const issue = (field, code, message, severity = "error") => issues.push({ field, code, message, severity });
  const required = (field, message) => {
    missing = true;
    issue(field, "reinforcement_input_required", message);
  };
  const number = (value, field, { zero = false, integer = false } = {}) => {
    if (value === undefined || value === null) { required(field, "An explicit value is required."); return null; }
    if (typeof value !== "number" || !Number.isFinite(value) || (zero ? value < 0 : value <= 0)
      || (integer && !Number.isSafeInteger(value))) {
      issue(field, "reinforcement_number_invalid", `Use a finite ${zero ? "nonnegative" : "positive"}${integer ? " whole" : ""} number.`);
      return null;
    }
    return value;
  };
  const list = (value, field, limit, allowEmpty = true) => {
    if (value === undefined || value === null) { required(field, "An explicit list is required."); return []; }
    if (!Array.isArray(value) || value.length > limit || (!allowEmpty && !value.length)) {
      issue(field, "reinforcement_list_invalid", `Use ${allowEmpty ? "up to" : "one to"} ${limit} records.`);
      return [];
    }
    return value;
  };
  const identity = (value, field) => {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(value) || ids.has(value)) {
      issue(field, "reinforcement_id_invalid", "Use a unique stable identifier (letters, numbers, hyphen or underscore).");
      return null;
    }
    ids.add(value);
    return value;
  };
  const bounds = (value, min, max, field) => {
    if (value !== null && (less(value, min) || less(max, value))) {
      issue(field, "reinforcement_clearance_invalid", "The authored geometry does not fit the concrete and explicit clearances.");
      return false;
    }
    return value !== null;
  };
  const group = (id, role, count, length, makeGeometry) => {
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isFinite(length) || length <= 0) {
      issue(id, "reinforcement_numeric_range_invalid", "The steel quantity is outside the supported numeric range.");
      return;
    }
    if (!count) return;
    groups.push({ id, role, count, cut_length_inches: length, diameter_inches: design.bar_diameter_inches });
    counts[`${role}_count`] += count;
    counts[`${role}_length_inches`] += count * length;
    const generated = Math.min(count, geometryLimit - geometry.length);
    for (let i = 0; i < generated; i++) geometry.push({ id: `${id}/${i}`, groupId: id, role, ...makeGeometry(i) });
  };
  return {
    item, design, issues, groups, geometry, counts, issue, required, number, list, identity, bounds, group,
    get missing() { return missing; },
  };
}

function spreadSteel(c, dimensions, covers, diameter) {
  const { design, number, list, identity, bounds, issue, group, counts } = c;
  const { length, width, depth } = dimensions;
  const radius = diameter / 2, edge = covers.side + radius;
  const xSpan = length - 2 * edge, zSpan = width - 2 * edge;
  if (less(xSpan, 0) || less(zSpan, 0)) {
    issue("cover_inches.side", "reinforcement_clearance_invalid", "Side cover and bar diameter leave no room for the mat.");
    return;
  }
  const mats = new Map();
  const rawMats = list(design.spread?.mats, "spread.mats", 256, false);
  rawMats.forEach((mat, index) => {
    const field = `spread.mats.${index}`;
    const id = identity(mat?.id, `${field}.id`);
    const bearing = number(mat?.bearing_elevation_inches, `${field}.bearing_elevation_inches`, { zero: true });
    const sx = number(mat?.max_spacing_x_inches, `${field}.max_spacing_x_inches`);
    const sz = number(mat?.max_spacing_z_inches, `${field}.max_spacing_z_inches`);
    if ([id, bearing, sx, sz].some(v => v === null)) return;
    if (!bounds(bearing, covers.bottom, depth - covers.top - 2 * diameter, field)) return;
    const nx = xSpan <= 0 ? 1 : Math.ceil(xSpan / sx) + 1;
    const nz = zSpan <= 0 ? 1 : Math.ceil(zSpan / sz) + 1;
    const at = (n, i, span) => edge + (n === 1 ? span / 2 : span * (i / (n - 1)));
    group(`${id}/x`, "horizontal", nz, length - 2 * covers.side, i => ({
      kind: "segment", matId: id, diameter_inches: diameter,
      from: { x: covers.side, y: bearing + radius, z: at(nz, i, zSpan) },
      to: { x: length - covers.side, y: bearing + radius, z: at(nz, i, zSpan) },
    }));
    group(`${id}/z`, "horizontal", nx, width - 2 * covers.side, i => ({
      kind: "segment", matId: id, diameter_inches: diameter,
      from: { x: at(nx, i, xSpan), y: bearing + 3 * radius, z: covers.side },
      to: { x: at(nx, i, xSpan), y: bearing + 3 * radius, z: width - covers.side },
    }));
    counts.mat_crossings += nx * nz;
    mats.set(id, { id, bearing, field });
  });
  const sorted = [...mats.values()].sort((a, b) => a.bearing - b.bearing);
  sorted.forEach((mat, index) => {
    if (index && less(mat.bearing - sorted[index - 1].bearing, 2 * diameter)) {
      issue(mat.field, "reinforcement_mat_overlap", "Mat tier envelopes overlap.");
    }
  });
  list(design.spread?.inter_mat_ties, "spread.inter_mat_ties", 2048).forEach((tie, index) => {
    const field = `spread.inter_mat_ties.${index}`;
    const id = identity(tie?.id, `${field}.id`);
    const from = mats.get(tie?.from_mat_id), to = mats.get(tie?.to_mat_id);
    const x = number(tie?.x_inches, `${field}.x_inches`, { zero: true });
    const z = number(tie?.z_inches, `${field}.z_inches`, { zero: true });
    const length = number(tie?.cut_length_inches, `${field}.cut_length_inches`);
    if (!from || !to || from.id === to.id) {
      issue(field, "reinforcement_tie_parent_invalid", "Tie endpoints require two distinct existing mats.");
      return;
    }
    if ([id, x, z, length].some(v => v === null)) return;
    if (!bounds(x, edge, dimensions.length - edge, `${field}.x_inches`)
      || !bounds(z, edge, width - edge, `${field}.z_inches`)) return;
    const distance = Math.abs(to.bearing - from.bearing);
    if (less(length, distance)) {
      issue(`${field}.cut_length_inches`, "reinforcement_tie_length_invalid", "Cut length is shorter than the mat-to-mat path.");
      return;
    }
    group(id, "inter_mat_tie", 1, length, () => ({
      kind: "tie_reference", diameter_inches: diameter,
      from: { x, y: from.bearing + radius, z }, to: { x, y: to.bearing + radius, z },
    }));
    counts.tie_ends += 2;
  });
  if (counts.inter_mat_tie_count) issue("spread.inter_mat_ties", "reinforcement_tie_path_only",
    "Tie paths are references; authored cut lengths include any hook/bend allowance and require engineering/fabrication review.", "warning");
  // Validated mats are shared with supportsState — support derivation must use
  // the same elevations/clearances the steel geometry was validated against,
  // never a second interpretation of the authored rows.
  c.spreadMats = [...mats.values()];
}

// O-022-O-026 (CMP-B09/B10/B12) -- support derivation helpers. The auto-mode
// default spacing is the strictest ACTIVE `support.placement.spacing` ceiling
// applicable to individual point supports on a spread footing: member-scoped
// rules (flat slab, beam) never apply, and continuous-row ceilings govern a
// different support class than the point grid derived here. A ceiling is a
// maximum, not an entitlement — auto mode derives the minimum compliant count
// at that ceiling and discloses the basis as a warning.
function applicableIndividualSpacingCeiling() {
  const rules = foundationRulesForDomain("support.placement.spacing", undefined, { activeOnly: true });
  const applicable = rules.filter(r => {
    const a = r?.applicability ?? {};
    if (Array.isArray(a.member_types) && a.member_types.length) return false;
    if (Array.isArray(a.support_classes) && a.support_classes.length) return a.support_classes.includes("individual");
    return true;
  });
  const ceilings = applicable.map(r => r?.params?.max_spacing_inches_each_way).filter(Number.isFinite);
  return ceilings.length ? Math.min(...ceilings) : null;
}

const SUPPORT_POSITION_CAP = 4096;

function supportsState(c) {
  const config = c.design.supports;
  const mode = config?.mode ?? "unconfigured";
  if (mode === "off") {
    if (typeof config.reason !== "string" || !config.reason.trim()) {
      c.required("supports.reason", "Explain how the steel is supported when support items are off.");
      return { status: "unconfigured", count: null };
    }
    c.issue("supports", "reinforcement_supports_off_explained", "Support items are off with an explicit explanation; this is not an engineering approval.", "warning");
    return { status: "off_explained", count: 0, reason: config.reason.trim() };
  }
  if (!["unconfigured", "manual", "auto"].includes(mode)) {
    c.issue("supports.mode", "reinforcement_support_mode_invalid", "Choose a supported support-selection mode.");
    return { status: "unconfigured", count: null };
  }
  // O-022-O-026 (CMP-B08-B12) -- spacing ceiling: the authored
  // `supports.spacing_inches` is validated against the O-111 corpus's
  // `support.placement.spacing` rules (the `max_spacing_inches_each_way`
  // ceilings) -- an advisory when the authored spacing exceeds the ceiling,
  // never a silent clamp.
  const rawSpacing = config?.spacing_inches;
  const spacingUnset = rawSpacing === undefined || rawSpacing === null || rawSpacing === "";
  const authoredSpacing = spacingUnset ? null : Number(rawSpacing);
  if (!spacingUnset && (!Number.isFinite(authoredSpacing) || authoredSpacing <= 0)) {
    c.issue("supports.spacing_inches", "reinforcement_support_spacing_invalid", "Support spacing must be a finite positive number of inches.");
  }
  if (Number.isFinite(authoredSpacing) && authoredSpacing > 0) {
    const spacingRules = foundationRulesForDomain("support.placement.spacing", undefined, { activeOnly: true });
    const ceiling = spacingRules.map(r => r?.params?.max_spacing_inches_each_way).filter(Number.isFinite).sort((a, b) => a - b)[0];
    if (ceiling != null && authoredSpacing > ceiling) {
      c.issue("supports.spacing_inches", "reinforcement_support_spacing_exceeds_ceiling", `Authored support spacing ${authoredSpacing}\" exceeds the ${ceiling}\" spacing ceiling -- confirm the basis or lower the spacing.`, "warning");
    }
  }
  if (mode === "unconfigured") {
    c.issue("supports", "reinforcement_supports_unconfigured", "Supports have not been modeled or priced; no zero quantity or build-ready status is inferred.", "warning");
    return { status: "unconfigured", count: null };
  }

  // ---- auto/manual derivation (CMP-B09/B10/B11/B12) -------------------------
  // Spread footings only in this version: the point grid derives per validated
  // mat. Pillar cage support geometry is a different problem (shaft/cage
  // clearances) and is reported honestly instead of invented.
  if (c.item.foundation_type !== "spread_foot") {
    c.issue("supports", "reinforcement_support_pillar_unmodeled", "Support derivation is not modeled for pillar cages in this version; supports stay unpriced rather than invented.", "warning");
    return { status: "unconfigured", count: null };
  }
  const diameter = c.design.bar_diameter_inches;
  const covers = c.design.cover_inches ?? {};
  const length = Number(c.item.length_inches), width = Number(c.item.width_inches);
  const inputsValid = fin(diameter) && diameter > 0 && fin(covers.side) && covers.side >= 0
    && fin(length) && length > 0 && fin(width) && width > 0;
  const mats = Array.isArray(c.spreadMats) ? c.spreadMats : [];
  if (!inputsValid || !mats.length) return { status: "unconfigured", count: null };

  // Explicit authored placements, validated fail-closed like tie rows: unknown
  // or duplicated positions never silently price.
  const placements = Array.isArray(config?.placements) ? config.placements : [];
  const perMat = new Map();
  const seenKeys = new Set();
  let duplicate = false, placementInvalid = false;
  for (const [index, row] of placements.entries()) {
    const field = `supports.placements.${index}`;
    const matId = typeof row?.mat_id === "string" ? row.mat_id : null;
    const x = typeof row?.x_inches === "number" && Number.isFinite(row.x_inches) ? row.x_inches : null;
    const z = typeof row?.z_inches === "number" && Number.isFinite(row.z_inches) ? row.z_inches : null;
    const known = matId !== null && mats.some(m => m.id === matId);
    if (!known || x === null || z === null || x < 0 || x > length || z < 0 || z > width) {
      c.issue(field, "reinforcement_support_placement_invalid", "Each support placement needs an existing mat and a finite position inside the concrete footprint.");
      placementInvalid = true;
      continue;
    }
    const key = `${matId}|${x}|${z}`;
    if (seenKeys.has(key)) { duplicate = true; continue; }
    seenKeys.add(key);
    if (!perMat.has(matId)) perMat.set(matId, []);
    perMat.get(matId).push({ x, z });
  }
  if (duplicate) {
    c.issue("supports.placements", "reinforcement_support_placement_duplicate", "Identical duplicate support placements were counted once.", "warning");
  }
  if (Array.isArray(config?.mats) && config.mats.length) {
    c.issue("supports.mats", "reinforcement_support_mat_count_ignored", "Per-mat authored support counts without explicit placements are not modeled in this version; the spacing grid or explicit placements determine quantities.", "warning");
  }
  if (placementInvalid) return { status: "unconfigured", count: null };

  // Grid derivation: the steel region is inset by side cover plus one bar
  // radius per axis; positions span it inclusive of both edges, so support is
  // never concentrated mid-span while bar ends bear nothing.
  const radius = diameter / 2, edge = covers.side + radius;
  const xSpan = length - 2 * edge, zSpan = width - 2 * edge;
  const ceiling = applicableIndividualSpacingCeiling();
  const authoredValid = Number.isFinite(authoredSpacing) && authoredSpacing > 0;
  let gridSpacing = authoredValid ? authoredSpacing : null;
  let derivedDefault = false;
  if (gridSpacing === null && mode === "auto" && ceiling !== null) {
    gridSpacing = ceiling;
    derivedDefault = true;
  }
  const needsGrid = mats.some(mat => mat.bearing > 0 && !perMat.has(mat.id));
  if (needsGrid && gridSpacing === null) {
    c.issue("supports.spacing_inches", "reinforcement_support_spacing_required", "Manual support selection requires an explicit positive spacing or explicit placements; no universal density is invented.");
    return { status: "unconfigured", count: null };
  }
  if (derivedDefault && needsGrid) {
    c.issue("supports.spacing_inches", "reinforcement_support_spacing_derived", `Support spacing defaults to the strictest registered individual-support ceiling (${gridSpacing}\") — a maximum-count basis, not a project specification.`, "warning");
  }

  const requirements = [];
  for (const mat of mats) {
    // A mat bearing at the concrete bottom needs no stand height — the bottom
    // plane itself carries it. Anything higher gets a bottom-resting support
    // requirement rising to the mat bearing elevation (CMP-B09/B10): the stand
    // height IS the bearing elevation, since bearing already measures the
    // underside of the mat's lower bar layer off the bottom plane.
    if (!(mat.bearing > 0)) continue;
    let positions = perMat.get(mat.id) ?? null;
    if (!positions) {
      if (gridSpacing === null || xSpan < 0 || zSpan < 0) continue;
      const nx = xSpan <= 0 ? 1 : Math.ceil(xSpan / gridSpacing) + 1;
      const nz = zSpan <= 0 ? 1 : Math.ceil(zSpan / gridSpacing) + 1;
      if (nx * nz > SUPPORT_POSITION_CAP) {
        c.issue("supports.spacing_inches", "reinforcement_support_grid_invalid", `The spacing grid exceeds the ${SUPPORT_POSITION_CAP}-position budget for one mat; increase spacing or place supports explicitly.`);
        return { status: "unconfigured", count: null };
      }
      const at = (n, i, span) => edge + (n === 1 ? span / 2 : span * (i / (n - 1)));
      positions = [];
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        positions.push({ x: at(nx, i, xSpan), z: at(nz, j, zSpan) });
      }
    }
    const inset = positions.reduce((min, p) => Math.min(min, p.x, length - p.x, p.z, width - p.z), Infinity);
    requirements.push({
      mat_id: mat.id, count: positions.length, required_height_inches: mat.bearing,
      footprint: {
        kind: "spread_foot", edge_inches: positions.length ? inset : 0,
        length_inches: length, width_inches: width,
      },
      positions,
    });
  }
  if (!requirements.length) return { status: "unconfigured", count: null };
  const count = requirements.reduce((sum, r) => sum + r.count, 0);
  return { status: "modeled", mode, count, per_instance_count: count, requirements };
}

function pillarSteel(c, dimensions, covers, diameter) {
  const { design, number, list, identity, bounds, issue, group, counts } = c;
  const radius = diameter / 2, center = dimensions.diameter / 2;
  const outer = center - covers.side;
  const longitudinal = design.pillar?.longitudinal;
  const n = number(longitudinal?.count, "pillar.longitudinal.count", { zero: true, integer: true });
  let long = null;
  if (n > 0) {
    const r = number(longitudinal.radius_inches, "pillar.longitudinal.radius_inches", { zero: true });
    const bottom = number(longitudinal.bottom_end_inches, "pillar.longitudinal.bottom_end_inches", { zero: true });
    const top = number(longitudinal.top_end_inches, "pillar.longitudinal.top_end_inches", { zero: true });
    if (![r, bottom, top].some(v => v === null)) {
      bounds(r, 0, outer - radius, "pillar.longitudinal.radius_inches");
      bounds(bottom, covers.bottom, dimensions.depth - covers.top, "pillar.longitudinal.bottom_end_inches");
      bounds(top, covers.bottom, dimensions.depth - covers.top, "pillar.longitudinal.top_end_inches");
      if (top <= bottom) issue("pillar.longitudinal", "reinforcement_length_invalid", "Longitudinal bar ends require a positive cut length.");
      if (n > 1 && less(2 * r * Math.sin(Math.PI / n), diameter)) {
        issue("pillar.longitudinal", "reinforcement_bar_overlap", "Longitudinal bars overlap on the authored radius.");
      }
      group("pillar/longitudinal", "longitudinal", n, top - bottom, i => {
        const angle = i * 2 * Math.PI / n;
        const x = center + r * Math.cos(angle), z = center + r * Math.sin(angle);
        return { kind: "segment", diameter_inches: diameter, from: { x, y: bottom, z }, to: { x, y: top, z } };
      });
      long = { r, bottom, top };
    }
  }
  const hoops = [];
  list(design.pillar?.hoops, "pillar.hoops", 256).forEach((hoop, index) => {
    const field = `pillar.hoops.${index}`;
    const id = identity(hoop?.id, `${field}.id`);
    const y = number(hoop?.center_y_inches, `${field}.center_y_inches`, { zero: true });
    const d = number(hoop?.centerline_diameter_inches, `${field}.centerline_diameter_inches`);
    const allowance = number(hoop?.cut_allowance_inches, `${field}.cut_allowance_inches`, { zero: true });
    if ([id, y, d, allowance].some(v => v === null)) return;
    const r = d / 2;
    if (less(d, diameter)) issue(`${field}.centerline_diameter_inches`, "reinforcement_hoop_self_overlap",
      "Hoop centerline diameter is smaller than the bar diameter.");
    bounds(y, covers.bottom + radius, dimensions.depth - covers.top - radius, `${field}.center_y_inches`);
    bounds(r, 0, outer - radius, `${field}.centerline_diameter_inches`);
    for (const other of hoops) {
      if (less(Math.hypot(other.y - y, other.r - r), diameter)) {
        issue(field, "reinforcement_hoop_overlap", "Hoop envelopes overlap.");
      }
    }
    hoops.push({ y, r });
    group(id, "hoop", 1, Math.PI * d + allowance, () => ({
      kind: "hoop", center: { x: center, y, z: center }, centerline_radius_inches: r,
      diameter_inches: diameter, cut_allowance_inches: allowance,
    }));
    if (long) {
      const radial = Math.abs(r - long.r);
      const outsideY = Math.max(long.bottom - y, y - long.top, 0);
      if (less(Math.hypot(radial, outsideY), diameter)) {
        issue(field, "reinforcement_bar_overlap", "Hoop and longitudinal bar envelopes overlap.");
      } else if (!outsideY && !less(diameter, radial)) counts.hoop_bar_crossings += n;
      else issue(field, "reinforcement_connection_unverified", "Hoop-to-longitudinal connections are not established by this geometry.", "warning");
    }
  });
  if (hoops.length) issue("pillar.hoops", "reinforcement_hoop_allowance_authored",
    "Hoop cut allowance is authored explicitly; hooks, laps and structural adequacy require review.", "warning");
}

function quantityTotals(counts, quantity) {
  const totals = {};
  for (const [key, value] of Object.entries(counts)) {
    const length = key.endsWith("_length_inches");
    totals[length ? key.replace("_length_inches", "_feet") : key] = (length ? value / 12 : value) * quantity;
  }
  totals.total_steel_feet = ["horizontal", "longitudinal", "hoop", "inter_mat_tie"]
    .reduce((sum, role) => sum + totals[`${role}_feet`], 0);
  return totals;
}

export function calculateFoundationReinforcementModel(item = {}, design, options = {}) {
  item = item && typeof item === "object" && !Array.isArray(item) ? item : {};
  const geometryLimit = options?.geometryLimit ?? MAX_GEOMETRY;
  const base = {
    version: 2, componentId: item.component_id ?? null, instanceCount: null, engineeringApproved: false,
    status: "invalid", issues: [], perInstance: null, totals: null, groups: [], geometry: [],
    omittedGeometryCount: 0, supports: { status: "unconfigured", count: null },
  };
  const foundationIssues = foundationItemInputIssues({ ...item, include_rebar: false });
  if (foundationIssues.length) return {
    ...base, issues: foundationIssues.map(({ field, code, message }) => ({ field, code, message, severity: "error" })),
  };
  const quantity = Number(item.quantity ?? 1);
  base.instanceCount = quantity;
  if (!item.include_rebar) return {
    ...base, status: "off", perInstance: emptyQuantities(), totals: quantityTotals(emptyQuantities(), quantity),
    supports: { status: "not_required", count: 0 },
  };
  const c = modelContext(item, design ?? {}, geometryLimit);
  if (!Number.isSafeInteger(geometryLimit) || geometryLimit < 0 || geometryLimit > MAX_GEOMETRY) {
    c.issue("geometryLimit", "reinforcement_geometry_budget_invalid", `Geometry budget must be a whole number from zero to ${MAX_GEOMETRY}.`);
  }
  if (design?.version !== 2) {
    if (design?.version === undefined || design?.version === null) c.required("version", "An explicit version-2 reinforcement design is required.");
    else c.issue("version", "reinforcement_version_invalid", "This model accepts only version 2.");
  }
  const diameter = c.number(design?.bar_diameter_inches, "bar_diameter_inches");
  const covers = Object.fromEntries(["side", "top", "bottom"].map(key => [
    key, c.number(design?.cover_inches?.[key], `cover_inches.${key}`, { zero: true }),
  ]));
  if (!c.issues.some(i => i.severity === "error")) {
    const dimensions = {
      length: Number(item.length_inches), width: Number(item.width_inches),
      depth: Number(item.depth_inches), diameter: Number(item.diameter),
    };
    if (item.foundation_type === "spread_foot") spreadSteel(c, dimensions, covers, diameter);
    else pillarSteel(c, dimensions, covers, diameter);
  }
  const supports = supportsState(c);
  const totals = quantityTotals(c.counts, quantity);
  const count = ["horizontal", "longitudinal", "hoop", "inter_mat_tie"].reduce((sum, role) => sum + c.counts[`${role}_count`], 0);
  if (!c.issues.some(i => i.severity === "error") && !count) {
    c.issue("design", "reinforcement_empty_design", "Enabled reinforcement requires steel geometry; otherwise turn rebar off explicitly.");
  }
  const safeCounts = Object.entries(c.counts).filter(([key]) => !key.endsWith("_length_inches"));
  const safeTotals = Object.entries(totals).filter(([key]) => !key.endsWith("_feet"));
  if (!Number.isSafeInteger(count) || [...safeCounts, ...safeTotals].some(([, v]) => !Number.isSafeInteger(v))
    || Object.values(totals).some(v => !Number.isFinite(v))) {
    c.issue("quantities", "reinforcement_numeric_range_invalid", "Scaled reinforcement quantities exceed the supported numeric range.");
  }
  if (c.issues.some(i => i.severity === "error")) return {
    ...base, status: c.missing ? "incomplete" : "invalid", issues: c.issues,
  };
  const omitted = count - c.geometry.length;
  if (omitted) c.issue("geometry", "reinforcement_geometry_truncated",
    `${omitted} steel primitives are omitted from this per-instance preview; complete quantities remain reported.`, "warning");
  return {
    ...base, status: "valid", issues: c.issues, perInstance: c.counts, totals,
    groups: c.groups, geometry: c.geometry, omittedGeometryCount: omitted, supports,
  };
}
