// A checklist in a report: how far along it is, then its items by section with
// the answers, who gave them and when, and the photos attached.
import { format } from "date-fns";
import { answerText, evaluate, holdsMedia } from "@/lib/checklistModel";
import { entry, entryHeight } from "./entry";
import { COLORS, heading, lineHeight, paragraph, write } from "./flow";

const MEDIA = { photo: "photo", video: "video", media: "photo or video" };
const moment = (at) => (at ? format(new Date(at), "MMM d, yyyy, h:mm a") : "");
const day = (value) => format(new Date(`${value}T12:00:00`), "MMM d, yyyy");

const SHOWN = {
  all: { has: () => true, none: "Nothing on this checklist applies to this job." },
  done: { has: (standing) => standing.done, none: "Nothing on this checklist is done yet." },
  open: { has: (standing) => !standing.done && !standing.removed, none: "Everything on this checklist is done." },
};

function resultOf(item, { na, have, want, done, required, removed }, answer) {
  if (na) return "Doesn't apply";
  if (removed) return "Taken off the job";
  if (done && item.kind === "check") return "";
  if (done && item.kind === "task") return "Done";
  if (done && !holdsMedia(item)) return answerText(item, answer);
  const optional = required || done ? "" : ", optional";
  if (holdsMedia(item)) return `${done ? have : `${have} of ${want}`} ${MEDIA[item.kind]}${(done ? have : want) === 1 ? "" : "s"}${optional}`;
  return `${{ check: "Not checked", task: "Not done yet" }[item.kind] || "Not answered"}${optional}`;
}

// The sections that are in play and were asked for, each with its lines.
function linesOf(list, view, part, { look, cells }) {
  const besideOf = (item) => {
    const task = list.tasks[item.id];
    if (item.kind === "task") return [look.names && task?.assigned_to?.join(", "), look.dates && task?.due_date && !task.completed && `Due ${day(task.due_date)}`].filter(Boolean).join(" · ");
    const { by_name, at } = list.answers[item.id] || {};
    return [look.names && by_name, look.dates && moment(at)].filter(Boolean).join(" · ");
  };
  return list.definition.sections.filter(({ id }) => view.sections[id].active && !part.skip.includes(id)).map(({ id, title, items }) => ({
    ...view.sections[id],
    title: title || "Checklist",
    lines: items.filter((item) => item.kind !== "note" && view.items[item.id].active && SHOWN[part.show].has(view.items[item.id])).map((item) => {
      const standing = view.items[item.id];
      return {
        state: standing.na ? "na" : standing.done ? "done" : "open", title: item.title, beside: besideOf(item), text: resultOf(item, standing, list.answers[item.id]),
        cells: part.with_photos ? cells(list.photos[item.id] || [], part.marked) : [],
      };
    }),
  })).filter(({ lines }) => lines.length);
}

const TITLE = 6 + lineHeight(11) + 7;

export function checklistPart(flow, part, tools) {
  const { look, parts } = tools;
  const list = parts.checklists[part.checklist_id];
  if (!list) return;
  const view = evaluate(list.definition, list.answers, { photos: Object.fromEntries(Object.entries(list.photos).map(([item, ids]) => [item, ids.length])), tasks: list.tasks });
  const sections = linesOf(list, view, part, tools);

  heading(flow, part.title || list.title, part.note, lineHeight(10) * 2 + 12 + TITLE + entryHeight(flow, sections[0]?.lines[0]));
  const finished = [look.names && list.finished_by_name && `by ${list.finished_by_name}`, look.dates && list.finished_at && `on ${moment(list.finished_at)}`].filter(Boolean).join(" ");
  write(flow, [list.status === "done" ? `Finished ${finished}`.trim() : "Not finished yet"]);
  if (view.total) {
    write(flow, [`${view.done} of ${view.total} required ${view.total === 1 ? "item" : "items"} done, ${view.percent}%`]);
    flow.put({ kind: "box", x: flow.left, y: flow.y + 3, width: flow.width, height: 5, fill: COLORS.matte });
    if (view.done) flow.put({ kind: "box", x: flow.left, y: flow.y + 3, width: (flow.width * view.done) / view.total, height: 5, fill: flow.accent });
    flow.y += 12;
  }
  if (!sections.length) paragraph(flow, SHOWN[part.show].none, { color: COLORS.soft });

  for (const { title, done, total, lines } of sections) {
    flow.need(TITLE + entryHeight(flow, lines[0]));
    flow.y += 6;
    const top = flow.y;
    if (total) write(flow, [`${done} of ${total}`], { size: 9, color: COLORS.soft, right: true });
    flow.y = top;
    write(flow, [title], { size: 11, bold: true });
    flow.put({ kind: "line", x1: flow.left, y1: flow.y + 1, x2: flow.left + flow.width, y2: flow.y + 1, color: COLORS.line });
    flow.y += 7;
    lines.forEach((line) => entry(flow, line));
  }
}