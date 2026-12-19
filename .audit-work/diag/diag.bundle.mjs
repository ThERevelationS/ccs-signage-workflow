// src/components/estimator/foundation/foundationSceneTransforms.js
var INCHES_PER_FOOT = 12;
var PLAN_TO_WORLD_SCALE = 1 / INCHES_PER_FOOT;
var DEFAULT_PLAN_EXTENT = Object.freeze({ width: 480, depth: 320 });
var DEFAULT_ZOOM_RANGE = Object.freeze({ min: 0.5, max: 2 });
var fin = (v) => typeof v === "number" && Number.isFinite(v);
var DEG_TO_RAD = Math.PI / 180;
function planPointOf(point) {
  if (!point || typeof point !== "object") return null;
  const x = fin(point.x) ? point.x : fin(point.x_inches) ? point.x_inches : null;
  const z = fin(point.z) ? point.z : fin(point.z_inches) ? point.z_inches : null;
  if (x === null || z === null) return null;
  return { x, z };
}

// src/components/estimator/foundation/foundationLayoutModel.js
var FOUNDATION_LAYOUT_WIDTH_INCHES = 480;
var FOUNDATION_LAYOUT_DEPTH_INCHES = 320;
var finiteNumber = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
function foundationLayoutFootprint(item) {
  if (!item || typeof item !== "object") return null;
  const w = item.foundation_type === "pillar" ? finiteNumber(item.diameter) : finiteNumber(item.length_inches);
  const d = item.foundation_type === "pillar" ? finiteNumber(item.diameter) : finiteNumber(item.width_inches);
  if (w === null || d === null || w <= 0 || d <= 0) return null;
  return { width: w, depth: d };
}
function layoutPositionInches(item) {
  if (!item || typeof item !== "object") return { valid: false, x_inches: 0, z_inches: 0 };
  const read = (v) => {
    if (v === void 0 || v === null) return 0;
    return finiteNumber(v);
  };
  const x = read(item.x_inches);
  const z = read(item.z_inches);
  if (x === null || z === null) return { valid: false, x_inches: 0, z_inches: 0 };
  return { valid: true, x_inches: x, z_inches: z };
}
function layoutItemKey(item, index) {
  if (item?.component_id) return `component:${item.component_id}`;
  if (item?.id !== void 0 && item?.id !== null) return `legacy:${item.id}`;
  return `index:${index}`;
}

// src/components/estimator/foundation/foundationSceneInput.js
var PLAN_EXTENT = Object.freeze({
  width: FOUNDATION_LAYOUT_WIDTH_INCHES,
  depth: FOUNDATION_LAYOUT_DEPTH_INCHES
});
var DEFAULT_HIT_TOLERANCES = Object.freeze({
  edgeInches: 3,
  vertexInches: 4,
  poleInches: 4
});
function wallPlanGeometry(wall) {
  const raw = wall?.shape?.points;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const points = [];
  const indices = [];
  raw.forEach((p, i) => {
    const q = planPointOf(p);
    if (q) {
      points.push(q);
      indices.push(i);
    }
  });
  if (!points.length) return null;
  return { points, indices, closed: wall?.shape?.closed === true && points.length >= 3 };
}
var SCENE_EDIT_ITEM_MOVE = "item-move";

// src/components/estimator/foundation/foundationSceneSelection.js
var REGION_SELECT_MODES = Object.freeze(["intersect", "contain"]);
var SCENE_NODE_KINDS = Object.freeze([
  "item",
  "wall",
  "wall-segment",
  "pole",
  "pole-sign",
  "wall-cap",
  "cabinet"
]);
var COLLECTION_OF_KIND = Object.freeze({
  item: "items",
  wall: "walls",
  "wall-segment": "walls",
  pole: "poles",
  "pole-sign": "poles",
  "wall-cap": "wall_caps",
  cabinet: "signage_cabinets"
});
function sceneCollections(scene) {
  const s = scene && typeof scene === "object" ? scene : {};
  return {
    items: Array.isArray(s.items) ? s.items : [],
    walls: Array.isArray(s.walls) ? s.walls : [],
    poles: Array.isArray(s.poles) ? s.poles : [],
    wall_caps: Array.isArray(s.wall_caps) ? s.wall_caps : Array.isArray(s.wallCaps) ? s.wallCaps : [],
    signage_cabinets: Array.isArray(s.signage_cabinets) ? s.signage_cabinets : Array.isArray(s.signageCabinets) ? s.signageCabinets : []
  };
}
var sceneNodeId = Object.freeze({
  item: (key) => `item:${key}`,
  pole: (key) => `pole:${key}`,
  wall: (key) => `wall:${key}`,
  wallSegment: (wallKey, ref) => `wall-segment:${wallKey}|${ref}`,
  poleSign: (poleKey, ref) => `pole-sign:${poleKey}|${ref}`,
  wallCap: (key) => `wall-cap:${key}`,
  cabinet: (key) => `cabinet:${key}`
});
function parseSceneNodeId(id) {
  if (typeof id !== "string" || !id) return null;
  const prefixed = (prefix, kind, sub) => {
    if (!id.startsWith(prefix)) return null;
    const body = id.slice(prefix.length);
    if (!sub) return { kind, key: body, parentKey: null, ref: null };
    const cut = body.lastIndexOf("|");
    if (cut < 0) return { kind, key: body, parentKey: null, ref: null };
    return { kind, key: body.slice(0, cut), parentKey: body.slice(0, cut), ref: body.slice(cut + 1) };
  };
  return prefixed("wall-segment:", "wall-segment", true) || prefixed("pole-sign:", "pole-sign", true) || prefixed("wall-cap:", "wall-cap") || prefixed("item:", "item") || prefixed("wall:", "wall") || prefixed("pole:", "pole") || prefixed("cabinet:", "cabinet") || null;
}
var wallSegmentCount = (wall) => {
  const g = wallPlanGeometry(wall);
  if (!g || g.points.length < 2) return 0;
  return g.closed ? g.points.length : g.points.length - 1;
};
function resolveSceneNode(scene, nodeId) {
  const parsed = parseSceneNodeId(nodeId);
  if (!parsed) return null;
  const cols = sceneCollections(scene);
  const findRow = (rows, key) => {
    const i = (rows || []).findIndex((r, j) => layoutItemKey(r, j) === key);
    return i >= 0 ? { row: rows[i], index: i } : null;
  };
  switch (parsed.kind) {
    case "item":
    case "pole":
    case "wall":
    case "wall-cap":
    case "cabinet": {
      const found = findRow(cols[COLLECTION_OF_KIND[parsed.kind]], parsed.key);
      if (!found) return null;
      return {
        node: parsed.kind,
        collection: COLLECTION_OF_KIND[parsed.kind],
        index: found.index,
        row: found.row,
        id: nodeId
      };
    }
    case "wall-segment": {
      const found = findRow(cols.walls, parsed.key);
      if (!found) return null;
      const segs = Array.isArray(found.row?.shape?.segments) ? found.row.shape.segments : [];
      let si = -1;
      if (parsed.ref?.startsWith("component:")) {
        si = segs.findIndex((s) => s?.component_id === parsed.ref.slice(10));
      } else if (parsed.ref?.startsWith("index:")) {
        const n = parseInt(parsed.ref.slice(6), 10);
        si = Number.isInteger(n) && n >= 0 && n < Math.max(wallSegmentCount(found.row), segs.length) ? n : -1;
      }
      if (si < 0) return null;
      return {
        node: "wall-segment",
        collection: "walls",
        index: found.index,
        row: found.row,
        wallIndex: found.index,
        segmentIndex: si,
        segment: segs[si] ?? null,
        id: nodeId
      };
    }
    case "pole-sign": {
      const found = findRow(cols.poles, parsed.key);
      if (!found) return null;
      const signs = Array.isArray(found.row?.signs) ? found.row.signs : [];
      let si = -1;
      if (parsed.ref?.startsWith("component:")) {
        si = signs.findIndex((s) => s?.component_id === parsed.ref.slice(10));
      } else if (parsed.ref?.startsWith("index:")) {
        const n = parseInt(parsed.ref.slice(6), 10);
        si = Number.isInteger(n) && n >= 0 && n < signs.length ? n : -1;
      }
      if (si < 0) return null;
      return {
        node: "pole-sign",
        collection: "poles",
        index: found.index,
        row: found.row,
        poleIndex: found.index,
        signIndex: si,
        sign: signs[si] ?? null,
        id: nodeId
      };
    }
    default:
      return null;
  }
}

// src/components/estimator/foundation/foundationSceneEditOps.js
var SCENE_OP_KINDS = Object.freeze({
  move: SCENE_EDIT_ITEM_MOVE,
  resize: "item-resize",
  rotate: "item-rotate",
  geometry: "item-geometry",
  multi: "scene-multi"
});
var ITEM_RESIZE_HANDLES = Object.freeze([
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w"
]);
var ALIGN_EDGES = Object.freeze([
  "left",
  "centerX",
  "right",
  "top",
  "centerZ",
  "bottom"
]);
var DISTRIBUTE_AXES = Object.freeze(["x", "z"]);
var DEFAULT_DUPLICATE_OFFSET_INCHES = Object.freeze({ x: 12, z: 12 });
var WHOLE_ROW_KINDS = Object.freeze(["item", "pole", "wall", "wall-cap", "cabinet"]);
var PLANAR_KINDS = Object.freeze(["item", "pole", "wall"]);
var COLLECTION_OF_KIND2 = Object.freeze({
  item: "items",
  pole: "poles",
  wall: "walls",
  "wall-cap": "wall_caps",
  cabinet: "signage_cabinets"
});

// src/components/estimator/foundation/foundationReparentModel.js
var isId = (v) => typeof v === "string" && v.length > 0;
var isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var has = (row, field) => Object.prototype.hasOwnProperty.call(row ?? {}, field);
var isReservedRef = (v) => typeof v === "string" && v.startsWith("unresolved:");
var REPARENT_CHILD_KINDS = Object.freeze(["pole", "wall-cap", "cabinet"]);
var REPARENT_PARENT_KINDS = Object.freeze(["item", "pole", "wall", "wall-segment", "standalone"]);
var REPARENT_KEEP_MODES = Object.freeze(["world", "local"]);
var CHILD_SPEC = Object.freeze({
  pole: { collection: "poles", parents: ["item"], nodeId: sceneNodeId.pole },
  "wall-cap": { collection: "wall_caps", parents: ["wall", "wall-segment"], nodeId: sceneNodeId.wallCap },
  cabinet: { collection: "signage_cabinets", parents: ["pole", "item"], nodeId: sceneNodeId.cabinet }
});
var COLLECTION_TO_KIND = Object.freeze({
  poles: "pole",
  wall_caps: "wall-cap",
  signage_cabinets: "cabinet"
});
var ROW_OF_KIND = Object.freeze({
  item: "items",
  pole: "poles",
  wall: "walls",
  "wall-cap": "wall_caps",
  cabinet: "signage_cabinets"
});
var byComponentId = (rows, id) => {
  if (!isId(id)) return null;
  const i = (rows || []).findIndex((r) => r?.component_id === id);
  return i >= 0 ? { row: rows[i], index: i } : null;
};
var legacyIndex = (v, count) => {
  const n = typeof v === "string" && /^\d+$/.test(v) ? parseInt(v, 10) : v;
  if (!Number.isInteger(n) || n < 0 || n >= count) return null;
  return n;
};
var nodeIdOf = (kind, row, index) => {
  if (kind === "item") return sceneNodeId.item(layoutItemKey(row, index));
  if (kind === "wall") return sceneNodeId.wall(layoutItemKey(row, index));
  const make = CHILD_SPEC[kind]?.nodeId;
  return make ? make(layoutItemKey(row, index)) : null;
};
var parentLinkOf = (cols, kind, row) => {
  if (!isRecord(row)) return null;
  const link = (parentKind, canonField, mirrorField, parentRows) => {
    if (has(row, canonField)) {
      const v = row[canonField];
      return isId(v) ? { kind: parentKind, componentId: v, via: "canon" } : null;
    }
    const i = legacyIndex(row?.[mirrorField], parentRows.length);
    return i !== null ? { kind: parentKind, componentId: parentRows[i]?.component_id ?? null, index: i, via: "legacy" } : null;
  };
  if (kind === "pole") return link("item", "foundation_component_id", "foundation_idx", cols.items);
  if (kind === "cabinet") {
    if (row.mount === "pole") return link("pole", "pole_component_id", "pole_index", cols.poles);
    if (row.mount === "foundation") return link("item", "foundation_component_id", "foundation_index", cols.items);
    return null;
  }
  if (kind === "wall-cap") return link("wall", "wall_component_id", "wall_index", cols.walls);
  return null;
};
function reparentParentOf(scene, kind, row) {
  const cols = sceneCollections(scene);
  if (!CHILD_SPEC[kind] || !isRecord(row)) return null;
  const resolve = (link) => {
    if (!link) return { kind: "standalone" };
    if (isReservedRef(link.componentId)) return { kind: "unresolved", componentId: link.componentId };
    const coll = ROW_OF_KIND[link.kind];
    const found = coll ? byComponentId(cols[coll], link.componentId) : null;
    if (!found) return { kind: "dangling", componentId: link.componentId };
    return {
      kind: link.kind,
      componentId: link.componentId,
      index: found.index,
      nodeId: nodeIdOf(link.kind, found.row, found.index),
      via: link.via ?? "canon"
    };
  };
  if (kind === "pole") return resolve(parentLinkOf(cols, kind, row));
  if (kind === "cabinet") {
    const out = resolve(parentLinkOf(cols, kind, row));
    out.mount = row.mount ?? null;
    return out;
  }
  const wallLink = parentLinkOf(cols, kind, row);
  if (!wallLink) return { kind: "standalone" };
  if (isReservedRef(wallLink.componentId)) return { kind: "unresolved", componentId: wallLink.componentId };
  const wall = byComponentId(cols.walls, wallLink.componentId);
  if (!wall) return { kind: "dangling", componentId: wallLink.componentId };
  const wallNodeId = sceneNodeId.wall(layoutItemKey(wall.row, wall.index));
  const base = { componentId: wallLink.componentId, index: wall.index, nodeId: wallNodeId, via: wallLink.via ?? "canon" };
  const segs = Array.isArray(wall.row?.shape?.segments) ? wall.row.shape.segments : [];
  const segRef = row.segment_component_id;
  if (!isId(segRef)) {
    const si2 = legacyIndex(row.segment_index, segs.length);
    const segRow = si2 !== null ? segs[si2] : null;
    if (segRow && isId(segRow.component_id) && !isReservedRef(segRow.component_id)) {
      return {
        kind: "wall-segment",
        componentId: segRow.component_id,
        index: si2,
        wallComponentId: wallLink.componentId,
        wallIndex: wall.index,
        nodeId: sceneNodeId.wallSegment(layoutItemKey(wall.row, wall.index), `component:${segRow.component_id}`),
        via: "legacy"
      };
    }
    return { kind: "wall", ...base };
  }
  if (isReservedRef(segRef)) {
    return { kind: "wall", ...base, segment: { kind: "unresolved", componentId: segRef } };
  }
  const si = segs.findIndex((s) => s?.component_id === segRef);
  if (si < 0) {
    return { kind: "wall", ...base, segment: { kind: "dangling", componentId: segRef } };
  }
  return {
    kind: "wall-segment",
    componentId: segRef,
    index: si,
    wallComponentId: wallLink.componentId,
    wallIndex: wall.index,
    nodeId: sceneNodeId.wallSegment(layoutItemKey(wall.row, wall.index), `component:${segRef}`),
    via: "canon"
  };
}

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
var LANDSCAPE_VISUAL_OBJECTS = [
  { key: "tree", label: "Tree", color: "#166534", height_inches: 96, radius_inches: 24 },
  { key: "shrub", label: "Shrub", color: "#15803d", height_inches: 18, radius_inches: 12 },
  { key: "light", label: "Light", color: "#f59e0b", height_inches: 72, radius_inches: 2 },
  { key: "boulder", label: "Boulder", color: "#57534e", height_inches: 30, radius_inches: 18 }
];
var VISUAL_PREFIX = "visual:";
var isVisualCellKey = (key) => typeof key === "string" && key.startsWith(VISUAL_PREFIX);
var visualObjectByKey = (key) => isVisualCellKey(key) ? LANDSCAPE_VISUAL_OBJECTS.find((o) => o.key === key.slice(VISUAL_PREFIX.length)) : void 0;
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

// src/components/estimator/foundation/foundationSceneDiagnostics.js
var PLAN_W = 480;
var PLAN_D = 320;
var itemRowName = (item, index) => typeof item?.description === "string" && item.description.trim() || `Foundation ${index + 1}`;
var rectOverlap = (a, b) => {
  const verts = (r) => {
    const c = Math.cos(r.rot * Math.PI / 180), s = Math.sin(r.rot * Math.PI / 180);
    const hw = r.w / 2, hd = r.d / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [r.cx + x * c - z * s, r.cz + x * s + z * c]);
  };
  const va = verts(a), vb = verts(b);
  const axes = [
    [Math.cos(a.rot * Math.PI / 180), Math.sin(a.rot * Math.PI / 180)],
    [-Math.sin(a.rot * Math.PI / 180), Math.cos(a.rot * Math.PI / 180)],
    [Math.cos(b.rot * Math.PI / 180), Math.sin(b.rot * Math.PI / 180)],
    [-Math.sin(b.rot * Math.PI / 180), Math.cos(b.rot * Math.PI / 180)]
  ];
  for (const [ax, az] of axes) {
    const pr = (vs) => vs.map(([x, z]) => x * ax + z * az);
    const pa = pr(va), pb = pr(vb);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
};
var itemRect = (item, index) => {
  const fp = foundationLayoutFootprint(item);
  const pos = layoutPositionInches(item);
  if (!fp || !pos.valid) return null;
  return {
    cx: pos.x_inches + fp.width / 2,
    cz: pos.z_inches + fp.depth / 2,
    w: fp.width,
    d: fp.depth,
    rot: Number(item.rotation_degrees) || 0
  };
};
var pointInRect = (px, pz, r) => {
  const c = Math.cos(r.rot * Math.PI / 180), s = Math.sin(r.rot * Math.PI / 180);
  const dx = px - r.cx, dz = pz - r.cz;
  const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  return Math.abs(lx) <= r.w / 2 && Math.abs(lz) <= r.d / 2;
};
function foundationSceneDiagnostics(scene) {
  const findings = [];
  const FIX_HINTS = {
    "pole-edge-clearance": "raise the mount height above the base offset",
    "sign-mount-mismatch": "change the sign's mount_type to pole or move it off the pole",
    "anchor-assembly-held": "record the anchor-bolt pattern (count/circle/embedment)",
    "mortar-joint-held": "record the mortar joint width (inches)",
    "brick-bond-held": "record the coursing bond (running/stack/Flemish)",
    "cap-miter-held": "record the cap miter cut (degrees)",
    "cap-joint-held": "record the cap joint width (inches)",
    "landscape-waste-held": "record a valid waste_fraction (0..1)",
    "impossible-fit": "lower the mount height or shorten the sign",
    "unresolvable-mount": "remount or detach the object",
    "unmounted-cap": "bind the cap to a wall or wall segment",
    "wall-cap-over-position": "shorten the cap or reposition it within the segment"
  };
  const push = (severity, kind, message, nodeIds) => findings.push({ severity, kind, message, nodeIds: nodeIds.filter(Boolean), issue_severity: severity, issue_fix_hint: FIX_HINTS[kind] || null });
  const items = scene?.items || [], poles = scene?.poles || [];
  const walls = scene?.walls || [], caps = scene?.wall_caps || [], cabinets = scene?.signage_cabinets || [];
  const landscape = scene?.landscape || null;
  const photos = Array.isArray(scene?.reference_photos) ? scene.reference_photos : [];
  photos.forEach((p, pi) => {
    const rd = p?.reported_dims;
    if (rd && typeof rd === "object") {
      items.forEach((item, i) => {
        const claimType = typeof rd.foundation_type === "string" && rd.foundation_type ? rd.foundation_type : null;
        const realType = typeof item.foundation_type === "string" && item.foundation_type ? item.foundation_type : null;
        if (claimType && realType && claimType !== realType) {
          push(
            "warning",
            "photo-catalog-mismatch",
            `Photo ${pi + 1}'s reported foundation type ("${claimType}") contradicts ${itemRowName(item, i)}'s authored type ("${realType}") -- review the photo's claim.`,
            [sceneNodeId.item(layoutItemKey(item, i))]
          );
        }
        const claimMat = typeof rd.material === "string" && rd.material ? rd.material : null;
        const realMat = typeof item.material_type === "string" && item.material_type ? item.material_type : null;
        if (claimMat && realMat && claimMat !== realMat) {
          push(
            "warning",
            "photo-catalog-mismatch",
            `Photo ${pi + 1}'s reported material ("${claimMat}") contradicts ${itemRowName(item, i)}'s authored material ("${realMat}") -- review the photo's claim.`,
            [sceneNodeId.item(layoutItemKey(item, i))]
          );
        }
      });
    }
    if (!rd || typeof rd !== "object") return;
    items.forEach((item, i) => {
      const claimL = Number(rd.length_inches), claimW = Number(rd.width_inches);
      const realL = Number(item.length_inches), realW = Number(item.width_inches);
      if (Number.isFinite(claimL) && Number.isFinite(realL) && Math.abs(claimL - realL) > 6) {
        push(
          "warning",
          "photo-contradicts-geometry",
          `Photo ${pi + 1}'s reported length (${claimL}") contradicts ${itemRowName(item, i)}'s authored length (${realL}") -- review the photo's claim.`,
          [sceneNodeId.item(layoutItemKey(item, i))]
        );
      }
      if (Number.isFinite(claimW) && Number.isFinite(realW) && Math.abs(claimW - realW) > 6) {
        push(
          "warning",
          "photo-contradicts-geometry",
          `Photo ${pi + 1}'s reported width (${claimW}") contradicts ${itemRowName(item, i)}'s authored width (${realW}") -- review the photo's claim.`,
          [sceneNodeId.item(layoutItemKey(item, i))]
        );
      }
      const claimQty = Number(rd.quantity), realQty = Number(item.quantity);
      if (Number.isFinite(claimQty) && Number.isFinite(realQty) && claimQty !== realQty) {
        push(
          "warning",
          "photo-quantity-mismatch",
          `Photo ${pi + 1}'s reported quantity (${claimQty}) contradicts ${itemRowName(item, i)}'s authored quantity (${realQty}) -- review the photo's claim.`,
          [sceneNodeId.item(layoutItemKey(item, i))]
        );
      }
    });
    const claimUnits = typeof rd.units === "string" && rd.units ? rd.units.toLowerCase() : null;
    if (claimUnits && !["in", "inch", "inches", '"'].includes(claimUnits)) {
      push(
        "warning",
        "photo-scale-mismatch",
        `Photo ${pi + 1}'s reported units ("${rd.units}") contradict the scene's inches-units -- review the photo's scale claim.`,
        []
      );
    }
    const claimMount = typeof rd.mount_type === "string" && rd.mount_type ? rd.mount_type : null;
    if (claimMount) {
      (poles || []).forEach((pole, pi2) => {
        (pole.signs || []).forEach((s, si) => {
          const realMount = typeof s?.mount_type === "string" && s.mount_type ? s.mount_type : "pole";
          if (claimMount !== realMount) {
            push(
              "warning",
              "photo-mount-mismatch",
              `Photo ${pi + 1}'s reported mount ("${claimMount}") contradicts pole ${pi2 + 1} sign ${si + 1}'s authored mount ("${realMount}") -- review the photo's claim.`,
              []
            );
          }
        });
      });
    }
  });
  const rects = items.map((item, i) => ({ item, index: i, rect: itemRect(item, i) }));
  rects.forEach(({ item, index, rect }) => {
    const id = sceneNodeId.item(layoutItemKey(item, index));
    if (!rect) {
      push("warning", "unplaced", `${itemRowName(item, index)} has no valid plan placement -- fix its dimensions or position.`, [id]);
      return;
    }
    const out = rect.cx - rect.w / 2 < -0.5 || rect.cx + rect.w / 2 > PLAN_W + 0.5 || rect.cz - rect.d / 2 < -0.5 || rect.cz + rect.d / 2 > PLAN_D + 0.5;
    if (out) push("warning", "out-of-bounds", `${itemRowName(item, index)} sits partly outside the plan area.`, [id]);
  });
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i], b = rects[j];
      if (!a.rect || !b.rect) continue;
      if (rectOverlap(a.rect, b.rect)) {
        push(
          "error",
          "clash",
          `${itemRowName(a.item, a.index)} and ${itemRowName(b.item, b.index)} footprints overlap.`,
          [sceneNodeId.item(layoutItemKey(a.item, a.index)), sceneNodeId.item(layoutItemKey(b.item, b.index))]
        );
      }
    }
  }
  poles.forEach((pole, i) => {
    if (!pole || typeof pole !== "object") return;
    const poleId = sceneNodeId.pole(layoutItemKey(pole, i));
    const parent = reparentParentOf(scene, "pole", pole);
    if (parent?.kind === "dangling") {
      push("error", "unresolvable-mount", `Pole ${i + 1} is mounted to a foundation that no longer exists -- remount or detach it.`, [poleId]);
      return;
    }
    if (parent?.kind === "unresolved") {
      push("warning", "legacy-mount", `Pole ${i + 1}'s mount is stored in legacy form -- save once to normalize it.`, [poleId]);
    }
    const px = Number(pole.x_inches), pz = Number(pole.z_inches);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return;
    const inside = rects.filter(({ rect }) => rect && pointInRect(px, pz, rect));
    if (!parent?.componentId && inside.length > 0) {
      push(
        "info",
        "mount-candidate",
        `Pole ${i + 1} stands unmounted inside ${itemRowName(inside[0].item, inside[0].index)} -- select it and Mount to attach.`,
        [poleId, sceneNodeId.item(layoutItemKey(inside[0].item, inside[0].index))]
      );
    }
    if (inside.length > 1 && !parent?.componentId) {
      push(
        "warning",
        "ambiguous-footprint",
        `Pole ${i + 1} sits inside ${inside.length} overlapping foundations -- mount it to pick one.`,
        [poleId, ...inside.map((r) => sceneNodeId.item(layoutItemKey(r.item, r.index)))]
      );
    }
    if (parent?.componentId) {
      const target = rects.find((r) => r.item?.component_id === parent.componentId);
      if (target?.rect && !pointInRect(px, pz, target.rect)) {
        push(
          "warning",
          "mounted-off-foundation",
          `Pole ${i + 1} is mounted to ${itemRowName(target.item, target.index)} but its position lies outside that footing -- move it onto the footing or remount it.`,
          [poleId, sceneNodeId.item(layoutItemKey(target.item, target.index))]
        );
      }
    }
    const poleTop = (Number(pole.base_offset_inches) || 0) + (Number(pole.height_inches) || 0);
    if (poleTop > 0) {
      (pole.signs || []).forEach((s, si) => {
        const mh = Number(s?.mount_height_inches), sh = Number(s?.height_inches);
        if (Number.isFinite(mh) && Number.isFinite(sh) && mh + sh > poleTop + 0.5) {
          push(
            "warning",
            "impossible-fit",
            `Pole ${i + 1} sign ${si + 1} rises to ${Math.round(mh + sh)}in but the pole tops out at ${Math.round(poleTop)}in -- lower the mount height or shorten the sign.`,
            [poleId]
          );
        }
        const baseOff = Number(pole.base_offset_inches) || 0;
        if (Number.isFinite(mh) && mh < baseOff - 0.5) {
          push(
            "warning",
            "pole-edge-clearance",
            `Pole ${i + 1} sign ${si + 1} mounts at ${Math.round(mh)}in but the pole's base offset is ${Math.round(baseOff)}in -- the sign hangs below the footing line.`,
            [poleId]
          );
        }
        if (s?.panel_shape === "letters") {
          push(
            "info",
            "sign-letter-mount",
            `Pole ${i + 1} sign ${si + 1} is a letters panel -- each letter mounts individually rather than as a continuous face.`,
            [poleId]
          );
        }
        const signMount = typeof s?.mount_type === "string" && s.mount_type ? s.mount_type : "pole";
        if (signMount !== "pole") {
          push(
            "warning",
            "sign-mount-mismatch",
            `Pole ${i + 1} sign ${si + 1} claims a "${signMount}" mount but lives on a pole -- the mount type and the pole context disagree.`,
            [poleId]
          );
        }
        const linked = s?.linked_product_id;
        if (typeof linked === "string" && linked !== "" && !items.some((it) => it?.component_id === linked)) {
          push(
            "warning",
            "linked-product-missing",
            `Pole ${i + 1} sign ${si + 1}'s linked product no longer exists -- relink it or clear the link.`,
            [poleId]
          );
        }
      });
    }
    if (pole?.anchor_assembly == null || pole.anchor_assembly === "") {
      push(
        "info",
        "anchor-assembly-held",
        `Pole ${i + 1}'s anchor-bolt pattern is not recorded -- record the assembly (bolt count/circle/embedment) for the field.`,
        [poleId]
      );
    }
    const signsArr = pole.signs || [];
    for (let a = 0; a < signsArr.length; a++) {
      const A = signsArr[a];
      const ax = Number(A?.horizontal_offset_inches) || 0, aw = Number(A?.width_inches);
      const amh = Number(A?.mount_height_inches), ash = Number(A?.height_inches);
      if (!Number.isFinite(aw) || aw <= 0 || !Number.isFinite(amh) || !Number.isFinite(ash)) continue;
      for (let b = a + 1; b < signsArr.length; b++) {
        const B = signsArr[b];
        const bx = Number(B?.horizontal_offset_inches) || 0, bw = Number(B?.width_inches);
        const bmh = Number(B?.mount_height_inches), bsh = Number(B?.height_inches);
        if (!Number.isFinite(bw) || bw <= 0 || !Number.isFinite(bmh) || !Number.isFinite(bsh)) continue;
        const xOverlap = ax - aw / 2 < bx + bw / 2 && bx - bw / 2 < ax + aw / 2;
        const yOverlap = amh < bmh + bsh && bmh < amh + ash;
        if (xOverlap && yOverlap) {
          push(
            "warning",
            "sign-horizontal-overlap",
            `Pole ${i + 1} signs ${a + 1} and ${b + 1} overlap in plan + elevation -- check horizontal offset or mount height.`,
            [poleId]
          );
        }
      }
    }
  });
  {
    const diaOf = (p) => Number(p?.diameter_inches) || Number(p?.cross_section?.diameter) || 0;
    for (let a = 0; a < poles.length; a += 1) {
      const pa = poles[a], ax = Number(pa?.x_inches), az = Number(pa?.z_inches);
      if (!Number.isFinite(ax) || !Number.isFinite(az)) continue;
      const ra = diaOf(pa) / 2;
      for (let b = a + 1; b < poles.length; b += 1) {
        const pb = poles[b], bx = Number(pb?.x_inches), bz = Number(pb?.z_inches);
        if (!Number.isFinite(bx) || !Number.isFinite(bz)) continue;
        const minDist = ra + diaOf(pb) / 2;
        if (minDist <= 0) continue;
        const dist = Math.hypot(ax - bx, az - bz);
        if (dist < minDist - 0.01) {
          push(
            "warning",
            "pole-clash",
            `Poles ${a + 1} and ${b + 1} are ${Math.round(dist)}" apart but their diameters need ${Math.round(minDist)}" -- the bores physically overlap; move one.`,
            [sceneNodeId.pole(layoutItemKey(pb, b))]
          );
        }
      }
    }
  }
  caps.forEach((cap, i) => {
    const capId = sceneNodeId.wallCap(layoutItemKey(cap, i));
    const parent = reparentParentOf(scene, "wall-cap", cap);
    if (parent?.kind === "dangling") {
      push("error", "unresolvable-mount", `Wall cap ${i + 1} is bound to a wall that no longer exists -- remount it.`, [capId]);
    } else if (parent?.kind === "unresolved") {
      push("warning", "legacy-mount", `Wall cap ${i + 1}'s mount is stored in legacy form -- save once to normalize it.`, [capId]);
    } else if (!parent?.componentId) {
      push("error", "unmounted-cap", `Wall cap ${i + 1} isn't bound to a wall or wall segment -- it won't be billed to any wall.`, [capId]);
    }
    const capWall = walls.find((w) => w?.component_id === parent?.componentId);
    const capSeg = capWall?.shape?.segments?.find((s) => s?.component_id === cap?.segment_component_id) ?? (Number.isInteger(cap?.segment_index) ? capWall?.shape?.segments?.[cap.segment_index] : null);
    const segLen = Number(capSeg?.length);
    const capPos = Number(cap?.position_along_segment_inches);
    const capLen = Number(cap?.length_inches ?? cap?.cut_length_inches);
    if (Number.isFinite(segLen) && segLen > 0 && Number.isFinite(capPos) && capPos >= 0 && Number.isFinite(capLen) && capLen > 0 && capPos + capLen > segLen + 0.01) {
      push("warning", "wall-cap-over-position", `Wall cap ${i + 1} overruns its segment (position ${capPos}" + ${capLen}" > ${Math.round(segLen)}").`, [capId]);
    }
    if (cap?.miter_angle_deg == null) {
      push(
        "info",
        "cap-miter-held",
        `Wall cap ${i + 1}'s miter angle is not recorded -- record the miter cut (degrees) for the cut-list.`,
        [capId]
      );
    }
    if (cap?.joint_width_inches == null) {
      push(
        "info",
        "cap-joint-held",
        `Wall cap ${i + 1}'s joint width is not recorded -- record the cap joint (inches) for the cut-list.`,
        [capId]
      );
    }
  });
  {
    const bySegment = /* @__PURE__ */ new Map();
    caps.forEach((cap, i) => {
      const segId = cap?.segment_component_id;
      const pos = Number(cap?.position_along_segment_inches);
      const len = Number(cap?.length_inches ?? cap?.cut_length_inches);
      if (!segId || !Number.isFinite(pos) || !Number.isFinite(len) || len <= 0) return;
      if (!bySegment.has(segId)) bySegment.set(segId, []);
      bySegment.get(segId).push({ cap, i, pos, end: pos + len });
    });
    bySegment.forEach((pieces) => {
      pieces.sort((a, b) => a.pos - b.pos);
      for (let k = 1; k < pieces.length; k += 1) {
        const prev = pieces[k - 1], cur = pieces[k];
        const overlap = prev.end - cur.pos;
        if (overlap > 0.01) {
          push(
            "warning",
            "cap-miter-overlap",
            `Wall caps ${prev.i + 1} + ${cur.i + 1} overlap by ${Math.round(overlap)}" on their segment -- verify the miter joint; each piece still bills a full stock length.`,
            [sceneNodeId.wallCap(layoutItemKey(cur.cap, cur.i))]
          );
        }
      }
    });
  }
  cabinets.forEach((cab, i) => {
    const cabId = sceneNodeId.cabinet(layoutItemKey(cab, i));
    const parent = reparentParentOf(scene, "cabinet", cab);
    if (parent?.kind === "dangling") {
      push("error", "unresolvable-mount", `Cabinet ${i + 1} is mounted to an object that no longer exists -- remount it.`, [cabId]);
    } else if (parent?.kind === "unresolved") {
      push("warning", "legacy-mount", `Cabinet ${i + 1}'s mount is stored in legacy form -- save once to normalize it.`, [cabId]);
    } else if (!parent?.componentId) {
      push("error", "unmounted-cabinet", `Cabinet ${i + 1} isn't mounted to a pole or foundation -- remount it.`, [cabId]);
    } else if (parent?.componentId && cab?.mount === "pole") {
      const poleRow = (poles || []).find((p) => p?.component_id === cab?.pole_component_id);
      const poleParent = poleRow ? reparentParentOf(scene, "pole", poleRow) : null;
      if (!poleParent?.componentId) {
        push("warning", "engineering-review", `Cabinet ${i + 1} hangs on a pole with no foundation mount -- the load path needs engineering review.`, [cabId]);
      }
    }
    if (cab?.mount_hardware != null && cab.mount_hardware !== "" && !["bracket", "base_plate", "anchor", "other"].includes(cab.mount_hardware)) {
      push(
        "warning",
        "hardware-unsupported",
        `Cabinet ${i + 1}'s mount hardware ${JSON.stringify(cab.mount_hardware)} is not a supported kind -- record a bracket, base plate, anchor assembly, or mark it "other" for engineering review.`,
        [cabId]
      );
    }
  });
  const cabSpan = (cab) => {
    const mh = Number(cab?.mount_height_inches);
    const h = Number(cab?.height_inches);
    if (!Number.isFinite(mh) || !Number.isFinite(h) || h <= 0) return null;
    return [mh, mh + h];
  };
  const byMount = /* @__PURE__ */ new Map();
  cabinets.forEach((cab, i) => {
    const parent = reparentParentOf(scene, "cabinet", cab);
    if (!parent?.componentId) return;
    const key = parent.componentId;
    if (!byMount.has(key)) byMount.set(key, []);
    byMount.get(key).push({ cab, i });
  });
  for (const [parentId, list] of byMount) {
    for (let a = 0; a < list.length; a += 1) {
      for (let b = a + 1; b < list.length; b += 1) {
        const sa = cabSpan(list[a].cab), sb = cabSpan(list[b].cab);
        if (!sa || !sb) continue;
        if (sa[0] < sb[1] && sb[0] < sa[1]) {
          push(
            "warning",
            "sign-collision",
            `Cabinets ${list[a].i + 1} and ${list[b].i + 1} on the same mount overlap vertically (${Math.round(sa[0])}-${Math.round(sa[1])} vs ${Math.round(sb[0])}-${Math.round(sb[1])} in) -- raise one or resize.`,
            [sceneNodeId.cabinet(layoutItemKey(list[a].cab, list[a].i)), sceneNodeId.cabinet(layoutItemKey(list[b].cab, list[b].i))]
          );
        }
      }
    }
  }
  poles.forEach((pole, i) => {
    if (!pole || typeof pole !== "object") return;
    const poleId = pole?.component_id;
    const occupants = [];
    (pole.signs || []).forEach((s, si) => {
      const mh = Number(s?.mount_height_inches), h = Number(s?.height_inches);
      if (Number.isFinite(mh) && Number.isFinite(h) && h > 0) {
        occupants.push({ label: `sign ${si + 1}`, span: [mh, mh + h], id: poleId ? sceneNodeId.pole(layoutItemKey(pole, i)) : null });
      }
    });
    cabinets.forEach((cab, ci) => {
      if (cab?.mount !== "pole" || cab?.pole_component_id !== poleId) return;
      const mh = Number(cab?.mount_height_inches), h = Number(cab?.height_inches);
      if (Number.isFinite(mh) && Number.isFinite(h) && h > 0) {
        occupants.push({ label: `cabinet ${ci + 1}`, span: [mh, mh + h], id: poleId ? sceneNodeId.cabinet(layoutItemKey(cab, ci)) : null });
      }
    });
    for (let a = 0; a < occupants.length; a += 1) {
      for (let b = a + 1; b < occupants.length; b += 1) {
        const [sa, sb] = [occupants[a].span, occupants[b].span];
        if (sa[0] < sb[1] && sb[0] < sa[1]) {
          push(
            "warning",
            "sign-collision",
            `Pole ${i + 1}: ${occupants[a].label} and ${occupants[b].label} overlap vertically (${Math.round(sa[0])}-${Math.round(sa[1])} vs ${Math.round(sb[0])}-${Math.round(sb[1])} in) -- raise one or resize.`,
            [occupants[a].id, occupants[b].id]
          );
        }
      }
    }
  });
  walls.forEach((wall, i) => {
    const pts = wall?.shape?.points;
    if (!Array.isArray(pts) || pts.length < 2) return;
    const closed = wall.shape?.closed === true && pts.length >= 3;
    const n = closed ? pts.length : pts.length - 1;
    const wallId = sceneNodeId.wall(layoutItemKey(wall, i));
    const wName = wall?.name || `Wall ${i + 1}`;
    const fId = wall?.foundation_component_id;
    const assigned = typeof fId === "string" && fId && !fId.startsWith("unresolved:") ? fId : null;
    if (typeof fId === "string" && fId.startsWith("unresolved:")) {
      push("warning", "unsupported-span", `${wName} keeps an unresolved foundation assignment -- reassign it to check support.`, [wallId]);
      return;
    }
    const assignedRect = assigned ? rects.find(({ item }) => item?.component_id === assigned)?.rect : null;
    const wMat = typeof wall?.material === "string" && wall.material ? wall.material : typeof wall?.material_type === "string" && wall.material_type ? wall.material_type : wall?.materialId ? "masonry" : null;
    if (wMat && ["brick", "cmu", "block", "masonry", "brick_stone", "wall_material"].includes(wMat)) {
      const mortarJoint = wall?.mortar_joint_inches ?? wall?.mortarGapInches;
      if (mortarJoint == null || !Number.isFinite(Number(mortarJoint)) || Number(mortarJoint) <= 0) {
        push(
          "info",
          "mortar-joint-held",
          `${wName}'s mortar joint is not recorded -- record the joint width (inches) for the coursing math.`,
          [wallId]
        );
      }
      if (wall?.brick_bond_type == null) {
        push(
          "info",
          "brick-bond-held",
          `${wName}'s bond type is not recorded -- record the coursing bond (running/stack/Flemish) for the coursing math.`,
          [wallId]
        );
      }
    }
    let tested = 0, uncovered = 0;
    for (let si = 0; si < n; si += 1) {
      const a = pts[si], b = pts[(si + 1) % pts.length];
      const mx = (Number(a?.x) + Number(b?.x)) / 2;
      const mz = (Number(a?.z) + Number(b?.z)) / 2;
      if (!Number.isFinite(mx) || !Number.isFinite(mz)) continue;
      tested += 1;
      const covered = assignedRect ? pointInRect(mx, mz, assignedRect) : rects.some(({ rect }) => rect && pointInRect(mx, mz, rect));
      if (!covered) uncovered += 1;
    }
    if (tested === 0) return;
    if (assigned && !assignedRect) {
      push("warning", "unsupported-span", `${wName} is bound to a foundation whose placement can't be checked -- verify its footing.`, [wallId]);
      return;
    }
    if (uncovered === tested) {
      push(
        assigned ? "warning" : "info",
        "unsupported-span",
        `${wName}: no segment has a footing beneath it${assigned ? " (its bound foundation does not cover it)" : " -- assign a foundation or confirm it is freestanding"}.`,
        [wallId]
      );
    } else if (uncovered > 0) {
      push("warning", "unsupported-span", `${wName}: ${uncovered} of ${tested} segments span beyond any footing.`, [wallId]);
    }
  });
  const lcs = Number(landscape?.cell_size_inches) || 0;
  if (landscape?.cells && lcs > 0) {
    Object.entries(landscape.cells).forEach(([key, mat]) => {
      const vobj = visualObjectByKey(mat);
      if (!vobj) return;
      const [gx, gy] = String(key).split(",").map(Number);
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
      const wx = (gx + 0.5) * lcs, wz = (gy + 0.5) * lcs;
      const target = rects.find(({ rect }) => rect && pointInRect(wx, wz, rect));
      if (target) {
        push(
          "warning",
          "visual-object-on-foundation",
          `${vobj.label || "Visual object"} at (${wx.toFixed(0)}, ${wz.toFixed(0)}) sits on ${itemRowName(target.item, target.index)} -- a footing can't carry plantings/decor.`,
          [sceneNodeId.item(layoutItemKey(target.item, target.index))]
        );
      }
      const wf = vobj?.waste_fraction;
      if (wf != null && (!Number.isFinite(Number(wf)) || Number(wf) < 0)) {
        push(
          "warning",
          "landscape-waste-held",
          `${vobj.label || "Visual object"}'s waste_fraction (${wf}) is malformed -- the cell can't carry a material-ordering waste factor.`,
          []
        );
      }
    });
  }
  const order = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return findings;
}
function diagnosticTarget(scene, finding) {
  const id = finding?.nodeIds?.[0];
  if (!id || !parseSceneNodeId(id)) return null;
  return resolveSceneNode(scene, id) ? id : null;
}
export {
  diagnosticTarget,
  foundationSceneDiagnostics
};
