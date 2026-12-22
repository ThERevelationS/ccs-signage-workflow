// Draws a photo and its markup. The editor, the saved copies and full-size
// downloads all use this, so what people see is what gets saved.
import { newCanvas, sizeOf } from "../../imageTools";
import { dimensionText, hasEstimates, unitOf, visibleBox } from "./document";
import { dimensionLine, distance, labelPoint } from "./geometry";

const FACE = "Inter, system-ui, -apple-system, sans-serif";
const LINE_HEIGHT = 1.25;
const ESTIMATE_NOTE = "≈ Estimated from the photo. Measure on site before building.";
const fontOf = (size, bold) => `${bold ? 700 : 500} ${size}px ${FACE}`;

// Black or white, whichever reads better on a color.
export function inkFor(color) {
  const value = parseInt(color.slice(1), 16);
  const light = 0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return light > 150 ? "#111827" : "#ffffff";
}

export function textBox(context, { text, size, bold }) {
  context.font = fontOf(size, bold);
  const lines = (text || " ").split("\n");
  return {
    w: Math.max(...lines.map((line) => context.measureText(line).width)) + size * 0.8,
    h: lines.length * size * LINE_HEIGHT + size * 0.4,
  };
}

function roundedBox(context, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Text in a box centered on the current origin.
function drawText(context, { text, size, bold, align = "center", color, bg }) {
  const { w, h } = textBox(context, { text, size, bold });
  if (bg) {
    roundedBox(context, -w / 2, -h / 2, w, h, size * 0.25);
    context.fillStyle = bg;
    context.fill();
  }
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = "middle";
  const x = { left: -w / 2 + size * 0.4, right: w / 2 - size * 0.4, center: 0 }[align];
  const lines = text.split("\n");
  lines.forEach((line, index) => context.fillText(line, x, (index - (lines.length - 1) / 2) * size * LINE_HEIGHT));
}

function stroke(context, points) {
  context.beginPath();
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
}

function smoothStroke(context, points) {
  if (points.length < 3) return stroke(context, points.length === 1 ? [points[0], points[0]] : points);
  context.beginPath();
  context.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    context.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
  }
  context.lineTo(...points.at(-1));
  return context.stroke();
}

// A solid head at `tip`. Returns where the shaft should stop so it doesn't poke
// through the point.
function arrowHead(context, tip, from, size) {
  const length = distance(tip, from) || 1;
  const back = [(from[0] - tip[0]) / length, (from[1] - tip[1]) / length];
  const base = [tip[0] + back[0] * size, tip[1] + back[1] * size];
  context.beginPath();
  context.moveTo(...tip);
  context.lineTo(base[0] - back[1] * size * 0.42, base[1] + back[0] * size * 0.42);
  context.lineTo(base[0] + back[1] * size * 0.42, base[1] - back[0] * size * 0.42);
  context.closePath();
  context.fill();
  return [tip[0] + back[0] * size * 0.7, tip[1] + back[1] * size * 0.7];
}

function drawArrow(context, { points: [a, b], width, heads, head }) {
  const size = Math.min(width * 4.5 * head, distance(a, b) * 0.6);
  const end = arrowHead(context, b, a, size);
  const start = heads === 2 ? arrowHead(context, a, b, size) : a;
  stroke(context, [start, end]);
}

function drawDimension(context, object, doc) {
  const { from, to, normal, angle } = dimensionLine(object);
  const { text, estimated } = dimensionText(object, doc);
  const { width, size, color, offset = 0 } = object;
  const past = (Math.sign(offset) || 1) * size * 0.35;
  context.lineWidth = width * 0.6;
  stroke(context, [object.points[0], [from[0] + normal[0] * past, from[1] + normal[1] * past]]);
  stroke(context, [object.points[1], [to[0] + normal[0] * past, to[1] + normal[1] * past]]);
  context.lineWidth = width;
  const head = Math.min(Math.max(width * 4, size * 0.5), distance(from, to) / 3);
  const ends = [arrowHead(context, from, to, head), arrowHead(context, to, from, head)];
  if (estimated) context.setLineDash([width * 3, width * 3]);
  stroke(context, ends);
  context.setLineDash([]);
  const label = [object.name, text].filter(Boolean).join("\n");
  if (!label) return;
  context.save();
  context.translate(...labelPoint({ from, to }, object.labelAt));
  const upright = angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle;
  context.rotate((upright * Math.PI) / 180);
  drawText(context, { text: label, size, bold: true, color: inkFor(color), bg: color });
  context.restore();
}

function drawBox(context, { type, w, h, width, fill, fillOpacity }) {
  context.beginPath();
  if (type === "rect") context.rect(-w / 2, -h / 2, w, h);
  else context.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  if (fill) {
    context.save();
    context.globalAlpha *= fillOpacity;
    context.fillStyle = fill;
    context.fill();
    context.restore();
  }
  if (width) context.stroke();
}

function drawMarker(context, { w, label, color, note }) {
  context.beginPath();
  context.arc(0, 0, w / 2, 0, Math.PI * 2);
  context.fill();
  context.lineWidth = w * 0.07;
  context.strokeStyle = "#ffffff";
  context.stroke();
  drawText(context, { text: label, size: w * Math.min(0.5, 1.15 / Math.max(1, label.length)), bold: true, color: inkFor(color) });
  if (!note) return;
  const size = w * 0.42;
  const box = textBox(context, { text: note, size, bold: true });
  context.translate(w * 0.62 + box.w / 2, 0);
  drawText(context, { text: note, size, bold: true, align: "left", color: inkFor(color), bg: color });
}

// Hides part of the photo. Blur and pixelate redraw the area from a handful of
// averaged squares; solid replaces it outright.
function drawRedaction(context, { mode, color, cx, cy, w, h }, doc, photo) {
  const x = cx - w / 2;
  const y = cy - h / 2;
  if (mode === "solid") {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
    return;
  }
  const cell = Math.max(w, h) / (mode === "blur" ? 9 : 12);
  const { canvas, context: small } = newCanvas(w / cell, h / cell);
  small.setTransform(canvas.width / w, 0, 0, canvas.height / h, (-x * canvas.width) / w, (-y * canvas.height) / h);
  drawPhoto(small, doc, photo);
  context.imageSmoothingEnabled = mode === "blur";
  context.drawImage(canvas, x, y, w, h);
}

function drawObject(context, object, doc, photo, logo) {
  context.save();
  context.globalAlpha = object.opacity ?? 1;
  Object.assign(context, { strokeStyle: object.color, fillStyle: object.color, lineWidth: object.width || 1, lineCap: "round", lineJoin: "round" });
  if (object.type === "highlight") context.globalCompositeOperation = "multiply";
  if (object.type === "pen" || object.type === "highlight") smoothStroke(context, object.points);
  else if (object.type === "line") stroke(context, object.points);
  else if (object.type === "arrow") drawArrow(context, object);
  else if (object.type === "dimension") drawDimension(context, object, doc);
  else if (object.type === "redact") drawRedaction(context, object, doc, photo);
  else {
    context.translate(object.cx, object.cy);
    context.rotate(((object.rot || 0) * Math.PI) / 180);
    if (object.type === "text") drawText(context, object);
    else if (object.type === "marker") drawMarker(context, object);
    else if (object.type === "logo") { if (logo) context.drawImage(logo, -object.w / 2, -object.h / 2, object.w, object.h); }
    else drawBox(context, object);
  }
  context.restore();
}

// Turns and flips the source picture into the document's space.
export function drawPhoto(context, doc, photo) {
  const [w, h] = doc.rotation % 180 ? [doc.height, doc.width] : [doc.width, doc.height];
  context.save();
  context.translate(doc.width / 2, doc.height / 2);
  context.rotate((doc.rotation * Math.PI) / 180);
  if (doc.flipped) context.scale(-1, 1);
  context.drawImage(photo, -w / 2, -h / 2, w, h);
  context.restore();
}

export function drawDocument(context, doc, photo, logo) {
  drawPhoto(context, doc, photo);
  doc.objects.forEach((object) => drawObject(context, object, doc, photo, logo));
  if (!hasEstimates(doc)) return;
  const box = visibleBox(doc);
  const size = (unitOf(doc) * 16 * Math.max(box.w, box.h)) / Math.max(doc.width, doc.height);
  const note = { text: ESTIMATE_NOTE, size, bold: true };
  const { w, h } = textBox(context, note);
  context.save();
  context.translate(box.x + w / 2 + size * 0.6, box.y + box.h - h / 2 - size * 0.6);
  drawText(context, { ...note, color: "#111827", bg: "#fde68a" });
  context.restore();
}

// Applies brightness, contrast and saturation the same way in every browser.
// Works in strips so a large photo doesn't exhaust a phone's memory.
export function adjustPhoto(photo, { brightness, contrast, saturation }) {
  if (!brightness && !contrast && !saturation) return photo;
  const [width, height] = sizeOf(photo);
  const { canvas, context } = newCanvas(width, height);
  context.drawImage(photo, 0, 0, width, height);
  const light = 1 + brightness / 100;
  const punch = 1 + contrast / 100;
  const depth = 1 + saturation / 100;
  for (let top = 0; top < height; top += 256) {
    const strip = context.getImageData(0, top, width, Math.min(256, height - top));
    const { data } = strip;
    for (let i = 0; i < data.length; i += 4) {
      const r = (data[i] * light - 128) * punch + 128;
      const g = (data[i + 1] * light - 128) * punch + 128;
      const b = (data[i + 2] * light - 128) * punch + 128;
      const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      data[i] = grey + (r - grey) * depth;
      data[i + 1] = grey + (g - grey) * depth;
      data[i + 2] = grey + (b - grey) * depth;
    }
    context.putImageData(strip, 0, top);
  }
  return canvas;
}

// Phones refuse to draw anything much larger than this many pixels.
const LARGEST = 16_000_000;

// A flat picture of the visible area. Only visible pixels are in it, so nothing
// hidden or cropped away, and no location data, travels with it.
export function flatten(doc, photo, logo, longest = Infinity) {
  const box = visibleBox(doc);
  const scale = Math.min(1, longest / Math.max(box.w, box.h), Math.sqrt(LARGEST / (box.w * box.h)));
  const { canvas, context } = newCanvas(box.w * scale, box.h * scale);
  context.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
  drawDocument(context, doc, adjustPhoto(photo, doc.adjust), logo);
  return canvas;
}