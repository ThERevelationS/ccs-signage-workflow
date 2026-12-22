// How new marks look, and restyling marks that are already there. Sizes are in
// thousandths of the photo's long side, so "medium" looks medium on any photo.
import { newCanvas } from "../../imageTools";
import { newId, unitOf, visibleBox } from "./document";
import { textBox } from "./draw";
import { handlePoint, rotateAround } from "./geometry";

export const COLORS = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#ffffff", "#111827"];
export const WIDTHS = [2, 4, 7, 12];
export const TEXT_SIZES = [20, 30, 44, 64];
export const MARKER_SIZES = [30, 44, 64, 90];
export const HEAD_SIZES = [0.7, 1, 1.6];

const STORE = "ccsMarkupStyle";
const DEFAULTS = {
  color: "#ef4444", highlight: "#facc15", glow: 0.5, width: 4, opacity: 1, fill: false, fillOpacity: 0.3, heads: 1, head: 1, text: 30, bold: true,
  align: "left", textBg: "", marker: 44, redact: "solid", unit: "ftin", precision: 8, snap: false, recent: [],
};

export function loadStyle() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || "{}") };
  } catch {
    return DEFAULTS;
  }
}
export const keepStyle = (style) => localStorage.setItem(STORE, JSON.stringify(style));

const WIDTH_SCALE = { highlight: 5, dimension: 0.7 };
const TEXT_SCALE = { dimension: 0.8 };

export function styleOf(object, doc) {
  const unit = unitOf(doc);
  return {
    color: object.color,
    highlight: object.color,
    width: (object.width || 0) / unit / (WIDTH_SCALE[object.type] || 1),
    text: (object.size || 0) / unit / (TEXT_SCALE[object.type] || 1),
    marker: (object.w || 0) / unit,
    opacity: object.opacity ?? 1,
    glow: object.opacity,
    fill: Boolean(object.fill),
    fillOpacity: object.fillOpacity,
    heads: object.heads,
    head: object.head,
    bold: object.bold,
    align: object.align,
    textBg: object.bg,
    redact: object.mode,
    unit: object.unit,
    precision: object.precision,
  };
}

let ruler = null;
// Sizes a text box to its words while its top-left corner stays put.
export function fitText(object) {
  ruler ||= newCanvas(1, 1).context;
  const { w, h } = textBox(ruler, object);
  const corner = handlePoint(object, "nw");
  const [cx, cy] = rotateAround([corner[0] + w / 2, corner[1] + h / 2], corner, object.rot || 0);
  return { ...object, w, h, cx, cy };
}

export function restyle(object, change, doc) {
  const unit = unitOf(doc);
  const next = { ...object };
  const color = object.type === "highlight" ? change.highlight : change.color;
  if (color) {
    next.color = color;
    if (object.fill) next.fill = color;
  }
  if (change.width && object.width) next.width = change.width * unit * (WIDTH_SCALE[object.type] || 1);
  if (change.text && object.size) next.size = change.text * unit * (TEXT_SCALE[object.type] || 1);
  if (change.marker && object.type === "marker") Object.assign(next, { w: change.marker * unit, h: change.marker * unit });
  if (change.opacity !== undefined && !["redact", "highlight"].includes(object.type)) next.opacity = change.opacity;
  if (change.glow !== undefined && object.type === "highlight") next.opacity = change.glow;
  if (change.fill !== undefined && "fill" in object) next.fill = change.fill ? object.color : "";
  if (change.fillOpacity !== undefined && "fill" in object) next.fillOpacity = change.fillOpacity;
  if (change.heads && object.heads) next.heads = change.heads;
  if (change.head && object.heads) next.head = change.head;
  if (change.redact && object.type === "redact") next.mode = change.redact;
  if (change.unit && object.type === "dimension") next.unit = change.unit;
  if (change.precision && object.type === "dimension") next.precision = change.precision;
  if (object.type !== "text") return next;
  if (change.bold !== undefined) next.bold = change.bold;
  if (change.align) next.align = change.align;
  if (change.textBg !== undefined) next.bg = change.textBg;
  return fitText(next);
}

// A stamp is ordinary text in the lower-right corner, so it can be moved,
// resized, faded or reworded like any other.
export function dateStamp(doc, text) {
  const size = unitOf(doc) * 22;
  const stamp = fitText({
    id: newId(), type: "text", text, size, bold: true, align: "left", color: "#ffffff", bg: "#111827", opacity: 0.9, cx: 0, cy: 0, w: 1, h: 1, rot: 0,
    made_at: new Date().toISOString(),
  });
  const box = visibleBox(doc);
  return { ...stamp, cx: box.x + box.w - stamp.w / 2 - size, cy: box.y + box.h - stamp.h / 2 - size };
}

export function logoStamp(doc, width, height) {
  const box = visibleBox(doc);
  const scale = Math.min((box.w * 0.2) / width, (box.h * 0.2) / height);
  const [w, h] = [width * scale, height * scale];
  const margin = unitOf(doc) * 22;
  return {
    id: newId(), type: "logo", opacity: 1, w, h, rot: 0, cx: box.x + w / 2 + margin, cy: box.y + box.h - h / 2 - margin,
    made_at: new Date().toISOString(),
  };
}