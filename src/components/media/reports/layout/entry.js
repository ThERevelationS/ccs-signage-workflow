// One line of a checklist or a task list: a box that is ticked or not, what it
// is, who did it and when, the answer, and the photos that prove it.
import { COLORS, lineHeight, paragraph, wrap, write } from "./flow";
import { strip, stripHeight } from "./pictures";

export const INDENT = 18;

// Black or white, whichever can be read on this color.
function readableOn(color) {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? COLORS.ink : COLORS.paper;
}

function tick(flow, state) {
  const [x, y] = [flow.left + 1, flow.y + 2.5];
  const stroke = (x1, y1, x2, y2, color) => flow.put({ kind: "line", x1: x + x1, y1: y + y1, x2: x + x2, y2: y + y2, color, weight: 1.3 });
  flow.put({ kind: "box", x, y, width: 9, height: 9, ...(state === "done" ? { fill: flow.accent } : { stroke: COLORS.soft }) });
  if (state === "na") stroke(2.2, 4.5, 6.8, 4.5, COLORS.soft);
  if (state === "done") {
    stroke(2, 4.7, 3.9, 6.7, readableOn(flow.accent));
    stroke(3.9, 6.7, 7.1, 2.5, readableOn(flow.accent));
  }
}

// `least` is what has to stay together: its name, the start of its answer and
// its first row of photos.
function measure(flow, { title, beside, text, cells = [] }) {
  const width = flow.width - INDENT;
  const notes = beside ? wrap(flow, beside, width * 0.42, 8) : [];
  const taken = notes.length ? Math.max(...notes.map((line) => flow.fonts.measure(line, 8))) + 12 : 0;
  const names = wrap(flow, title, width - taken, 10, true);
  const top = Math.max(names.length * lineHeight(10), 1.5 + notes.length * lineHeight(8));
  const answer = text ? Math.min(3, wrap(flow, text, width, 10).length) * lineHeight(10) : 0;
  return { notes, names, least: top + answer + (cells.length ? 4 + stripHeight(flow, INDENT) : 0) };
}
export const entryHeight = (flow, one) => (one ? measure(flow, one).least : 0);

export function entry(flow, one) {
  const { state, text, cells = [] } = one;
  const [x, width] = [flow.left + INDENT, flow.width - INDENT];
  const { notes, names, least } = measure(flow, one);
  flow.need(least);
  tick(flow, state);
  const top = flow.y;
  flow.y = top + 1.5;
  write(flow, notes, { x, width, size: 8, color: COLORS.soft, right: true });
  const low = flow.y;
  flow.y = top;
  write(flow, names, { x, bold: true });
  flow.y = Math.max(flow.y, low);
  if (text) paragraph(flow, text, { x, width });
  if (cells.length) {
    flow.y += 4;
    strip(flow, cells, INDENT);
  }
  flow.y += 6;
}