// What can go into a report, how its parts are named, and what new ones start as.
import { ClipboardCheck, Columns2, Images, ListChecks, Type } from "lucide-react";
import { HEADINGS } from "./layout/headings";

export const MOST_PARTS = 40;
export const MOST_PHOTOS = 200;

export const PARTS = {
  photos: { label: "Photos", icon: Images, heading: "Heading (optional)", start: { photos: [] } },
  compare: { label: "Before and after", icon: Columns2, heading: HEADINGS.compare, start: { photos: [] } },
  checklist: { label: "Checklist", icon: ListChecks, heading: "Same as the checklist", start: { checklist_id: "", show: "all", skip: [], with_photos: true, marked: true } },
  tasks: { label: "Tasks with proof", icon: ClipboardCheck, heading: HEADINGS.tasks, start: { task_ids: [], marked: true } },
  text: { label: "Text", icon: Type, heading: "Heading (optional)", start: {} },
};

export const newPart = (kind, values) => ({ id: crypto.randomUUID(), kind, title: "", note: "", ...PARTS[kind].start, ...values });
export const photosOf = (ids) => ids.map((id) => ({ id, marked: true, caption: "" }));
export const hasContent = ({ title, note, photos, checklist_id, task_ids }) => Boolean(title || note || photos?.length || checklist_id || task_ids?.length);

// `assets` holds the photos by id. A `way` of -1 puts the newest first.
export const byDate = (photos, assets, way = 1) => {
  const at = ({ id }) => String(assets.get(id)?.captured_at || "");
  return [...photos].sort((a, b) => way * at(a).localeCompare(at(b)));
};