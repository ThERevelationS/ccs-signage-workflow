import { ClipboardList, ListChecks, Play, StickyNote } from "lucide-react";
import { format } from "date-fns";
import { openChecklist } from "../checklists/openChecklist";
import { STAGES } from "../gallery/galleryModel";
import MediaThumb from "../MediaThumb";

const ICONS = { checklist: ListChecks, task: ClipboardList, note: StickyNote };
const stageName = (value) => STAGES.find((stage) => stage.value === value)?.label;
const ROW = "flex w-full items-start gap-3 p-3 text-left text-sm";
const PRESSED = "outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-500";

export default function TimelineEntry({ entry, onOpen }) {
  const { photo } = entry;
  const Icon = ICONS[entry.kind];
  const about = [format(new Date(entry.at), "h:mm a"), entry.by, stageName(entry.stage)].filter(Boolean).join(" · ");
  const inside = (
    <>
      {photo ? (
        <span className="relative block h-20 w-28 shrink-0 overflow-hidden rounded-md"><MediaThumb asset={photo} />{photo.kind === "video" && <Play className="absolute bottom-1.5 right-1.5 h-4 w-4 fill-white text-white drop-shadow" aria-hidden="true" />}</span>
      ) : <Icon className="mt-0.5 h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{photo ? photo.description || (photo.kind === "video" ? "Video" : "Photo") : entry.title}</span>
        {!photo && entry.text && <span className="block whitespace-pre-line break-words">{entry.text}</span>}
        {photo?.tags.length > 0 && <span className="block text-xs">{photo.tags.join(", ")}</span>}
        <span className="mt-0.5 block text-xs text-muted-foreground">{about}</span>
      </span>
    </>
  );
  const open = photo ? () => onOpen(photo.id) : entry.checklist_id ? () => openChecklist(entry.checklist_id) : null;
  return <li>{open ? <button type="button" onClick={open} className={`${ROW} ${PRESSED}`}>{inside}</button> : <div className={ROW}>{inside}</div>}</li>;
}