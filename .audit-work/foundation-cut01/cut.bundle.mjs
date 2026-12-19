// src/components/estimator/foundation/foundationGeometryInputs.js
var foundationInputNumber = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  const number2 = Number(value);
  return Number.isFinite(number2) ? number2 : null;
};
var FOUNDATION_DIMENSION_FIELDS = Object.freeze({
  // Foundation item card (spread footing / pillar)  -  -  -  consumed by the card-label
  // remainder; recorded here so card + panels share one label source.
  foundation: Object.freeze({
    length_inches: Object.freeze({
      label: "Length (in)",
      help: "Footing length  -  -  -  the long side of a rectangular spread footing.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    width_inches: Object.freeze({
      label: "Width (in)",
      help: "Footing width  -  -  -  the short side of a rectangular spread footing.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    depth_inches: Object.freeze({
      label: "Depth (in)",
      help: "Footing or pier depth below grade  -  -  -  must reach below the frost line for your area.",
      placeholder: `3' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    diameter: Object.freeze({
      label: "Diameter (in)",
      help: "Round pier diameter measured straight across the top.",
      placeholder: `2' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    grade_offset_inches: Object.freeze({
      label: "Grade offset (in)",
      help: "How far the footing top sits above (+) or below (-) finished grade.",
      placeholder: '0"',
      unit: "inches",
      ftIn: true,
      signed: true
    })
  }),
  // Project poles (FoundationPolesPanel).
  pole: Object.freeze({
    height_inches: Object.freeze({
      label: "Height above grade (in)",
      help: "Exposed pole length from finished grade up to the sign mount.",
      placeholder: `10' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    embedment_inches: Object.freeze({
      label: "Embedment below grade (in)",
      help: "Pole length buried in the footing  -  -  -  must satisfy frost depth and the pole supplier's embedment guidance.",
      placeholder: `3' 6"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    base_offset_inches: Object.freeze({
      label: "Base offset above grade (in)",
      help: "Lifts the pole bottom above grade for wall or pier mounts  -  -  -  the gap still counts toward required stock length.",
      placeholder: '0"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    total_length_inches: Object.freeze({
      label: "Total stock length (in)",
      help: "Billed pole length when a full stick is purchased  -  -  -  leave blank to price height above grade plus embedment.",
      placeholder: `20' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    })
  }),
  // Masonry walls (FoundationWallsPanel)  -  -  -  camelCase wall record keys.
  wall: Object.freeze({
    heightInches: Object.freeze({
      label: "Wall height (in)",
      help: "Finished masonry height measured from the footing up.",
      placeholder: `2' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    mortarGapInches: Object.freeze({
      label: "Mortar joint (in)",
      help: 'Mortar thickness between masonry units  -  -  -  3/8" is typical.',
      placeholder: '3/8"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    wasteFraction: Object.freeze({
      label: "Waste (0-1)",
      help: "Waste/cut factor on brick+mortar+labor quantities (0.1 = +10%).",
      placeholder: "0.1",
      unit: "fraction",
      ftIn: false,
      signed: false
    }),
    internalWallHeightInches: Object.freeze({
      label: "Fill wall height (in)",
      help: "Internal fill wall height  -  -  -  blank follows the outer wall height.",
      placeholder: `2' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    internalMortarGapInches: Object.freeze({
      label: "Fill mortar joint (in)",
      help: "Mortar thickness for the internal fill wall.",
      placeholder: '3/8"',
      unit: "inches",
      ftIn: true,
      signed: false
    })
  }),
  // Wall caps (FoundationWallCapsPanel)  -  -  -  length_inches is the cap cut, not a
  // footing length; keep it in its own section.
  wallCap: Object.freeze({
    length_inches: Object.freeze({
      label: "Cut length (in)",
      help: "Cap stock cut for this piece  -  -  -  the full stock price is charged per cut piece.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    overhang_inches: Object.freeze({
      label: "Overhang (in)",
      help: "How far the cap projects past each wall face -- 0 is flush.",
      placeholder: '1"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    height_inches: Object.freeze({
      label: "Cap thickness (in)",
      help: "Vertical thickness of the cap piece sitting on the wall.",
      placeholder: '3"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    // O-050 (CMP-D07) -- cap profile / width / elevation / joints / slope /
    // end-treatment metadata. Optional authored fields; blank = "not recorded",
    // never a silent default on the cap's geometry or finish.
    width_inches: Object.freeze({
      label: "Cap width (in)",
      help: "How wide the cap spans the wall top  -  0 is flush with the wall face.",
      placeholder: '8"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    elevation_inches: Object.freeze({
      label: "Cap elevation (in)",
      help: "Height of the cap's top surface above the slab.",
      placeholder: '24"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    joint_spacing_inches: Object.freeze({
      label: "Joint spacing (in)",
      help: "Distance between cap joints along the wall run.",
      placeholder: '48"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    profile: Object.freeze({
      label: "Cap profile",
      help: "The cap's edge profile (flat, sloped, beveled, rounded).",
      placeholder: "flat",
      unit: "text",
      ftIn: false,
      signed: false
    }),
    slope: Object.freeze({
      label: "Cap slope",
      help: "Whether the cap top sheds water (flat, single-slope, double-slope).",
      placeholder: "flat",
      unit: "text",
      ftIn: false,
      signed: false
    }),
    end_treatment: Object.freeze({
      label: "End treatment",
      help: "How the cap terminates at wall ends (straight, mitered, returned).",
      placeholder: "straight",
      unit: "text",
      ftIn: false,
      signed: false
    })
  }),
  // Pole-mounted signs (FoundationPolesPanel sign sub-list).
  sign: Object.freeze({
    width_inches: Object.freeze({
      label: "W (in)",
      help: "Sign face width across the pole.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    height_inches: Object.freeze({
      label: "H (in)",
      help: "Sign face height.",
      placeholder: `2' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    mount_height_inches: Object.freeze({
      label: "Mount ht (in)",
      help: "Height from grade up to the sign's mounting point.",
      placeholder: `8' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    depth_inches: Object.freeze({
      label: "D (in)",
      help: "Sign face depth (thickness) in plan view.",
      placeholder: '8"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    horizontal_offset_inches: Object.freeze({
      label: "Offset (in)",
      help: "Horizontal offset from the pole center in plan view (+ = one side, - = other).",
      placeholder: '0"',
      unit: "inches",
      ftIn: true,
      signed: true
    }),
    // O-060 (CMP-E05) -- panel-shape/trim/body-color/envelope metadata.
    // Optional authored fields; blank = "not recorded", never a silent default.
    panel_shape: Object.freeze({
      label: "Panel shape",
      help: "Sign panel shape: cabinet / panel / letters.",
      placeholder: "cabinet",
      unit: "text",
      ftIn: false,
      signed: false
    }),
    trim_color: Object.freeze({
      label: "Trim color",
      help: "Sign trim / frame color.",
      placeholder: "bronze",
      unit: "text",
      ftIn: false,
      signed: false
    }),
    body_color: Object.freeze({
      label: "Body color",
      help: "Sign body / cabinet color.",
      placeholder: "white",
      unit: "text",
      ftIn: false,
      signed: false
    }),
    envelope: Object.freeze({
      label: "Envelope",
      help: "Physical envelope note (overall bounding box / projection).",
      placeholder: `e.g. 4'x2'x8"`,
      unit: "text",
      ftIn: false,
      signed: false
    }),
    orientation: Object.freeze({
      label: "Orient (deg)",
      help: "Sign face rotation on the pole (0 = facing the plan's +x direction).",
      placeholder: "0",
      unit: "degrees",
      ftIn: false,
      signed: true
    })
  }),
  // Signage cabinets (SignageCabinetsPanel).
  cabinet: Object.freeze({
    width_inches: Object.freeze({
      label: "Width (in)",
      help: "Cabinet face width  -  -  -  horizontal across the sign face.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    height_inches: Object.freeze({
      label: "Height (in)",
      help: "Cabinet face height  -  -  -  vertical on the sign face.",
      placeholder: `2' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    depth_inches: Object.freeze({
      label: "Depth (in)",
      help: "Cabinet depth front-to-back  -  -  -  affects wind load and mounting.",
      placeholder: '8"',
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    mount_height_inches: Object.freeze({
      label: "Mount height (in)",
      help: "Height from grade up to the cabinet's mounting point.",
      placeholder: '0"',
      unit: "inches",
      ftIn: true,
      signed: false
    })
  }),
  // Rectangle outline entry (WallShapeEditor)  -  -  -  local draft, applied on click.
  wallOutline: Object.freeze({
    rect_length: Object.freeze({
      label: "Rectangle length (in)",
      help: "Footprint length for a rectangular wall outline.",
      placeholder: `8' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    }),
    rect_width: Object.freeze({
      label: "Rectangle width (in)",
      help: "Footprint width for a rectangular wall outline.",
      placeholder: `4' 0"`,
      unit: "inches",
      ftIn: true,
      signed: false
    })
  }),
  // Landscape grid (LandscapeDesigner).
  landscape: Object.freeze({
    cell_size_inches: Object.freeze({
      label: "Cell size (in)",
      help: 'Edge length of one grid cell  -  -  -  12" makes each cell 1 sq ft.',
      placeholder: '12"',
      unit: "inches",
      ftIn: true,
      signed: false
    })
  })
});

// src/components/estimator/foundation/foundationReinforcementCutSchedule.js
var MAX_STOCK_LENGTH_INCHES = 1200;
var MAX_PIECES = 65536;
var FIT_TOLERANCE = 1e-9;
var STEEL_ROLES = Object.freeze(["horizontal", "longitudinal", "hoop", "inter_mat_tie"]);
var ROLE_SHAPES = Object.freeze({
  horizontal: "straight",
  longitudinal: "straight",
  hoop: "hoop",
  inter_mat_tie: "as_authored"
});
var isRecord = (value) => value !== null && typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value));
var finite = (value) => typeof value === "number" && Number.isFinite(value);
var positive = (value) => finite(value) && value > 0;
var whole = (value) => finite(value) && Number.isSafeInteger(value) && value >= 0;
var text = (value) => typeof value === "string" && value.trim() ? value.trim() : "";
var number = (value) => value === null || value === void 0 || value === "" ? null : foundationInputNumber(value);
var base = (status) => ({
  version: 1,
  status,
  bar_size: null,
  bar_diameter_inches: null,
  instance_count: null,
  cut_lines: [],
  piece_count_total: 0,
  stock: null,
  elevation_summary: [],
  issues: []
});
function matRun(groupId) {
  if (typeof groupId !== "string") return null;
  if (groupId.endsWith("/x")) return { mat_id: groupId.slice(0, -2), direction: "x" };
  if (groupId.endsWith("/z")) return { mat_id: groupId.slice(0, -2), direction: "z" };
  return null;
}
function stockPool(material, inventory, issue) {
  const lengths = /* @__PURE__ */ new Set();
  let malformed = 0, row = null;
  if (material?.kind === "catalog" && typeof material.inventory_id === "string" && material.inventory_id) {
    const matches = (Array.isArray(inventory) ? inventory : []).filter((candidate) => isRecord(candidate) && candidate.id === material.inventory_id && candidate.material_type === "rebar");
    row = matches.length === 1 ? matches[0] : null;
  }
  const add = (raw) => {
    const value = number(raw);
    if (value === null) {
      if (raw !== null && raw !== void 0 && raw !== "") malformed += 1;
      return;
    }
    if (!positive(value) || value > MAX_STOCK_LENGTH_INCHES) {
      malformed += 1;
      return;
    }
    lengths.add(value);
  };
  if (row) {
    add(row.rebar_stock_length_inches);
    const list = row.rebar_stock_lengths_inches;
    if (list !== null && list !== void 0 && list !== "") {
      if (Array.isArray(list)) list.forEach(add);
      else if (typeof list === "string") list.split(",").forEach(add);
      else malformed += 1;
    }
  }
  if (malformed) {
    issue(
      "stock_lengths",
      "reinforcement_stock_length_invalid",
      `${malformed} rebar stock-length entr${malformed === 1 ? "y was" : "ies were"} malformed and ignored; repair the catalog row.`,
      "warning"
    );
  }
  return {
    row,
    lengths: [...lengths].sort((a, b) => a - b)
  };
}
function elevationSummary(design, model, groups) {
  const summary = [];
  const diameter = model?.groups?.[0]?.diameter_inches ?? design?.bar_diameter_inches;
  const radius = positive(diameter) ? diameter / 2 : null;
  const mats = Array.isArray(design?.spread?.mats) ? design.spread.mats : [];
  const bearings = mats.map((mat) => number(mat?.bearing_elevation_inches));
  const order = bearings.map((bearing, index) => ({ bearing, index })).sort((a, b) => (a.bearing ?? Infinity) - (b.bearing ?? Infinity));
  const tier = new Map(order.map((entry, rank) => [entry.index, rank]));
  mats.forEach((mat, index) => {
    const id = text(mat?.id);
    if (!id) return;
    const xRun = groups.find((group) => group.id === `${id}/x`);
    const zRun = groups.find((group) => group.id === `${id}/z`);
    const bearing = bearings[index];
    summary.push({
      kind: "mat",
      index,
      tier: tier.get(index) ?? index,
      mat_id: id,
      bearing_elevation_inches: bearing,
      x_bars: xRun ? {
        count: xRun.count,
        cut_length_inches: xRun.cut_length_inches,
        elevation_inches: bearing !== null && radius !== null ? bearing + radius : null
      } : null,
      z_bars: zRun ? {
        count: zRun.count,
        cut_length_inches: zRun.cut_length_inches,
        elevation_inches: bearing !== null && radius !== null ? bearing + 3 * radius : null
      } : null,
      crossings: xRun && zRun ? xRun.count * zRun.count : null
    });
  });
  const longitudinal = design?.pillar?.longitudinal;
  const cageRun = groups.find((group) => group.id === "pillar/longitudinal");
  if (cageRun) {
    const bottom = number(longitudinal?.bottom_end_inches);
    const top = number(longitudinal?.top_end_inches);
    summary.push({
      kind: "pillar_cage",
      index: 0,
      bar_count: cageRun.count,
      cut_length_inches: cageRun.cut_length_inches,
      bottom_elevation_inches: bottom,
      top_elevation_inches: top,
      radius_inches: number(longitudinal?.radius_inches)
    });
  }
  (Array.isArray(design?.pillar?.hoops) ? design.pillar.hoops : []).forEach((hoop, index) => {
    const run = groups.find((group) => group.id === hoop?.id && group.role === "hoop");
    if (!run) return;
    summary.push({
      kind: "pillar_hoop",
      index,
      hoop_id: text(hoop?.id) || run.id,
      center_y_inches: number(hoop?.center_y_inches),
      centerline_diameter_inches: number(hoop?.centerline_diameter_inches),
      cut_length_inches: run.cut_length_inches
    });
  });
  return summary;
}
function packFirstFitDecreasing(pieces, lengths) {
  const bins = [];
  for (const piece of pieces) {
    let target = null;
    for (const bin of bins) {
      if (bin.remaining + FIT_TOLERANCE >= piece.cut_length_inches) {
        target = bin;
        break;
      }
    }
    if (!target) {
      const stock = lengths.find((length) => length + FIT_TOLERANCE >= piece.cut_length_inches);
      if (stock === void 0) return null;
      target = { stock_length_inches: stock, remaining: stock, cuts: /* @__PURE__ */ new Map() };
      bins.push(target);
    }
    target.remaining -= piece.cut_length_inches;
    if (target.remaining < 0 && target.remaining > -FIT_TOLERANCE) target.remaining = 0;
    target.cuts.set(piece.cut_length_inches, (target.cuts.get(piece.cut_length_inches) ?? 0) + 1);
  }
  return bins;
}
function calculateFoundationReinforcementCutSchedule({
  item,
  design,
  model,
  material,
  inventory = [],
  maxPieces = MAX_PIECES
} = {}) {
  const issues = [];
  const issue = (field, code, message, severity = "error") => issues.push({ field, code, message, severity });
  const result = base("unavailable");
  result.issues = issues;
  if (model?.version !== 2 || !["valid", "off"].includes(model.status)) return result;
  if (model.status === "off") {
    return { ...base("not_required"), instance_count: model.instanceCount ?? null, issues };
  }
  const instanceCount = whole(model.instanceCount) && model.instanceCount > 0 ? model.instanceCount : null;
  if (instanceCount === null) {
    issue(
      "model.instanceCount",
      "reinforcement_numeric_range_invalid",
      "A cut schedule requires a known positive foundation instance count."
    );
    return { ...result, issues };
  }
  result.instance_count = instanceCount;
  const groups = Array.isArray(model.groups) ? model.groups : [];
  let malformedRuns = 0;
  for (const group of groups) {
    const run = isRecord(group) && STEEL_ROLES.includes(group.role) && whole(group.count) && group.count > 0 && positive(group.cut_length_inches) && positive(group.diameter_inches) ? group : null;
    if (!run) {
      malformedRuns += 1;
      continue;
    }
    result.cut_lines.push({
      source_run_id: run.id,
      role: run.role,
      mat_id: matRun(run.id)?.mat_id ?? null,
      bar_size: null,
      bar_diameter_inches: run.diameter_inches,
      cut_length_inches: run.cut_length_inches,
      shape: ROLE_SHAPES[run.role],
      bend_code: null,
      quantity_per_instance: run.count,
      quantity_total: run.count * instanceCount
    });
  }
  if (malformedRuns) {
    issue(
      "model.groups",
      "reinforcement_cut_schedule_run_invalid",
      `${malformedRuns} modeled bar run${malformedRuns === 1 ? "" : "s"} could not be scheduled; the schedule is incomplete.`
    );
    return { ...result, issues };
  }
  result.piece_count_total = result.cut_lines.reduce((sum, line) => sum + line.quantity_total, 0);
  if (!result.cut_lines.length) return { ...result, status: "resolved", issues };
  const { row: stockRow, lengths } = stockPool(material, inventory, issue);
  const barSize = text(stockRow?.rebar_size) || null;
  result.bar_size = barSize;
  result.bar_diameter_inches = result.cut_lines[0]?.bar_diameter_inches ?? null;
  for (const line of result.cut_lines) line.bar_size = barSize;
  result.elevation_summary = elevationSummary(design, model, groups);
  if (!lengths.length) {
    issue(
      "stock_lengths",
      "reinforcement_stock_length_unconfigured",
      material?.kind === "manual" ? "A manual rebar basis carries no catalog stock lengths; the cut lines stand but the stock/waste plan is unresolved \u2014 record stock lengths or pin a catalog row." : "The configured rebar catalog row declares no usable stock lengths; the cut lines stand but the stock/waste plan is unresolved \u2014 record rebar stock length metadata on the catalog row.",
      "warning"
    );
    return { ...result, status: "unresolved", issues };
  }
  if (result.piece_count_total > maxPieces) {
    issue(
      "model.groups",
      "reinforcement_cut_schedule_budget_exceeded",
      `${result.piece_count_total} total cut pieces exceed the ${maxPieces}-piece schedule budget; cut lines are reported but stock packing is skipped.`,
      "warning"
    );
    return { ...result, status: "unresolved", issues };
  }
  const byBar = /* @__PURE__ */ new Map();
  for (const line of result.cut_lines) {
    const key = `diameter:${line.bar_diameter_inches}`;
    if (!byBar.has(key)) byBar.set(key, { bar_group: key, bar_size: barSize, bar_diameter_inches: line.bar_diameter_inches, lines: [] });
    byBar.get(key).lines.push(line);
  }
  const stock = {
    source_inventory_id: typeof stockRow?.id === "string" ? stockRow.id : null,
    lengths_inches: lengths,
    groups: [],
    totals: {
      total_linear_inches_required: 0,
      stock_linear_inches_purchased: 0,
      stock_count_total: 0,
      waste_inches: 0,
      waste_pct: 0
    }
  };
  let infeasible = false;
  for (const bar of byBar.values()) {
    const pieces = bar.lines.flatMap((line, lineIndex) => Array.from(
      { length: line.quantity_total },
      () => ({ cut_length_inches: line.cut_length_inches, lineIndex })
    )).sort((a, b) => b.cut_length_inches - a.cut_length_inches || a.lineIndex - b.lineIndex);
    const packed = packFirstFitDecreasing(pieces, lengths);
    if (packed === null) {
      const longest = bar.lines.reduce((max, line) => Math.max(max, line.cut_length_inches), 0);
      issue(
        "stock_lengths",
        "reinforcement_cut_exceeds_stock",
        `A ${longest}-in ${bar.bar_size ?? `\u2300${bar.bar_diameter_inches}in`} cut exceeds the longest configured stock (${Math.max(...lengths)} in); the run cannot be fabricated from the configured stock \u2014 update the catalog stock lengths or split the authored run.`
      );
      infeasible = true;
      continue;
    }
    const bins = packed.map((bin, index) => ({
      index,
      stock_length_inches: bin.stock_length_inches,
      cuts: [...bin.cuts.entries()].sort((a, b) => b[0] - a[0]).map(([cut_length_inches, quantity]) => ({ cut_length_inches, quantity })),
      offcut_inches: bin.remaining
    }));
    const byLength = /* @__PURE__ */ new Map();
    for (const bin of bins) {
      const entry = byLength.get(bin.stock_length_inches) ?? { stock_length_inches: bin.stock_length_inches, stock_count: 0, pieces_per_stock: [], offcut_inches: 0 };
      entry.stock_count += 1;
      entry.pieces_per_stock.push(bin.cuts.reduce((sum, cut) => sum + cut.quantity, 0));
      entry.offcut_inches += bin.offcut_inches;
      byLength.set(bin.stock_length_inches, entry);
    }
    const groupOut = {
      bar_group: bar.bar_group,
      bar_size: bar.bar_size,
      bar_diameter_inches: bar.bar_diameter_inches,
      bins,
      by_length: [...byLength.values()].sort((a, b) => a.stock_length_inches - b.stock_length_inches).map((entry) => ({
        ...entry,
        waste_pct: entry.stock_count * entry.stock_length_inches > 0 ? entry.offcut_inches / (entry.stock_count * entry.stock_length_inches) * 100 : 0
      })),
      totals: { pieces: pieces.length, linear_inches_required: 0, stock_linear_inches_purchased: 0, stock_count: bins.length, offcut_inches: 0, waste_pct: 0 }
    };
    for (const bin of bins) {
      groupOut.totals.stock_linear_inches_purchased += bin.stock_length_inches;
      groupOut.totals.offcut_inches += bin.offcut_inches;
    }
    groupOut.totals.linear_inches_required = bar.lines.reduce((sum, line) => sum + line.cut_length_inches * line.quantity_total, 0);
    groupOut.totals.waste_pct = groupOut.totals.stock_linear_inches_purchased > 0 ? groupOut.totals.offcut_inches / groupOut.totals.stock_linear_inches_purchased * 100 : 0;
    stock.groups.push(groupOut);
    stock.totals.total_linear_inches_required += groupOut.totals.linear_inches_required;
    stock.totals.stock_linear_inches_purchased += groupOut.totals.stock_linear_inches_purchased;
    stock.totals.stock_count_total += groupOut.totals.stock_count;
  }
  stock.totals.waste_inches = stock.totals.stock_linear_inches_purchased - stock.totals.total_linear_inches_required;
  stock.totals.waste_pct = stock.totals.stock_linear_inches_purchased > 0 ? stock.totals.waste_inches / stock.totals.stock_linear_inches_purchased * 100 : 0;
  result.stock = stock.groups.length ? stock : null;
  result.status = infeasible ? "unresolved" : "resolved";
  return result;
}
export {
  calculateFoundationReinforcementCutSchedule
};
