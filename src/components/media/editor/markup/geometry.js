// Shape math for markup. Lines are lists of points; everything else is a box
// with a center, a size and a rotation. All numbers are photo pixels, so they
// mean the same thing at any zoom or screen size.
export const isPath = (object) => Array.isArray(object.points);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const radians = (degrees) => (degrees * Math.PI) / 180;

export function rotateAround([x, y], [cx, cy], degrees) {
  const cos = Math.cos(radians(degrees));
  const sin = Math.sin(radians(degrees));
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
}

export function segmentDistance(point, a, b) {
  const length = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const along = length ? Math.max(0, Math.min(1, ((point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1])) / length)) : 0;
  return distance(point, [a[0] + along * (b[0] - a[0]), a[1] + along * (b[1] - a[1])]);
}

function measuringDirection([a, b], axis) {
  if (axis === "horizontal") return [Math.sign(b[0] - a[0]) || 1, 0];
  if (axis === "vertical") return [0, Math.sign(b[1] - a[1]) || 1];
  const length = distance(a, b) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

// The offset line of a dimension: `points` touch the thing being measured, and
// the drawn line sits `offset` pixels to one side of it. A horizontal or
// vertical dimension measures only that direction, even between uneven points.
export function dimensionLine({ points, offset = 0, axis }) {
  const [a, b] = points;
  const along = measuringDirection(points, axis);
  const normal = [-along[1], along[0]];
  const middle = [(a[0] + b[0]) / 2 + normal[0] * offset, (a[1] + b[1]) / 2 + normal[1] * offset];
  const place = (point) => {
    const reach = (point[0] - middle[0]) * along[0] + (point[1] - middle[1]) * along[1];
    return [middle[0] + along[0] * reach, middle[1] + along[1] * reach];
  };
  return { from: place(a), to: place(b), along, normal, angle: (Math.atan2(along[1], along[0]) * 180) / Math.PI };
}

export const labelPoint = ({ from, to }, labelAt = 0.5) => [from[0] + (to[0] - from[0]) * labelAt, from[1] + (to[1] - from[1]) * labelAt];

export const boxCorners = ({ cx, cy, w, h, rot = 0 }) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => rotateAround([cx + (sx * w) / 2, cy + (sy * h) / 2], [cx, cy], rot));

export function boundsOf(object) {
  let points = isPath(object) ? object.points : boxCorners(object);
  if (object.type === "dimension") {
    const line = dimensionLine(object);
    points = [...points, line.from, line.to];
  }
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function moveObject(object, dx, dy) {
  if (isPath(object)) return { ...object, points: object.points.map(([x, y]) => [x + dx, y + dy]) };
  return { ...object, cx: object.cx + dx, cy: object.cy + dy };
}

function hits(object, point, reach, generous) {
  if (object.type === "dimension") {
    const { from, to } = dimensionLine(object);
    return segmentDistance(point, from, to) <= reach + (object.size || 0) * 0.7;
  }
  if (isPath(object)) {
    const slack = reach + (object.width || 0) / 2;
    return object.points.slice(1).some((end, index) => segmentDistance(point, object.points[index], end) <= slack);
  }
  if (object.type === "marker") return distance(point, [object.cx, object.cy]) <= object.w / 2 + reach;
  const [x, y] = rotateAround(point, [object.cx, object.cy], -(object.rot || 0));
  const dx = Math.abs(x - object.cx);
  const dy = Math.abs(y - object.cy);
  if (dx > object.w / 2 + reach || dy > object.h / 2 + reach) return false;
  const hollow = (object.type === "rect" || object.type === "ellipse") && !object.fill;
  if (!hollow || generous) return true;
  const edge = reach + (object.width || 0) / 2;
  if (object.type === "rect") return dx > object.w / 2 - edge || dy > object.h / 2 - edge;
  const outside = Math.hypot(dx / (object.w / 2 || 1), dy / (object.h / 2 || 1));
  return Math.abs(outside - 1) * Math.min(object.w, object.h) / 2 <= edge;
}

// The topmost object under a point. Clicking inside an empty outline only
// picks it when nothing else is there.
export function objectAt(objects, point, reach) {
  const topDown = [...objects].reverse();
  return topDown.find((object) => hits(object, point, reach, false)) || topDown.find((object) => hits(object, point, reach, true)) || null;
}

export function objectsInside(objects, box) {
  return objects.filter((object) => {
    const { x, y, w, h } = boundsOf(object);
    return x >= box.x && y >= box.y && x + w <= box.x + box.w && y + h <= box.y + box.h;
  });
}

export const BOX_HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };

export function handlePoint(box, name) {
  const [sx, sy] = BOX_HANDLES[name];
  return rotateAround([box.cx + (sx * box.w) / 2, box.cy + (sy * box.h) / 2], [box.cx, box.cy], box.rot || 0);
}

// Drags one handle while the opposite side stays put, in the box's own tilt.
export function resizeBox(box, name, point, { keepShape = false, min = 4 } = {}) {
  const [sx, sy] = BOX_HANDLES[name];
  const rot = box.rot || 0;
  const anchor = rotateAround([box.cx - (sx * box.w) / 2, box.cy - (sy * box.h) / 2], [box.cx, box.cy], rot);
  const [px, py] = rotateAround(point, anchor, -rot);
  let w = sx ? Math.max(min, (px - anchor[0]) * sx) : box.w;
  let h = sy ? Math.max(min, (py - anchor[1]) * sy) : box.h;
  if (keepShape && sx && sy) {
    const scale = Math.max(w / box.w, h / box.h);
    w = box.w * scale;
    h = box.h * scale;
  }
  const [cx, cy] = rotateAround([anchor[0] + (sx * w) / 2, anchor[1] + (sy * h) / 2], anchor, rot);
  return { ...box, cx, cy, w, h };
}

// Freehand strokes and connected lines have no box of their own, so they
// stretch with the box around them.
export function resizePath(object, name, point, options) {
  const { x, y, w, h } = boundsOf(object);
  const before = { cx: x + w / 2, cy: y + h / 2, w: w || 1, h: h || 1 };
  const after = resizeBox(before, name, point, options);
  return {
    ...object,
    points: object.points.map(([px, py]) => [
      after.cx + ((px - before.cx) / before.w) * after.w,
      after.cy + ((py - before.cy) / before.h) * after.h,
    ]),
  };
}

export function rotateObject(object, degrees) {
  if (!isPath(object)) return { ...object, rot: normalizeAngle((object.rot || 0) + degrees) };
  const { x, y, w, h } = boundsOf(object);
  return { ...object, points: object.points.map((point) => rotateAround(point, [x + w / 2, y + h / 2], degrees)) };
}

export const normalizeAngle = (degrees) => ((((degrees + 180) % 360) + 360) % 360) - 180;

// Holds a line to level, plumb or a 45-degree angle.
export function snapEnd(from, to, step = 45) {
  const length = distance(from, to);
  const angle = radians(Math.round((Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI / step) * step);
  return [from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length];
}

export function boxBetween(a, b, square = false) {
  let w = Math.abs(b[0] - a[0]);
  let h = Math.abs(b[1] - a[1]);
  if (square) w = h = Math.max(w, h);
  return { cx: a[0] + (Math.sign(b[0] - a[0]) || 1) * (w / 2), cy: a[1] + (Math.sign(b[1] - a[1]) || 1) * (h / 2), w, h, rot: 0 };
}