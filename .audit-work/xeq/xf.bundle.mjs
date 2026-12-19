// src/components/estimator/foundation/foundationSceneTransforms.js
var SCENE_PLAN_UNITS = "inches";
var SCENE_SCREEN_UNITS = "css-px";
var SCENE_WORLD_UNITS = "feet";
var INCHES_PER_FOOT = 12;
var PLAN_TO_WORLD_SCALE = 1 / INCHES_PER_FOOT;
var DEFAULT_PLAN_EXTENT = Object.freeze({ width: 480, depth: 320 });
var DEFAULT_ZOOM_RANGE = Object.freeze({ min: 0.5, max: 2 });
var fin = (v) => typeof v === "number" && Number.isFinite(v);
var DEG_TO_RAD = Math.PI / 180;
var validExtent = (extent) => !!extent && fin(extent.width) && fin(extent.depth) && extent.width > 0 && extent.depth > 0;
var resolveExtent = (extent) => validExtent(extent) ? extent : DEFAULT_PLAN_EXTENT;
function planViewFromElementRect(rect, extent = DEFAULT_PLAN_EXTENT) {
  if (!rect || !fin(rect.left) || !fin(rect.top) || !fin(rect.width) || !fin(rect.height)) return null;
  if (rect.width <= 0 || rect.height <= 0) return null;
  const ex = resolveExtent(extent);
  if (!validExtent(ex)) return null;
  return {
    originX: rect.left,
    originY: rect.top,
    scaleX: rect.width / ex.width,
    scaleY: rect.height / ex.depth,
    extent: { width: ex.width, depth: ex.depth }
  };
}
function planViewForViewport({ viewport, extent = DEFAULT_PLAN_EXTENT, zoom = 1, panX = 0, panY = 0, padding = 0 } = {}) {
  const ex = resolveExtent(extent);
  if (!viewport || !fin(viewport.width) || !fin(viewport.height)) return null;
  const pad = fin(padding) && padding > 0 ? padding : 0;
  const innerW = viewport.width - pad * 2;
  const innerH = viewport.height - pad * 2;
  if (innerW <= 0 || innerH <= 0 || !validExtent(ex)) return null;
  const z = fin(zoom) && zoom > 0 ? zoom : 1;
  const fit = Math.min(innerW / ex.width, innerH / ex.depth);
  const s = fit * z;
  const px = fin(panX) ? panX : 0;
  const py = fin(panY) ? panY : 0;
  return {
    originX: pad + (innerW - ex.width * s) / 2 + px,
    originY: pad + (innerH - ex.depth * s) / 2 + py,
    scaleX: s,
    scaleY: s,
    extent: { width: ex.width, depth: ex.depth },
    fit,
    zoom: z,
    pan: { x: px, y: py }
  };
}
function planViewForBounds(bounds, viewport, { padding = 0, zoom = 1, panX = 0, panY = 0 } = {}) {
  if (!bounds || !fin(bounds.minX) || !fin(bounds.minZ) || !fin(bounds.maxX) || !fin(bounds.maxZ)) return null;
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  if (w < 0 || d < 0) return null;
  const ex = { width: Math.max(w, 1), depth: Math.max(d, 1) };
  const cx = bounds.minX + w / 2;
  const cz = bounds.minZ + d / 2;
  const view = planViewForViewport({ viewport, extent: ex, zoom, panX, panY, padding });
  if (!view) return null;
  const centerX = ex.width / 2;
  const centerZ = ex.depth / 2;
  return {
    ...view,
    originX: view.originX + (centerX - cx) * view.scaleX,
    originY: view.originY + (centerZ - cz) * view.scaleY,
    extent: { width: ex.width, depth: ex.depth }
  };
}
var validView = (view) => !!view && fin(view.originX) && fin(view.originY) && fin(view.scaleX) && fin(view.scaleY) && view.scaleX !== 0 && view.scaleY !== 0;
function screenToPlan(view, screenX, screenY) {
  if (!fin(screenX) || !fin(screenY)) return null;
  if (!validView(view)) return null;
  return {
    x_inches: (screenX - view.originX) / view.scaleX,
    z_inches: (screenY - view.originY) / view.scaleY
  };
}
function planToScreen(view, xInches, zInches) {
  if (!fin(xInches) || !fin(zInches)) return null;
  if (!validView(view)) return null;
  return {
    x: xInches * view.scaleX + view.originX,
    y: zInches * view.scaleY + view.originY
  };
}
function planToExtentPercent(xInches, zInches, extent = DEFAULT_PLAN_EXTENT) {
  const ex = resolveExtent(extent);
  if (!fin(xInches) || !fin(zInches) || !validExtent(ex)) return null;
  return { leftPct: xInches / ex.width * 100, topPct: zInches / ex.depth * 100 };
}
function extentPercentToPlan(leftPct, topPct, extent = DEFAULT_PLAN_EXTENT) {
  const ex = resolveExtent(extent);
  if (!fin(leftPct) || !fin(topPct) || !validExtent(ex)) return null;
  return { x_inches: leftPct / 100 * ex.width, z_inches: topPct / 100 * ex.depth };
}
function clampZoomValue(zoom, { min = DEFAULT_ZOOM_RANGE.min, max = DEFAULT_ZOOM_RANGE.max } = {}) {
  if (!fin(zoom)) return null;
  const lo = fin(min) ? min : -Infinity;
  const hi = fin(max) ? max : Infinity;
  return Math.min(hi, Math.max(lo, zoom));
}
function zoomPlanViewAt(view, factor, anchor, zoomRange) {
  if (!validView(view) || !fin(factor) || factor <= 0 || !anchor || !fin(anchor.x) || !fin(anchor.y)) return null;
  let f = factor;
  if (fin(view.zoom)) {
    const clamped = clampZoomValue(view.zoom * f, zoomRange);
    if (clamped === null || clamped <= 0) return null;
    f = clamped / view.zoom;
  }
  const scaleX = view.scaleX * f;
  const scaleY = view.scaleY * f;
  if (scaleX === 0 || scaleY === 0 || !fin(scaleX) || !fin(scaleY)) return null;
  const next = {
    ...view,
    scaleX,
    scaleY,
    originX: anchor.x - (anchor.x - view.originX) * f,
    originY: anchor.y - (anchor.y - view.originY) * f
  };
  if (fin(view.zoom)) next.zoom = view.zoom * f;
  return next;
}
function panPlanView(view, dxScreen, dyScreen) {
  if (!validView(view) || !fin(dxScreen) || !fin(dyScreen)) return null;
  const next = { ...view, originX: view.originX + dxScreen, originY: view.originY + dyScreen };
  if (view.pan && fin(view.pan.x) && fin(view.pan.y)) next.pan = { x: view.pan.x + dxScreen, y: view.pan.y + dyScreen };
  return next;
}
function pointInPlan(point, extent = DEFAULT_PLAN_EXTENT) {
  const p = planPointOf(point);
  const ex = resolveExtent(extent);
  return !!p && validExtent(ex) && p.x >= 0 && p.x <= ex.width && p.z >= 0 && p.z <= ex.depth;
}
function clampPlanPoint(point, extent = DEFAULT_PLAN_EXTENT) {
  const p = planPointOf(point);
  const ex = resolveExtent(extent);
  if (!p || !validExtent(ex)) return null;
  return { x: Math.min(ex.width, Math.max(0, p.x)), z: Math.min(ex.depth, Math.max(0, p.z)) };
}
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
function rotatePlanPointAbout(point, center, degrees) {
  const p = planPointOf(point);
  const c = planPointOf(center);
  const deg = fin(degrees) ? degrees : 0;
  if (!p || !c) return null;
  const rad = deg * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  return { x: c.x + cos * dx - sin * dz, z: c.z + sin * dx + cos * dz };
}
function planToWorld(point, { elevationInches = 0 } = {}) {
  const p = planPointOf(point);
  if (!p) return null;
  const el = fin(elevationInches) ? elevationInches : 0;
  return { x: p.x * PLAN_TO_WORLD_SCALE, y: el * PLAN_TO_WORLD_SCALE, z: p.z * PLAN_TO_WORLD_SCALE };
}
function worldToPlan(world) {
  if (!world || !fin(world.x) || !fin(world.z)) return null;
  return {
    x_inches: world.x * INCHES_PER_FOOT,
    z_inches: world.z * INCHES_PER_FOOT,
    elevation_inches: fin(world.y) ? world.y * INCHES_PER_FOOT : 0
  };
}
function planRotationToWorldRadians(degrees) {
  return fin(degrees) ? degrees * DEG_TO_RAD : 0;
}
export {
  DEFAULT_PLAN_EXTENT,
  DEFAULT_ZOOM_RANGE,
  INCHES_PER_FOOT,
  PLAN_TO_WORLD_SCALE,
  SCENE_PLAN_UNITS,
  SCENE_SCREEN_UNITS,
  SCENE_WORLD_UNITS,
  clampPlanPoint,
  clampZoomValue,
  extentPercentToPlan,
  frameLocalToPlan,
  framePlanCorners,
  panPlanView,
  planFrameForRect,
  planPointOf,
  planRotationToWorldRadians,
  planToExtentPercent,
  planToFrameLocal,
  planToScreen,
  planToWorld,
  planViewForBounds,
  planViewForViewport,
  planViewFromElementRect,
  pointInPlan,
  rotatePlanPointAbout,
  screenToPlan,
  worldToPlan,
  zoomPlanViewAt
};
