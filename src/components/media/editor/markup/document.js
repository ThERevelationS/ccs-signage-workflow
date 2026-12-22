// The saved markup of one photo. The photo itself is never touched: this
// records what is drawn on top, plus the crop, turn and color changes to apply
// when showing it. Positions are pixels of the photo as currently turned.
import { dimensionLine, distance, isPath, moveObject } from "./geometry";
import { formatMeasure } from "./measure";

export const EMPTY_ADJUST = { brightness: 0, contrast: 0, saturation: 0 };
const STAYS_UPRIGHT = new Set(["text", "marker", "logo"]);
const TURNED_AXIS = { horizontal: "vertical", vertical: "horizontal" };

let made = 0;
export const newId = () => {
  made += 1;
  return `m${Date.now().toString(36)}${made.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
};

export const emptyDocument = (width, height) => ({
  format: 1, width, height, rotation: 0, flipped: false, crop: null, adjust: EMPTY_ADJUST, calibration: null, objects: [], adjusted: false,
});

// Line and text sizes scale with the photo, so markup looks the same on a small
// photo and a 48-megapixel one.
export const unitOf = (doc) => Math.max(doc.width, doc.height) / 1000;
export const visibleBox = (doc) => doc.crop || { x: 0, y: 0, w: doc.width, h: doc.height };

export const sealDocument = (doc) => ({
  ...doc,
  adjusted: Boolean(doc.crop || doc.rotation || doc.flipped || Object.values(doc.adjust).some(Boolean)),
});

const mapObject = (object, place, { turned, mirrored }) => {
  if (isPath(object)) {
    return {
      ...object,
      points: object.points.map(place),
      ...(mirrored && object.offset ? { offset: -object.offset } : {}),
      ...(turned && TURNED_AXIS[object.axis] ? { axis: TURNED_AXIS[object.axis] } : {}),
    };
  }
  const [cx, cy] = place([object.cx, object.cy]);
  const swap = turned && !STAYS_UPRIGHT.has(object.type) ? { w: object.h, h: object.w } : {};
  return { ...object, cx, cy, ...swap, rot: mirrored ? -(object.rot || 0) : object.rot || 0 };
};

const mapDocument = (doc, place, change, values) => sealDocument({
  ...doc,
  ...values,
  calibration: doc.calibration && { ...doc.calibration, points: doc.calibration.points.map(place) },
  objects: doc.objects.map((object) => mapObject(object, place, change)),
});

export const turnDocument = (doc) => mapDocument(doc, ([x, y]) => [doc.height - y, x], { turned: true }, {
  width: doc.height,
  height: doc.width,
  rotation: (doc.rotation + 90) % 360,
  crop: doc.crop && { x: doc.height - doc.crop.y - doc.crop.h, y: doc.crop.x, w: doc.crop.h, h: doc.crop.w },
});

export const flipDocument = (doc) => mapDocument(doc, ([x, y]) => [doc.width - x, y], { mirrored: true }, {
  rotation: (360 - doc.rotation) % 360,
  flipped: !doc.flipped,
  crop: doc.crop && { ...doc.crop, x: doc.width - doc.crop.x - doc.crop.w },
});

export const flipDocumentUpDown = (doc) => flipDocument(turnDocument(turnDocument(doc)));

// Undoes the turn, flip, crop and color changes while leaving every drawn
// object on the spot it marks.
export function resetAdjustments(doc) {
  let next = doc.flipped ? flipDocument(doc) : doc;
  while (next.rotation) next = turnDocument(next);
  return sealDocument({ ...next, crop: null, adjust: EMPTY_ADJUST });
}

export const replaceObjects = (doc, changed) => {
  const byId = new Map(changed.map((object) => [object.id, object]));
  return { ...doc, objects: doc.objects.map((object) => byId.get(object.id) || object) };
};

export const removeObjects = (doc, ids) => ({ ...doc, objects: doc.objects.filter((object) => !ids.includes(object.id)) });

export function duplicateObjects(doc, ids) {
  const step = unitOf(doc) * 20;
  const copies = doc.objects.filter((object) => ids.includes(object.id)).map((object) => ({ ...moveObject(object, step, step), id: newId() }));
  return { doc: { ...doc, objects: [...doc.objects, ...copies] }, ids: copies.map((object) => object.id) };
}

// Moves the chosen objects one step up or down the stack, keeping their order.
export function restack(doc, ids, direction) {
  const list = direction > 0 ? [...doc.objects].reverse() : [...doc.objects];
  for (let i = 1; i < list.length; i += 1) {
    if (ids.includes(list[i].id) && !ids.includes(list[i - 1].id)) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  }
  return { ...doc, objects: direction > 0 ? list.reverse() : list };
}

export const nextMarkerLabel = (doc) => {
  const used = doc.objects.filter((object) => object.type === "marker" && /^\d+$/.test(object.label)).map((object) => Number(object.label));
  return String(Math.max(0, ...used) + 1);
};

// What a dimension says. A typed measurement always wins; without one, a
// calibrated photo gives an estimate, which is marked as such everywhere.
export function dimensionText(object, doc) {
  if (object.text) return { text: object.text, estimated: false };
  const scale = doc.calibration;
  if (!scale) return { text: "", estimated: false };
  const pixels = distance(scale.points[0], scale.points[1]);
  if (!pixels) return { text: "", estimated: false };
  const line = dimensionLine(object);
  const inches = (distance(line.from, line.to) / pixels) * scale.inches;
  return { text: `≈ ${formatMeasure(inches, object.unit || "ftin", object.precision || 8)}`, estimated: true };
}

export const hasEstimates = (doc) => doc.objects.some((object) => object.type === "dimension" && dimensionText(object, doc).estimated);