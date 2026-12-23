// Photos on a report's pages: large ones in a grid with their captions, and
// small ones in rows as proof under a checklist item or a task.
import { format, isValid, parseISO } from "date-fns";
import { clipLength } from "../../gallery/galleryModel";
import { COLORS, GAP, lineHeight, paragraph, wrap, write } from "./flow";

const [CAPTION, ABOUT, SMALL] = [9, 8, 7.5];
// Photos may get this much smaller to share a page with what is above them.
export const LEAST = 0.6;

export const fit = ([width, height], mostWide, mostTall) => {
  const scale = Math.min(mostWide / width, mostTall / height);
  return [width * scale, height * scale];
};

// By the clock where it was taken. A file without a time of its own only says
// when it was added.
function takenAt({ captured_day, captured_time, captured_source }) {
  const date = parseISO(`${captured_day}T${captured_time || "00:00"}`);
  if (!isValid(date)) return "";
  return `${captured_source === "upload" ? "Added " : ""}${format(date, captured_time ? "MMM d, yyyy, h:mm a" : "MMM d, yyyy")}`;
}

export function makeCell(photo, marked, look, caption = "") {
  const edited = marked && photo.annotated && photo.parts.edited_preview;
  const { width, height } = [edited, photo.parts.preview, photo].find((one) => one?.width && one?.height) || { width: 4, height: 3 };
  return {
    key: `${photo.id} ${edited ? "marked" : "plain"}`,
    photo,
    marked: Boolean(edited),
    shape: [width, height],
    text: caption || (look.descriptions && photo.description) || "",
    about: [photo.kind === "video" && `Video, ${clipLength(photo.duration_seconds)}`, look.dates && takenAt(photo), look.names && photo.uploaded_by_name].filter(Boolean).join(" · "),
  };
}

// A photo in the middle of a light frame, so tall and wide ones line up.
function picture(flow, { key, photo, marked, shape }, x, y, width, height) {
  const [wide, tall] = fit(shape, width, height);
  if (!(flow.pictures.get(key)?.width >= wide)) flow.pictures.set(key, { photo, marked, width: wide, height: tall });
  flow.put({ kind: "box", x, y, width, height, fill: COLORS.matte });
  flow.put({ kind: "photo", key, x: x + (width - wide) / 2, y: y + (height - tall) / 2, width: wide, height: tall });
}

function row(flow, cells, columns, height) {
  const width = (flow.width - GAP * (columns - 1)) / columns;
  const labels = cells.some((cell) => cell.label) ? lineHeight(10) + 2 : 0;
  // A caption may take up to 40% of the height. One that is longer is cut here
  // and written out in full below the photos.
  const most = Math.max(2, Math.floor((height * 0.4) / lineHeight(CAPTION)));
  const words = cells.map((cell) => {
    const text = cell.text ? wrap(flow, cell.text, width, CAPTION) : [];
    const cut = text.length > most;
    return { cut, text: cut ? [...text.slice(0, most - 1), `${text[most - 1].slice(0, -2)}…`] : text, about: cell.about ? wrap(flow, cell.about, width, ABOUT) : [] };
  });
  const below = Math.max(...words.map(({ text, about }) => 4 + text.length * lineHeight(CAPTION) + about.length * lineHeight(ABOUT)));
  const tall = Math.max(...cells.map(({ shape: [wide, high] }) => Math.min(height - labels - below, (width * high) / wide)));
  const top = flow.y;
  cells.forEach((cell, place) => {
    const x = flow.left + place * (width + GAP);
    flow.y = top;
    if (cell.label) write(flow, [cell.label], { x, bold: true });
    picture(flow, cell, x, top + labels, width, tall);
    flow.y = top + labels + tall + 4;
    write(flow, words[place].text, { x, size: CAPTION });
    write(flow, words[place].about, { x, size: ABOUT, color: COLORS.soft });
  });
  flow.y = top + labels + tall + below + GAP;
  return cells.filter((_cell, place) => words[place].cut);
}

// Fills pages with up to `rows` rows each. The first page may already have
// something on it, and then holds as many rows as still look right.
export function grid(flow, cells, columns, rows) {
  const ideal = (flow.full - GAP * (rows - 1)) / rows;
  const waiting = [...cells];
  const cut = [];
  while (waiting.length) {
    const tall = (count) => (flow.bottom - flow.y - GAP * (count - 1)) / count;
    let count = Math.min(rows, Math.ceil(waiting.length / columns));
    while (count && tall(count) < ideal * LEAST) count -= 1;
    const height = count ? Math.min(ideal, tall(count)) : 0;
    for (let one = 0; one < count; one += 1) cut.push(...row(flow, waiting.splice(0, columns), columns, height));
    if (waiting.length) flow.turn();
  }
  for (const { label, text } of cut) {
    paragraph(flow, [label, text].filter(Boolean).join(": "), { size: CAPTION });
    flow.y += 6;
  }
}

const smallWidth = (flow, indent) => (flow.width - indent - GAP * (flow.wide ? 3 : 2)) / (flow.wide ? 4 : 3);
export const stripHeight = (flow, indent) => smallWidth(flow, indent) * 0.75 + lineHeight(SMALL) * 2 + 3;

export function strip(flow, cells, indent) {
  const [columns, width] = [flow.wide ? 4 : 3, smallWidth(flow, indent)];
  const tall = width * 0.75;
  for (let start = 0; start < cells.length; start += columns) {
    const group = cells.slice(start, start + columns);
    const words = group.map(({ about }) => (about ? wrap(flow, about, width, SMALL).slice(0, 2) : []));
    const below = Math.max(...words.map((lines) => lines.length)) * lineHeight(SMALL);
    flow.need(tall + 3 + below);
    const top = flow.y;
    group.forEach((cell, place) => {
      const x = flow.left + indent + place * (width + GAP);
      picture(flow, cell, x, top, width, tall);
      flow.y = top + tall + 3;
      write(flow, words[place], { x, size: SMALL, color: COLORS.soft });
    });
    flow.y = top + tall + 3 + below + 7;
  }
}