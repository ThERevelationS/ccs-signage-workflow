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
function planFrameForRect({ corner, size, rotationDegrees = 0 } = {}) {
  const c = planPointOf(corner);
  const w = size && fin(size.width) ? size.width : null;
  const d = size && fin(size.depth) ? size.depth : null;
  if (!c || w === null || d === null || w <= 0 || d <= 0) return null;
  const deg = fin(rotationDegrees) ? rotationDegrees : 0;
  const rad = deg * DEG_TO_RAD;
  return {
    cx: c.x + w / 2,
    cz: c.z + d / 2,
    degrees: deg,
    cos: Math.cos(rad),
    sin: Math.sin(rad)
  };
}
function planToFrameLocal(frame, point) {
  const p = planPointOf(point);
  if (!frame || !fin(frame.cx) || !fin(frame.cz) || !fin(frame.cos) || !fin(frame.sin) || !p) return null;
  const dx = p.x - frame.cx;
  const dz = p.z - frame.cz;
  return { lx: frame.cos * dx + frame.sin * dz, lz: -frame.sin * dx + frame.cos * dz };
}
function frameLocalToPlan(frame, local) {
  if (!frame || !fin(frame.cx) || !fin(frame.cz) || !fin(frame.cos) || !fin(frame.sin)) return null;
  if (!local || !fin(local.lx) || !fin(local.lz)) return null;
  return {
    x: frame.cx + frame.cos * local.lx - frame.sin * local.lz,
    z: frame.cz + frame.sin * local.lx + frame.cos * local.lz
  };
}
function framePlanCorners(frame, size) {
  if (!frame || !size || !fin(size.width) || !fin(size.depth) || size.width <= 0 || size.depth <= 0) return null;
  const hw = size.width / 2;
  const hd = size.depth / 2;
  const corner = (lx, lz) => frameLocalToPlan(frame, { lx, lz });
  return {
    nw: corner(-hw, -hd),
    ne: corner(hw, -hd),
    se: corner(hw, hd),
    sw: corner(-hw, hd)
  };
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
var fin2 = (v) => typeof v === "number" && Number.isFinite(v);
var PLAN_EXTENT = Object.freeze({
  width: FOUNDATION_LAYOUT_WIDTH_INCHES,
  depth: FOUNDATION_LAYOUT_DEPTH_INCHES
});
var DEFAULT_HIT_TOLERANCES = Object.freeze({
  edgeInches: 3,
  vertexInches: 4,
  poleInches: 4
});
function itemPlanGeometry(item) {
  const fp = foundationLayoutFootprint(item);
  const pos = layoutPositionInches(item);
  if (!fp || !pos.valid) return null;
  const frame = planFrameForRect({
    corner: { x: pos.x_inches, z: pos.z_inches },
    size: fp,
    rotationDegrees: fin2(item?.rotation_degrees) ? item.rotation_degrees : 0
  });
  if (!frame) return null;
  return {
    corner: { x: pos.x_inches, z: pos.z_inches },
    size: { width: fp.width, depth: fp.depth },
    center: { x: frame.cx, z: frame.cz },
    frame,
    circular: item?.foundation_type === "pillar"
  };
}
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
function snapCandidatesForScene(scene, { excludeKey, includeBounds = true, includeCenters = true, extent = PLAN_EXTENT } = {}) {
  const xMap = /* @__PURE__ */ new Map();
  const zMap = /* @__PURE__ */ new Map();
  const add = (axis, value, source) => {
    if (!fin2(value)) return;
    const map = axis === "x" ? xMap : zMap;
    if (!map.has(value)) map.set(value, source);
  };
  if (includeBounds) {
    const w = fin2(extent?.width) ? extent.width : DEFAULT_PLAN_EXTENT.width;
    const d = fin2(extent?.depth) ? extent.depth : DEFAULT_PLAN_EXTENT.depth;
    add("x", 0, { kind: "bound" });
    add("x", w, { kind: "bound" });
    add("z", 0, { kind: "bound" });
    add("z", d, { kind: "bound" });
  }
  (scene?.items || []).forEach((item, i) => {
    const key = layoutItemKey(item, i);
    if (excludeKey && key === excludeKey) return;
    const g = itemPlanGeometry(item);
    if (!g) return;
    add("x", g.corner.x, { kind: "item-edge", index: i, key });
    add("x", g.corner.x + g.size.width, { kind: "item-edge", index: i, key });
    add("z", g.corner.z, { kind: "item-edge", index: i, key });
    add("z", g.corner.z + g.size.depth, { kind: "item-edge", index: i, key });
    if (includeCenters) {
      add("x", g.center.x, { kind: "item-center", index: i, key });
      add("z", g.center.z, { kind: "item-center", index: i, key });
    }
  });
  (scene?.poles || []).forEach((pole, i) => {
    const key = layoutItemKey(pole, i);
    if (excludeKey && key === excludeKey) return;
    const q = planPointOf({ x: pole?.x_inches, z: pole?.z_inches });
    if (!q) return;
    add("x", q.x, { kind: "pole", index: i, key });
    add("z", q.z, { kind: "pole", index: i, key });
  });
  (scene?.walls || []).forEach((wall, i) => {
    const key = layoutItemKey(wall, i);
    if (excludeKey && key === excludeKey) return;
    const g = wallPlanGeometry(wall);
    if (!g) return;
    g.points.forEach((q, j) => {
      add("x", q.x, { kind: "wall-vertex", index: i, key, vertexIndex: g.indices[j] });
      add("z", q.z, { kind: "wall-vertex", index: i, key, vertexIndex: g.indices[j] });
    });
  });
  const sort = (map) => [...map.entries()].map(([value, source]) => ({ value, source })).sort((a, b) => a.value - b.value);
  return { x: sort(xMap), z: sort(zMap) };
}
function snapToCandidates(point, candidates, tolInches) {
  const p = planPointOf(point);
  if (!p || !candidates || !fin2(tolInches) || tolInches < 0) return null;
  const pick = (axis, v) => {
    let best = null;
    for (const c of candidates[axis] || []) {
      const delta = Math.abs(c.value - v);
      if (delta > tolInches) continue;
      if (!best || delta < best.delta || delta === best.delta && c.value < best.value) {
        best = { value: c.value, source: c.source, delta };
      }
    }
    return best;
  };
  const gx = pick("x", p.x);
  const gz = pick("z", p.z);
  const guides = [];
  if (gx) guides.push({ axis: "x", value: gx.value, source: gx.source, delta: gx.delta });
  if (gz) guides.push({ axis: "z", value: gz.value, source: gz.source, delta: gz.delta });
  return { x: gx ? gx.value : p.x, z: gz ? gz.value : p.z, guides };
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
var fin3 = (v) => typeof v === "number" && Number.isFinite(v);
var isId = (v) => typeof v === "string" && v.length > 0;
var isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var hypot = Math.hypot;
var normDeg = (v) => (v % 360 + 360) % 360;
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
var MIN_ITEM_SIZE_INCHES = 1;
var ROTATE_SNAP_DEGREES = 15;
var ROTATE_KEY_STEP_DEGREES = 15;
var ROTATE_KEY_BIG_STEP_DEGREES = 45;
var DEFAULT_SNAP_TOLERANCE_INCHES = 3;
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
var defaultIsLocked = (row) => row?.locked === true || row?.locked === 1;
var sceneCols = (scene) => {
  const s = isRecord(scene) ? scene : {};
  return {
    items: Array.isArray(s.items) ? s.items : [],
    walls: Array.isArray(s.walls) ? s.walls : [],
    poles: Array.isArray(s.poles) ? s.poles : [],
    wall_caps: Array.isArray(s.wall_caps) ? s.wall_caps : Array.isArray(s.wallCaps) ? s.wallCaps : [],
    signage_cabinets: Array.isArray(s.signage_cabinets) ? s.signage_cabinets : Array.isArray(s.signageCabinets) ? s.signageCabinets : []
  };
};
var idOf = (entry) => typeof entry === "string" ? entry : entry?.id;
function planBoundsOfItem(item) {
  const g = itemPlanGeometry(item);
  if (!g) return null;
  if (g.circular) {
    const r = Math.min(g.size.width, g.size.depth) / 2;
    return {
      minX: g.center.x - r,
      maxX: g.center.x + r,
      minZ: g.center.z - r,
      maxZ: g.center.z + r,
      cx: g.center.x,
      cz: g.center.z,
      width: 2 * r,
      depth: 2 * r
    };
  }
  const corners = framePlanCorners(g.frame, g.size);
  if (!corners) return null;
  const xs = [corners.nw.x, corners.ne.x, corners.se.x, corners.sw.x];
  const zs = [corners.nw.z, corners.ne.z, corners.se.z, corners.sw.z];
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: g.center.x,
    cz: g.center.z,
    width: maxX - minX,
    depth: maxZ - minZ
  };
}
function planBoundsOfPole(pole) {
  const q = planPointOf({ x: pole?.x_inches, z: pole?.z_inches });
  if (!q) return null;
  return { minX: q.x, maxX: q.x, minZ: q.z, maxZ: q.z, cx: q.x, cz: q.z, width: 0, depth: 0 };
}
function planBoundsOfWall(wall) {
  const g = wallPlanGeometry(wall);
  if (!g || !g.points.length) return null;
  const xs = g.points.map((p) => p.x);
  const zs = g.points.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ
  };
}
var boundsOf = (kind, row) => kind === "item" ? planBoundsOfItem(row) : kind === "pole" ? planBoundsOfPole(row) : kind === "wall" ? planBoundsOfWall(row) : null;
function resolveOpTargets(scene, ids, { isLocked = defaultIsLocked } = {}) {
  const list = Array.isArray(ids) ? ids : [];
  const targets = [];
  const skipped = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of list) {
    const id = idOf(entry);
    if (!isId(id) || seen.has(id)) continue;
    seen.add(id);
    const parsed = parseSceneNodeId(id);
    const kind = parsed?.kind ?? null;
    if (!kind || !PLANAR_KINDS.includes(kind)) {
      skipped.push({ id, reason: kind ? "non-planar" : "unparseable" });
      continue;
    }
    const res = resolveSceneNode(scene, id);
    if (!res || !isRecord(res.row)) {
      skipped.push({ id, reason: "unresolved" });
      continue;
    }
    if (typeof isLocked === "function" && isLocked(res.row)) {
      skipped.push({ id, reason: "locked" });
      continue;
    }
    const bounds = boundsOf(kind, res.row);
    if (!bounds) {
      skipped.push({ id, reason: "no-geometry" });
      continue;
    }
    targets.push({
      id,
      kind,
      collection: COLLECTION_OF_KIND2[kind],
      index: res.index,
      key: parsed.key,
      row: res.row,
      bounds
    });
  }
  return { targets, skipped };
}
function targetsBounds(targets) {
  const list = Array.isArray(targets) ? targets : [];
  if (!list.length) return null;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const t of list) {
    const b = t?.bounds;
    if (!b) continue;
    if (b.minX < minX) minX = b.minX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  if (!fin3(minX)) return null;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ
  };
}
var beforeFieldsOf = (row, patch) => {
  const before = {};
  if (!isRecord(row) || !isRecord(patch)) return before;
  for (const k of Object.keys(patch)) before[k] = row[k];
  return before;
};
var pickNum = (v) => {
  if (fin3(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return fin3(n) ? n : null;
  }
  return null;
};
var maybeRound = (v, round) => round ? Math.round(v) : v;
function translateTargetPatch(target, dx, dz, { round = false } = {}) {
  if (!target || !fin3(dx) || !fin3(dz)) return null;
  const { kind, row } = target;
  if (kind === "item") {
    const pos = layoutPositionInches(row);
    if (!pos.valid) return null;
    const patch = {
      x_inches: maybeRound(pos.x_inches + dx, round),
      z_inches: maybeRound(pos.z_inches + dz, round)
    };
    if (!fin3(patch.x_inches) || !fin3(patch.z_inches)) return null;
    return { collection: "items", index: target.index, key: target.key, before: beforeFieldsOf(row, patch), patch };
  }
  if (kind === "pole") {
    const q = planPointOf({ x: row?.x_inches, z: row?.z_inches });
    if (!q) return null;
    const patch = {
      x_inches: maybeRound(q.x + dx, round),
      z_inches: maybeRound(q.z + dz, round)
    };
    if (!fin3(patch.x_inches) || !fin3(patch.z_inches)) return null;
    return { collection: "poles", index: target.index, key: target.key, before: beforeFieldsOf(row, patch), patch };
  }
  if (kind === "wall") {
    const shape = isRecord(row?.shape) ? row.shape : {};
    const pts = Array.isArray(shape.points) ? shape.points : null;
    if (!pts || !pts.length) return null;
    const next = pts.map((p) => {
      const q = planPointOf(p);
      if (!q) return p;
      return { ...p, x: maybeRound(q.x + dx, round), z: maybeRound(q.z + dz, round) };
    });
    const patch = { shape: { ...shape, points: next } };
    return { collection: "walls", index: target.index, key: target.key, before: beforeFieldsOf(row, patch), patch };
  }
  return null;
}
function sceneWithOpPatches(scene, patchRows, { side = "patch" } = {}) {
  const cols = sceneCols(scene);
  const list = Array.isArray(patchRows) ? patchRows : [];
  const field = side === "before" ? "before" : "patch";
  const apply = (rows, collection) => (Array.isArray(rows) ? rows : []).map((row, i) => {
    let out = row;
    for (const p of list) {
      if (p.collection === collection && p.index === i && isRecord(p[field])) {
        out = { ...out, ...p[field] };
      }
    }
    return out;
  });
  return {
    ...cols,
    items: apply(cols.items, "items"),
    poles: apply(cols.poles, "poles"),
    walls: apply(cols.walls, "walls")
  };
}
var patchesFitSingleItemChannel = (patches) => Array.isArray(patches) && patches.length === 1 && patches[0]?.collection === "items";
function snapCandidatesOutside(scene, movingIds, opts = {}) {
  const moving = /* @__PURE__ */ new Set();
  const cols = sceneCols(scene);
  for (const entry of Array.isArray(movingIds) ? movingIds : []) {
    const id = idOf(entry);
    const parsed = isId(id) ? parseSceneNodeId(id) : null;
    if (parsed?.key) moving.add(parsed.key);
  }
  const keep = (rows) => Array.isArray(rows) ? rows.filter((r, i) => !moving.has(layoutItemKey(r, i))) : [];
  return snapCandidatesForScene(
    { items: keep(cols.items), poles: keep(cols.poles), walls: keep(cols.walls) },
    opts
  );
}
var pickGuide = (probes, candidates, tolInches) => {
  let best = null;
  for (const c of candidates || []) {
    if (!fin3(c?.value)) continue;
    for (const probe of probes) {
      const adj = c.value - probe;
      if (Math.abs(adj) > tolInches) continue;
      if (!best || Math.abs(adj) < Math.abs(best.adj)) {
        best = { adj, value: c.value, source: c.source ?? null };
      }
    }
  }
  return best;
};
function snapBoundsDelta(bounds, candidates, { tolInches = DEFAULT_SNAP_TOLERANCE_INCHES, gridStepInches = 0 } = {}) {
  if (!bounds || !fin3(bounds.minX) || !fin3(bounds.minZ)) return null;
  const tol = fin3(tolInches) && tolInches >= 0 ? tolInches : DEFAULT_SNAP_TOLERANCE_INCHES;
  const probesX = [bounds.minX, bounds.cx, bounds.maxX];
  const probesZ = [bounds.minZ, bounds.cz, bounds.maxZ];
  const gx = pickGuide(probesX, candidates?.x, tol);
  const gz = pickGuide(probesZ, candidates?.z, tol);
  const step = fin3(gridStepInches) && gridStepInches > 0 ? gridStepInches : 0;
  let dx = null, dz = null;
  const guides = [];
  if (gx) {
    dx = gx.adj;
    guides.push({ axis: "x", value: gx.value, source: gx.source });
  } else if (step) {
    dx = Math.round(bounds.minX / step) * step - bounds.minX;
    guides.push({ axis: "x", value: bounds.minX + dx, source: { kind: "grid" } });
  }
  if (gz) {
    dz = gz.adj;
    guides.push({ axis: "z", value: gz.value, source: gz.source });
  } else if (step) {
    dz = Math.round(bounds.minZ / step) * step - bounds.minZ;
    guides.push({ axis: "z", value: bounds.minZ + dz, source: { kind: "grid" } });
  }
  if (dx === null && dz === null) return null;
  return { dx: dx ?? 0, dz: dz ?? 0, guides };
}
function snapDraggedItem(item, proposedCorner, candidates, opts = {}) {
  const g = itemPlanGeometry(item);
  const c = planPointOf(proposedCorner);
  if (!g || !c) return null;
  const bounds = {
    minX: c.x,
    maxX: c.x + g.size.width,
    cx: c.x + g.size.width / 2,
    minZ: c.z,
    maxZ: c.z + g.size.depth,
    cz: c.z + g.size.depth / 2
  };
  return snapBoundsDelta(bounds, candidates, opts);
}
function moveSelectionPatch(scene, ids, delta, opts = {}) {
  const op = "move";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  const dx = fin3(delta?.dx) ? delta.dx : fin3(delta?.x) ? delta.x : null;
  const dz = fin3(delta?.dz) ? delta.dz : fin3(delta?.z) ? delta.z : null;
  if (dx === null || dz === null) return { status: "rejected", op, reason: "invalid-delta" };
  const { targets, skipped } = resolveOpTargets(scene, ids, opts);
  if (!targets.length) {
    return { status: "rejected", op, reason: "empty-selection", skipped };
  }
  let ddx = dx, ddz = dz, guides = [];
  const snap = isRecord(opts.snap) ? opts.snap : null;
  const bounds = targetsBounds(targets);
  if (bounds && (snap || fin3(opts.gridStepInches) && opts.gridStepInches > 0)) {
    const moved = { ...bounds, minX: bounds.minX + dx, maxX: bounds.maxX + dx, cx: bounds.cx + dx, minZ: bounds.minZ + dz, maxZ: bounds.maxZ + dz, cz: bounds.cz + dz };
    const adj = snapBoundsDelta(moved, snap?.candidates, {
      tolInches: snap?.tolInches,
      gridStepInches: opts.gridStepInches
    });
    if (adj) {
      ddx += adj.dx;
      ddz += adj.dz;
      guides = adj.guides;
    }
  }
  const patches = targets.map((t) => translateTargetPatch(t, ddx, ddz, { round: opts.round === true })).filter(Boolean).filter((p) => JSON.stringify(p.before) !== JSON.stringify(p.patch));
  if (!patches.length) return { status: "noop", op, skipped };
  return { status: "ok", op, delta: { dx: ddx, dz: ddz }, patches, skipped, guides };
}
function beginItemResize(item, handle, grabPoint) {
  if (!ITEM_RESIZE_HANDLES.includes(handle)) return null;
  const g = itemPlanGeometry(item);
  const grab = planPointOf(grabPoint);
  if (!g || !grab) return null;
  const local = planToFrameLocal(g.frame, grab);
  if (!local) return null;
  const hw = g.size.width / 2;
  const hd = g.size.depth / 2;
  let anchorLocal = null;
  if (handle.includes("w")) anchorLocal = { ...anchorLocal || {}, lx: hw };
  if (handle.includes("e")) anchorLocal = { ...anchorLocal || {}, lx: -hw };
  if (handle.includes("n")) anchorLocal = { ...anchorLocal || {}, lz: hd };
  if (handle.includes("s")) anchorLocal = { ...anchorLocal || {}, lz: -hd };
  return {
    handle,
    frame: g.frame,
    center: g.center,
    size: { width: g.size.width, depth: g.size.depth },
    circular: g.circular === true,
    anchorLocal,
    grabLocal: local,
    corner: { ...g.corner }
  };
}
function resizeItemFromHandle(session, planPoint, opts = {}) {
  if (!session || !session.frame) return null;
  let p = planPointOf(planPoint);
  if (!p) return null;
  let guides = [];
  const snap = isRecord(opts.snap) ? opts.snap : null;
  if (snap?.candidates) {
    const s = snapToCandidates(p, snap.candidates, fin3(snap.tolInches) ? snap.tolInches : DEFAULT_SNAP_TOLERANCE_INCHES);
    if (s) {
      p = { x: s.x, z: s.z };
      guides = s.guides || [];
    }
  }
  const local = planToFrameLocal(session.frame, p);
  if (!local) return null;
  const min = fin3(opts.minInches) && opts.minInches > 0 ? opts.minInches : MIN_ITEM_SIZE_INCHES;
  const round = opts.round === true;
  const h = session.handle;
  if (session.circular) {
    let d = 2 * Math.max(Math.abs(local.lx), Math.abs(local.lz));
    if (!fin3(d)) return null;
    d = Math.max(min, d);
    if (round) d = Math.round(d);
    if (!fin3(d) || d <= 0) return null;
    const corner = { x: session.center.x - d / 2, z: session.center.z - d / 2 };
    const patch2 = { x_inches: maybeRound(corner.x, round), z_inches: maybeRound(corner.z, round), diameter: d };
    return fin3(patch2.x_inches) && fin3(patch2.z_inches) ? { patch: patch2, guides } : null;
  }
  const a = session.anchorLocal || {};
  const sx = h.includes("w") ? -1 : 1;
  const sz = h.includes("n") ? -1 : 1;
  let newW = session.size.width;
  let newD = session.size.depth;
  let cxLocal = 0;
  let czLocal = 0;
  if (fin3(a.lx)) {
    newW = Math.abs(local.lx - a.lx);
    if (!fin3(newW)) return null;
    if (newW < min) newW = min;
    const side = local.lx === a.lx ? sx : Math.sign(local.lx - a.lx);
    cxLocal = a.lx + side * (newW / 2);
  }
  if (fin3(a.lz)) {
    newD = Math.abs(local.lz - a.lz);
    if (!fin3(newD)) return null;
    if (newD < min) newD = min;
    const side = local.lz === a.lz ? sz : Math.sign(local.lz - a.lz);
    czLocal = a.lz + side * (newD / 2);
  }
  const centerPlan = frameLocalToPlan(session.frame, { lx: cxLocal, lz: czLocal });
  if (!centerPlan) return null;
  let patch = {
    x_inches: centerPlan.x - newW / 2,
    z_inches: centerPlan.z - newD / 2,
    length_inches: newW,
    width_inches: newD
  };
  if (round) patch = { x_inches: Math.round(patch.x_inches), z_inches: Math.round(patch.z_inches), length_inches: Math.round(patch.length_inches), width_inches: Math.round(patch.width_inches) };
  if (!fin3(patch.x_inches) || !fin3(patch.z_inches) || !fin3(patch.length_inches) || !fin3(patch.width_inches)) return null;
  if (patch.length_inches <= 0 || patch.width_inches <= 0) return null;
  return { patch, guides };
}
function itemResizePatch(item, handle, planPoint, opts = {}) {
  const session = beginItemResize(item, handle, planPoint);
  if (!session) return null;
  const r = resizeItemFromHandle(session, planPoint, opts);
  return r ? { session, ...r } : null;
}
function beginItemRotate(item, grabPoint) {
  const g = itemPlanGeometry(item);
  const grab = planPointOf(grabPoint);
  if (!g || !grab) return null;
  const dx = grab.x - g.center.x;
  const dz = grab.z - g.center.z;
  if (hypot(dx, dz) < 1e-6) return null;
  const start = fin3(item?.rotation_degrees) ? item.rotation_degrees : 0;
  return {
    center: { x: g.center.x, z: g.center.z },
    offsetDeg: Math.atan2(dz, dx) * 180 / Math.PI - start,
    startDeg: start
  };
}
function rotateItemFromPointer(session, planPoint, opts = {}) {
  if (!session || !fin3(session.center?.x) || !fin3(session.center?.z)) return null;
  const p = planPointOf(planPoint);
  if (!p) return null;
  const dx = p.x - session.center.x;
  const dz = p.z - session.center.z;
  if (hypot(dx, dz) < 1e-6) return null;
  let deg = normDeg(Math.atan2(dz, dx) * 180 / Math.PI - session.offsetDeg);
  const step = fin3(opts.snapDegrees) ? opts.snapDegrees : ROTATE_SNAP_DEGREES;
  if (opts.free !== true && step > 0) deg = normDeg(Math.round(deg / step) * step);
  return { patch: { rotation_degrees: deg } };
}
function rotateItemBy(item, deltaDegrees, opts = {}) {
  const d = pickNum(deltaDegrees);
  if (d === null) return null;
  const cur = fin3(item?.rotation_degrees) ? item.rotation_degrees : 0;
  let deg = normDeg(cur + d);
  const snapTo = fin3(opts.snapTo) ? opts.snapTo : 0;
  if (snapTo > 0) deg = normDeg(Math.round(deg / snapTo) * snapTo);
  return { patch: { rotation_degrees: deg } };
}
function rotateItemTo(item, degrees) {
  const d = pickNum(degrees);
  if (d === null) return null;
  return { patch: { rotation_degrees: normDeg(d) } };
}
function alignSelectionPatch(scene, ids, edge, opts = {}) {
  const op = "align";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  if (!ALIGN_EDGES.includes(edge)) return { status: "rejected", op, reason: "unknown-edge", edge };
  const { targets, skipped } = resolveOpTargets(scene, ids, opts);
  if (!targets.length) return { status: "rejected", op, reason: "empty-selection", skipped };
  const extent = opts.extent && fin3(opts.extent.width) && fin3(opts.extent.depth) ? opts.extent : DEFAULT_PLAN_EXTENT;
  const to = opts.to === "plan" || opts.to === "primary" ? opts.to : targets.length === 1 ? "plan" : "primary";
  let anchor;
  let primary = null;
  if (to === "plan") {
    anchor = {
      left: 0,
      centerX: extent.width / 2,
      right: extent.width,
      top: 0,
      centerZ: extent.depth / 2,
      bottom: extent.depth
    };
  } else {
    const primaryId = idOf(opts.primaryId);
    primary = primaryId && targets.find((t) => t.id === primaryId) || targets[0];
    const b = primary.bounds;
    anchor = { left: b.minX, centerX: b.cx, right: b.maxX, top: b.minZ, centerZ: b.cz, bottom: b.maxZ };
  }
  const line = anchor[edge];
  if (!fin3(line)) return { status: "rejected", op, reason: "no-anchor", edge };
  const onX = edge === "left" || edge === "centerX" || edge === "right";
  const probes = { left: (b) => b.minX, centerX: (b) => b.cx, right: (b) => b.maxX, top: (b) => b.minZ, centerZ: (b) => b.cz, bottom: (b) => b.maxZ };
  const probe = probes[edge];
  const patches = [];
  for (const t of targets) {
    if (to === "primary" && t === primary) continue;
    const delta = line - probe(t.bounds);
    if (Math.abs(delta) < 1e-9) continue;
    const p = translateTargetPatch(t, onX ? delta : 0, onX ? 0 : delta, { round: opts.round === true });
    if (p) patches.push(p);
  }
  if (!patches.length) return { status: "noop", op, edge, to, skipped };
  return { status: "ok", op, edge, to, line, patches, skipped };
}
function distributeSelectionPatch(scene, ids, axis, opts = {}) {
  const op = "distribute";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  if (!DISTRIBUTE_AXES.includes(axis)) return { status: "rejected", op, reason: "unknown-axis", axis };
  const { targets, skipped } = resolveOpTargets(scene, ids, opts);
  if (targets.length < 3) return { status: "rejected", op, reason: "needs-three", count: targets.length, skipped };
  const minE = axis === "x" ? "minX" : "minZ";
  const maxE = axis === "x" ? "maxX" : "maxZ";
  const ctr = axis === "x" ? "cx" : "cz";
  const size = axis === "x" ? "width" : "depth";
  const sorted = [...targets].sort((a, b) => a.bounds[ctr] - b.bounds[ctr] || (a.id < b.id ? -1 : 1));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const middles = sorted.slice(1, -1);
  const free = last.bounds[minE] - first.bounds[maxE] - middles.reduce((s, t) => s + t.bounds[size], 0);
  const gap = free / (sorted.length - 1);
  let cursor = first.bounds[maxE];
  const patches = [];
  for (const t of middles) {
    const desired = cursor + gap;
    const delta = desired - t.bounds[minE];
    cursor = desired + t.bounds[size];
    if (Math.abs(delta) < 1e-9) continue;
    const p = translateTargetPatch(t, axis === "x" ? delta : 0, axis === "x" ? 0 : delta, { round: opts.round === true });
    if (p) patches.push(p);
  }
  if (!patches.length) return { status: "noop", op, axis, gap, skipped };
  return { status: "ok", op, axis, gap, patches, skipped };
}
var STRICT_NUM = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
var typedNum = (v) => {
  if (fin3(v)) return { ok: true, v };
  if (typeof v === "string" && STRICT_NUM.test(v.trim())) {
    const n = Number(v.trim());
    return fin3(n) ? { ok: true, v: n } : { ok: false };
  }
  return { ok: false };
};
function typedItemPatch(item, fields, opts = {}) {
  const op = "typed";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  if (!isRecord(item)) return { status: "rejected", op, reason: "no-item" };
  const f = isRecord(fields) ? fields : {};
  const pillar = item.foundation_type === "pillar";
  const spec = {
    x: { field: "x_inches", min: -Infinity },
    z: { field: "z_inches", min: -Infinity },
    length: { field: "length_inches", min: 0, exclusive: true, pillar: false },
    width: { field: "width_inches", min: 0, exclusive: true, pillar: false },
    diameter: { field: "diameter", min: 0, exclusive: true, pillar: true },
    rotation: { field: "rotation_degrees", normalize: true }
  };
  const patch = {};
  for (const key of Object.keys(f)) {
    const s = spec[key];
    if (!s) return { status: "rejected", op, reason: "unknown-field", field: key };
    if (f[key] === void 0) continue;
    if (s.pillar === true && !pillar) return { status: "rejected", op, reason: "field-not-applicable", field: key };
    if (s.pillar === false && pillar) return { status: "rejected", op, reason: "field-not-applicable", field: key };
    const n = typedNum(f[key]);
    if (!n.ok) return { status: "rejected", op, reason: "invalid-field", field: key };
    if (s.exclusive && !(n.v > s.min)) return { status: "rejected", op, reason: "non-positive", field: key };
    patch[s.field] = s.normalize ? normDeg(n.v) : n.v;
  }
  if (!Object.keys(patch).length) return { status: "noop", op };
  return { status: "ok", op, patch, before: beforeFieldsOf(item, patch) };
}
function typedPolePatch(pole, fields, opts = {}) {
  const op = "typed";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  if (!isRecord(pole)) return { status: "rejected", op, reason: "no-pole" };
  const f = isRecord(fields) ? fields : {};
  const patch = {};
  for (const key of Object.keys(f)) {
    if (key !== "x" && key !== "z") return { status: "rejected", op, reason: "unknown-field", field: key };
    if (f[key] === void 0) continue;
    const n = typedNum(f[key]);
    if (!n.ok) return { status: "rejected", op, reason: "invalid-field", field: key };
    patch[key === "x" ? "x_inches" : "z_inches"] = n.v;
  }
  if (!Object.keys(patch).length) return { status: "noop", op };
  return { status: "ok", op, patch, before: beforeFieldsOf(pole, patch) };
}
function deleteSelectionPlan(scene, idsOrEntries, opts = {}) {
  const op = "delete";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  const removals = [];
  const skipped = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of Array.isArray(idsOrEntries) ? idsOrEntries : []) {
    const id = idOf(entry);
    if (!isId(id) || seen.has(id)) continue;
    seen.add(id);
    const kind = typeof entry === "object" && entry?.kind || parseSceneNodeId(id)?.kind || null;
    if (!kind || !WHOLE_ROW_KINDS.includes(kind)) {
      skipped.push({ id, reason: "sub-object" });
      continue;
    }
    const res = resolveSceneNode(scene, id);
    if (!res || !Number.isInteger(res.index) || res.index < 0) {
      skipped.push({ id, reason: "unresolved" });
      continue;
    }
    if (typeof opts.isLocked === "function" && opts.isLocked(res.row)) {
      skipped.push({ id, reason: "locked" });
      continue;
    }
    removals.push({
      id,
      kind,
      collection: COLLECTION_OF_KIND2[kind] ?? res.collection,
      index: res.index,
      key: parseSceneNodeId(id)?.key ?? null,
      componentId: res.row?.component_id ?? null
    });
  }
  if (!removals.length) return { status: "empty", op, removals, skipped };
  return { status: "ok", op, removals, skipped, requiresConfirm: true };
}
function duplicateSelectionPlan(scene, idsOrEntries, opts = {}) {
  const op = "duplicate";
  if (opts.readOnly === true) return { status: "rejected", op, reason: "read-only" };
  const sources = [];
  const skipped = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of Array.isArray(idsOrEntries) ? idsOrEntries : []) {
    const id = idOf(entry);
    if (!isId(id) || seen.has(id)) continue;
    seen.add(id);
    const kind = typeof entry === "object" && entry?.kind || parseSceneNodeId(id)?.kind || null;
    if (!kind || !WHOLE_ROW_KINDS.includes(kind)) {
      skipped.push({ id, reason: "sub-object" });
      continue;
    }
    const res = resolveSceneNode(scene, id);
    if (!res || !Number.isInteger(res.index) || res.index < 0) {
      skipped.push({ id, reason: "unresolved" });
      continue;
    }
    sources.push({
      id,
      kind,
      collection: COLLECTION_OF_KIND2[kind] ?? res.collection,
      index: res.index,
      key: parseSceneNodeId(id)?.key ?? null,
      componentId: res.row?.component_id ?? null
    });
  }
  if (!sources.length) return { status: "empty", op, sources, skipped };
  const off = isRecord(opts.offsetInches) && fin3(opts.offsetInches.x) && fin3(opts.offsetInches.z) ? { x: opts.offsetInches.x, z: opts.offsetInches.z } : { ...DEFAULT_DUPLICATE_OFFSET_INCHES };
  return { status: "ok", op, sources, skipped, offset_inches: off };
}
function editRecordForPatches(op, method, patches, { label, key } = {}) {
  const list = Array.isArray(patches) ? patches : [];
  if (!list.length) return null;
  if (patchesFitSingleItemChannel(list)) {
    const p = list[0];
    const k = key ?? p.key ?? null;
    return {
      kind: op === "move" ? SCENE_OP_KINDS.move : SCENE_OP_KINDS[op] ?? op,
      method: method ?? "edit",
      key: k,
      identityKind: typeof k === "string" && k.includes(":") ? k.split(":")[0] : "key",
      before: p.before,
      after: p.patch,
      target: { key: k, index: p.index },
      label: label ?? null
    };
  }
  return {
    kind: SCENE_OP_KINDS.multi,
    method: method ?? "edit",
    key: null,
    identityKind: null,
    before: { multi: list.map((p) => ({ collection: p.collection, index: p.index, fields: p.before })) },
    after: { multi: list.map((p) => ({ collection: p.collection, index: p.index, fields: p.patch })) },
    target: null,
    // see the honesty-guard note above
    label: label ?? null
  };
}
export {
  ALIGN_EDGES,
  DEFAULT_DUPLICATE_OFFSET_INCHES,
  DEFAULT_SNAP_TOLERANCE_INCHES,
  DISTRIBUTE_AXES,
  ITEM_RESIZE_HANDLES,
  MIN_ITEM_SIZE_INCHES,
  ROTATE_KEY_BIG_STEP_DEGREES,
  ROTATE_KEY_STEP_DEGREES,
  ROTATE_SNAP_DEGREES,
  SCENE_OP_KINDS,
  alignSelectionPatch,
  beforeFieldsOf,
  beginItemResize,
  beginItemRotate,
  deleteSelectionPlan,
  distributeSelectionPatch,
  duplicateSelectionPlan,
  editRecordForPatches,
  itemResizePatch,
  moveSelectionPatch,
  sceneWithOpPatches as opSceneWithPatches,
  patchesFitSingleItemChannel,
  planBoundsOfItem,
  planBoundsOfPole,
  planBoundsOfWall,
  resizeItemFromHandle,
  resolveOpTargets,
  rotateItemBy,
  rotateItemFromPointer,
  rotateItemTo,
  sceneWithOpPatches,
  snapBoundsDelta,
  snapCandidatesOutside,
  snapDraggedItem,
  targetsBounds,
  translateTargetPatch,
  typedItemPatch,
  typedPolePatch
};
