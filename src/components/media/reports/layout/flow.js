// A report's pages as lists of marks: text, photos, boxes and lines, each with
// its place in points from the top left corner. Nothing is drawn here, so how a
// report breaks over its pages can be checked without making a PDF.
const PAPER = { portrait: [612, 792], landscape: [792, 612] };
const SIDE = 45;
const TOP = 58;
const FOOT = 54;

export const GAP = 14;
export const COLORS = { ink: "#111827", soft: "#4b5563", line: "#d1d5db", matte: "#f3f4f6", paper: "#ffffff" };
export const lineHeight = (size) => size * 1.35;

export function makeFlow(orientation, fonts) {
  const [width, height] = PAPER[orientation];
  const pages = [];
  const flow = {
    fonts, pages, paper: [width, height], wide: orientation === "landscape", accent: COLORS.ink, pictures: new Map(), numbered: 0,
    left: SIDE, width: width - SIDE * 2, top: TOP, bottom: height - FOOT, full: height - FOOT - TOP, y: TOP,
    put: (mark) => pages.at(-1).push(mark),
    turn() {
      pages.push([]);
      flow.y = TOP;
    },
    // Starts the next page when this much no longer fits on this one.
    need(space) {
      if (flow.y > TOP && flow.y + space > flow.bottom) flow.turn();
    },
  };
  flow.turn();
  return flow;
}

// Emoji and other signs the font doesn't have. Letters it doesn't have lose
// their accent instead, or show as a question mark.
const NO_LETTER = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{M}\p{Cf}\p{Cc}]/u;

function printable(text, has) {
  return Array.from(String(text ?? "").replace(/\r\n?/g, "\n").normalize("NFC"), (char) => {
    if (char === "\n" || has(char)) return char;
    if (/\s/u.test(char)) return " ";
    const [plain] = char.normalize("NFD");
    if (has(plain)) return plain;
    return NO_LETTER.test(char) ? "" : "?";
  }).join("");
}

export function wrap(flow, text, width, size, bold = false) {
  const fits = (line) => flow.fonts.measure(line, size, bold) <= width;
  const lines = [];
  for (const part of printable(text, flow.fonts.has).split("\n")) {
    let line = "";
    for (const word of part.split(/ +/)) {
      const longer = line ? `${line} ${word}` : word;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      // One word wider than the whole line, such as a web address, is cut.
      while (!fits(line) && line.length > 1) {
        let end = line.length - 1;
        while (end > 1 && !fits(line.slice(0, end))) end -= 1;
        lines.push(line.slice(0, end));
        line = line.slice(end);
      }
    }
    lines.push(line);
  }
  return lines;
}

// A single line, cut short when there is no room for all of it.
export function clip(flow, text, width, size) {
  const [line, ...more] = wrap(flow, String(text ?? "").replace(/\s+/g, " "), width, size);
  return more.length ? `${line.slice(0, -1)}…` : line;
}

// Writes lines from the current place down.
export function write(flow, lines, { x = flow.left, width = flow.width, size = 10, bold = false, color = COLORS.ink, right = false } = {}) {
  for (const line of lines) {
    const shift = right ? width - flow.fonts.measure(line, size, bold) : 0;
    if (line) flow.put({ kind: "text", text: line, x: x + shift, y: flow.y + size, size, bold, color });
    flow.y += lineHeight(size);
  }
}

// Text that may run on to the next page, but never leaves one line on its own.
export function paragraph(flow, text, style = {}) {
  const { width = flow.width, size = 10, bold = false } = style;
  const lines = wrap(flow, text, width, size, bold);
  lines.forEach((line, place) => {
    const left = lines.length - place;
    flow.need(lineHeight(size) * (place === 0 || left === 2 ? Math.min(2, left) : 1));
    write(flow, [line], style);
  });
}

// `keep` is how much of what follows has to be on the same page as the heading.
export function heading(flow, title, note, keep) {
  const lines = title ? wrap(flow, title, flow.width, 14, true) : [];
  const notes = note ? wrap(flow, note, flow.width, 10).length * lineHeight(10) : 0;
  flow.need(14 + lines.length * lineHeight(14) + Math.min(notes, 90) + keep);
  if (flow.y > flow.top) flow.y += 12;
  if (lines.length) {
    write(flow, lines, { size: 14, bold: true });
    flow.y += 2;
  }
  if (note) {
    paragraph(flow, note);
    flow.y += 6;
  }
}