// What a press, drag and release mean in the editor, worked out in photo pixels.
// Nothing here touches the screen, so every tool can be tested on its own.
import { newId, nextMarkerLabel, replaceObjects, unitOf } from "./document";
import {
  BOX_HANDLES, boundsOf, boxBetween, dimensionLine, distance, handlePoint, isPath, labelPoint, moveObject, normalizeAngle,
  objectAt, objectsInside, resizeBox, resizePath, rotateAround, rotateObject, segmentDistance, snapEnd,
} from "./geometry";

const KEEPS_SHAPE = new Set(["text", "marker", "logo"]);
const asBox = ({ x, y, w, h }) => ({ cx: x + w / 2, cy: y + h / 2, w: w || 1, h: h || 1, rot: 0 });
export const outlineOf = (object) => (isPath(object) ? asBox(boundsOf(object)) : object);

export function handlesOf(object, gap) {
  if (object.type === "dimension") {
    const middle = labelPoint(dimensionLine(object), object.labelAt);
    return [{ name: "p0", at: object.points[0] }, { name: "p1", at: object.points[1] }, { name: "label", at: middle }];
  }
  if (object.type === "line" || object.type === "arrow") return object.points.map((at, index) => ({ name: `p${index}`, at }));
  const box = outlineOf(object);
  const names = KEEPS_SHAPE.has(object.type) ? ["nw", "ne", "se", "sw"] : Object.keys(BOX_HANDLES);
  const handles = names.map((name) => ({ name, at: handlePoint(box, name) }));
  if (object.type === "redact") return handles;
  return [...handles, { name: "rotate", at: rotateAround([box.cx, box.cy - box.h / 2 - gap], [box.cx, box.cy], box.rot || 0) }];
}

export function dragHandle(object, name, point, snap = false) {
  if (/^p\d+$/.test(name)) {
    const index = Number(name.slice(1));
    const target = snap ? snapEnd(object.points[index - 1] || object.points[index + 1], point) : point;
    return { ...object, points: object.points.map((known, i) => (i === index ? target : known)) };
  }
  if (name === "label") {
    // Across the line sets how far the dimension stands off; along it slides the label.
    const [a, b] = object.points;
    const { along, normal } = dimensionLine(object);
    const offset = (point[0] - (a[0] + b[0]) / 2) * normal[0] + (point[1] - (a[1] + b[1]) / 2) * normal[1];
    const { from, to } = dimensionLine({ ...object, offset });
    const reach = ((point[0] - from[0]) * along[0] + (point[1] - from[1]) * along[1]) / (distance(from, to) || 1);
    return { ...object, offset, labelAt: Math.abs(reach - 0.5) < 0.07 ? 0.5 : Math.min(0.92, Math.max(0.08, reach)) };
  }
  if (name === "rotate") {
    const box = outlineOf(object);
    let angle = (Math.atan2(point[1] - box.cy, point[0] - box.cx) * 180) / Math.PI + 90;
    if (snap) angle = Math.round(angle / 15) * 15;
    return isPath(object) ? rotateObject(object, angle) : { ...object, rot: normalizeAngle(angle) };
  }
  if (isPath(object)) return resizePath(object, name, point, { keepShape: snap });
  const next = resizeBox(object, name, point, { keepShape: snap || KEEPS_SHAPE.has(object.type) });
  return object.type === "text" ? { ...next, size: object.size * (next.w / object.w) } : next;
}

// `style` sizes are in thousandths of the photo's long side.
export function newObject(tool, style, doc, point) {
  const unit = unitOf(doc);
  const base = { id: newId(), type: tool, color: style.color, opacity: 1, made_at: new Date().toISOString() };
  const width = style.width * unit;
  if (tool === "pen") return { ...base, width, opacity: style.opacity, points: [point] };
  if (tool === "highlight") return { ...base, color: style.highlight, width: width * 5, opacity: style.glow, points: [point] };
  if (tool === "line") return { ...base, width, opacity: style.opacity, points: [point, point] };
  if (tool === "arrow") return { ...base, width, opacity: style.opacity, heads: style.heads, head: style.head, points: [point, point] };
  if (tool === "dimension") {
    return {
      ...base, width: width * 0.7, size: style.text * unit * 0.8, points: [point, point], offset: 0, labelAt: 0.5, axis: "",
      text: "", name: "", unit: style.unit, precision: style.precision,
    };
  }
  if (tool === "redact") return { ...base, color: "#000000", mode: style.redact, ...boxBetween(point, point) };
  if (tool === "marker") {
    return { ...base, label: nextMarkerLabel(doc), note: "", cx: point[0], cy: point[1], w: style.marker * unit, h: style.marker * unit, rot: 0 };
  }
  if (tool === "text") {
    const size = style.text * unit;
    return { ...base, text: "", size, bold: style.bold, align: style.align, bg: style.textBg, cx: point[0], cy: point[1], w: size, h: size, rot: 0 };
  }
  return { ...base, width, fill: style.fill ? style.color : "", fillOpacity: style.fillOpacity, ...boxBetween(point, point) };
}

export function stretchObject(object, from, point, snap) {
  if (object.type === "pen" || object.type === "highlight") {
    return { ...object, points: snap ? [object.points[0], snapEnd(object.points[0], point)] : [...object.points, point] };
  }
  if (isPath(object)) {
    return { ...object, points: [...object.points.slice(0, -1), snap ? snapEnd(object.points.at(-2), point) : point] };
  }
  return { ...object, ...boxBetween(from, point, snap) };
}

// Drops points a hand-drawn line doesn't need, so markup stays small to save.
export function simplify(points, tolerance) {
  if (points.length < 3) return points;
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const away = segmentDistance(points[i], points[0], points.at(-1));
    if (away > far) { far = away; at = i; }
  }
  if (far <= tolerance) return [points[0], points.at(-1)];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}
const tenths = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];

// Decides what pressing down does.
export function beginGesture({ doc, tool, style, selected, reach, gap, touch, add }, point) {
  if (tool === "crop") {
    const box = asBox(doc.crop || { x: 0, y: 0, w: doc.width, h: doc.height });
    const grip = Object.keys(BOX_HANDLES).find((name) => distance(handlePoint(box, name), point) <= reach * 1.5);
    return { gesture: { kind: "crop", from: point, box, grip } };
  }
  if (tool === "scale") return { gesture: { kind: "scale", from: point, points: [point, point] } };
  const only = selected.length === 1 && doc.objects.find((object) => object.id === selected[0]);
  // Starting where the last line ended carries it on as one connected line.
  if (tool === "line" && only?.type === "line" && distance(only.points.at(-1), point) <= reach * 1.5) {
    return { gesture: { kind: "extend", from: point, object: { ...only, points: [...only.points, point] } } };
  }
  const grip = only && handlesOf(only, gap).reverse().find((handle) => distance(handle.at, point) <= reach);
  if (grip) return { gesture: { kind: "handle", from: point, object: only, name: grip.name } };
  if (tool !== "select") return { gesture: { kind: "create", from: point, object: newObject(tool, style, doc, point) }, selected: [] };
  const hit = objectAt(doc.objects, point, reach);
  if (hit) {
    let ids = selected.includes(hit.id) ? selected : [hit.id];
    if (add) ids = selected.includes(hit.id) ? selected.filter((id) => id !== hit.id) : [...selected, hit.id];
    return { gesture: { kind: "move", from: point, ids }, selected: ids };
  }
  return touch ? { gesture: { kind: "pan" }, selected: [] } : { gesture: { kind: "marquee", from: point, before: add ? selected : [] } };
}

const clampCrop = (box, doc) => {
  const x = Math.max(0, Math.min(box.cx - box.w / 2, doc.width));
  const y = Math.max(0, Math.min(box.cy - box.h / 2, doc.height));
  return { x, y, w: Math.min(box.cx + box.w / 2, doc.width) - x, h: Math.min(box.cy + box.h / 2, doc.height) - y };
};

function dragCrop({ from, box, grip }, doc, point, snap) {
  if (grip) return clampCrop(resizeBox(box, grip, point, { keepShape: snap }), doc);
  const inside = Math.abs(from[0] - box.cx) < box.w / 2 && Math.abs(from[1] - box.cy) < box.h / 2;
  const whole = box.w >= doc.width && box.h >= doc.height;
  if (!inside || whole) return clampCrop(boxBetween(from, point, snap), doc);
  const cx = Math.max(box.w / 2, Math.min(doc.width - box.w / 2, box.cx + point[0] - from[0]));
  const cy = Math.max(box.h / 2, Math.min(doc.height - box.h / 2, box.cy + point[1] - from[1]));
  return clampCrop({ ...box, cx, cy }, doc);
}

// The document as it looks part-way through a drag.
export function continueGesture(gesture, doc, point, snap) {
  const { kind, from } = gesture;
  if (kind === "create") {
    gesture.object = stretchObject(gesture.object, from, point, snap);
    return { ...doc, objects: [...doc.objects, gesture.object] };
  }
  if (kind === "extend") {
    gesture.object = stretchObject(gesture.object, from, point, snap);
    return replaceObjects(doc, [gesture.object]);
  }
  if (kind === "handle") return replaceObjects(doc, [dragHandle(gesture.object, gesture.name, point, snap)]);
  if (kind === "move") {
    const chosen = doc.objects.filter((object) => gesture.ids.includes(object.id));
    return replaceObjects(doc, chosen.map((object) => moveObject(object, point[0] - from[0], point[1] - from[1])));
  }
  if (kind === "crop") return { ...doc, crop: dragCrop(gesture, doc, point, snap) };
  if (kind === "scale") gesture.points = [from, snap ? snapEnd(from, point) : point];
  if (kind === "marquee") gesture.box = { x: Math.min(from[0], point[0]), y: Math.min(from[1], point[1]), w: Math.abs(point[0] - from[0]), h: Math.abs(point[1] - from[1]) };
  return doc;
}

// Finishes a drag. `still` means the pointer barely moved.
export function endGesture(gesture, doc, draft, { still, reach }) {
  const { kind, object } = gesture;
  if (kind === "marquee") {
    const caught = gesture.box && !still ? objectsInside(doc.objects, gesture.box).map((item) => item.id) : [];
    return { doc, selected: [...new Set([...gesture.before, ...caught])] };
  }
  if (kind === "scale") return still ? { doc } : { doc, scale: gesture.points.map(tenths) };
  if (kind === "crop") return still || draft.crop.w < reach * 3 || draft.crop.h < reach * 3 ? { doc } : { doc: draft };
  if (kind === "extend") return still ? { doc } : { doc: draft, selected: [object.id] };
  if (kind !== "create") return { doc: still ? doc : draft };

  const placed = object.type === "text" || object.type === "marker";
  if (placed) return { doc: { ...doc, objects: [...doc.objects, object] }, selected: [object.id], created: object };
  const drawn = object.type === "pen" || object.type === "highlight";
  if (still && !drawn) return { doc };
  let made = object;
  if (drawn) made = { ...object, points: simplify(object.points, reach * 0.05).map(tenths) };
  // A new dimension stands off the thing it measures, on its upper or left side.
  if (object.type === "dimension") {
    const { normal } = dimensionLine(object);
    const side = normal[1] < -0.01 || (Math.abs(normal[1]) <= 0.01 && normal[0] < 0) ? 1 : -1;
    made = { ...object, offset: side * object.size * 1.6 };
  }
  return { doc: { ...doc, objects: [...doc.objects, made] }, selected: drawn ? [] : [made.id], created: made };
}