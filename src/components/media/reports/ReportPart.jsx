import { useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import RowTools from "../templates/RowTools";
import PartChecklist from "./PartChecklist";
import PartPhotos from "./PartPhotos";
import PartTasks from "./PartTasks";
import { PARTS } from "./reportModel";

export default function ReportPart({ part, place, state, assets, onEdit, onMove, onRemove, onPick }) {
  const { label, icon: Icon, heading } = PARTS[part.kind];
  const onChange = useCallback((values) => onEdit(part.id, values), [onEdit, part.id]);
  const isText = part.kind === "text";
  return (
    <li className="space-y-3 rounded-xl border bg-background p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 text-sm font-semibold">{label}</h3>
        <RowTools name={`${label}, part ${place + 1}`} onMove={(by) => onMove(place, by)} onRemove={() => onRemove(part.id)} />
      </div>
      <Input className="h-11" value={part.title} maxLength={120} placeholder={heading} aria-label={`Heading of ${label}`} onChange={(event) => onChange({ title: event.target.value })} />
      <Textarea rows={isText ? 6 : 2} value={part.note} maxLength={4000} placeholder={isText ? "Write something" : "Note (optional)"} aria-label={isText ? "Text" : `Note for ${label}`} onChange={(event) => onChange({ note: event.target.value })} />
      {part.photos && <PartPhotos part={part} assets={assets} onChange={onChange} onPick={() => onPick(part.id)} />}
      {part.kind === "checklist" && <PartChecklist part={part} checklists={state.checklists} onChange={onChange} />}
      {part.kind === "tasks" && <PartTasks part={part} tasks={state.tasks} onChange={onChange} />}
    </li>
  );
}