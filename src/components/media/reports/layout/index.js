// Turns a report, and everything it refers to, into pages.
import { checklistPart } from "./checklist";
import { cover, frame } from "./cover";
import { entry, entryHeight, INDENT } from "./entry";
import { COLORS, heading, lineHeight, makeFlow, write } from "./flow";
import { HEADINGS } from "./headings";
import { grid, LEAST, makeCell, strip, stripHeight } from "./pictures";

// Columns and rows for each number of photos per page.
const GRIDS = {
  portrait: { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3] },
  landscape: { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [3, 2] },
};
const SIDES = ["Before", "After"];

function photosPart(flow, part, { look, parts }) {
  const cells = part.photos.filter(({ id }) => parts.photos[id]).map(({ id, marked, caption }) => {
    const cell = makeCell(parts.photos[id], marked, look, caption);
    flow.numbered += 1;
    const number = flow.numbered;
    return { ...cell, text: cell.text && `${number}. ${cell.text}`, about: [!cell.text && `Photo ${number}`, cell.about].filter(Boolean).join(" · ") };
  });
  const [columns, rows] = GRIDS[look.orientation][look.per_page];
  if (!cells.length && !part.title && !part.note) return;
  heading(flow, part.title, part.note, cells.length ? (flow.full / rows) * LEAST : 0);
  grid(flow, cells, columns, rows);
}

function comparePart(flow, part, { look, parts }) {
  const there = part.photos.filter(({ id }) => parts.photos[id]);
  if (!there.length) return;
  const cells = there.map(({ id, marked, caption }, place) => ({ ...makeCell(parts.photos[id], marked, look, caption), label: there.length === 2 ? SIDES[place] : "" }));
  const rows = flow.wide ? 1 : 2;
  heading(flow, part.title || HEADINGS.compare, part.note, (flow.full / rows) * LEAST);
  grid(flow, cells, 2, rows);
}

function tasksPart(flow, part, { look, parts, cells }) {
  const lines = part.task_ids.map((id) => parts.tasks.find((task) => task.task_id === id)).filter(Boolean).map((task) => ({
    task,
    state: task.completed ? "done" : "open",
    title: task.text,
    beside: [task.completed ? "Done" : "Not done yet", look.names && task.assigned_to.join(", ")].filter(Boolean).join(" · "),
    text: [task.note, task.reading].filter(Boolean).join("\n"),
  }));
  if (!lines.length) return;
  heading(flow, part.title || HEADINGS.tasks, part.note, entryHeight(flow, lines[0]));
  for (const { task, ...line } of lines) {
    entry(flow, line);
    for (const [role, label] of [["before", "Before the work"], ["done", "Finished work"]]) {
      const shown = cells(task.photos.filter((photo) => photo.role === role).map((photo) => photo.id), part.marked);
      if (!shown.length) continue;
      flow.need(lineHeight(9) + 2 + stripHeight(flow, INDENT));
      write(flow, [label], { x: flow.left + INDENT, size: 9, color: COLORS.soft });
      flow.y += 2;
      strip(flow, shown, INDENT);
    }
    flow.y += 4;
  }
}

const LAY = { photos: photosPart, compare: comparePart, checklist: checklistPart, tasks: tasksPart, text: (flow, part) => { if (part.title || part.note) heading(flow, part.title, part.note, 0); } };

// `fonts` measures text the way it will be printed. `pictures` in the answer
// lists each photo once, at the largest size it is printed.
export function layOut({ report, parts, fonts, logo = null, made = new Date() }) {
  const flow = makeFlow(report.look.orientation, fonts);
  if (/^#[0-9a-f]{6}$/i.test(parts.company.accent || "")) flow.accent = parts.company.accent;
  const cells = (ids, marked) => ids.filter((id) => parts.photos[id]).map((id) => makeCell(parts.photos[id], marked, report.look));
  cover(flow, { report, parts, logo, made });
  for (const part of report.sections) LAY[part.kind](flow, part, { look: report.look, parts, cells });
  frame(flow, { report, parts });
  return { pages: flow.pages, paper: flow.paper, pictures: flow.pictures };
}