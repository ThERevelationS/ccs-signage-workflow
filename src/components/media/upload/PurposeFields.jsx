import { useState } from "react";
import { ClipboardPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PURPOSES } from "../capture/purposes";
import Choice from "../tasks/Choice";
import TaskChooser from "../tasks/TaskChooser";

const OPTIONS = [{ value: "", label: "Anything" }, ...PURPOSES.map(({ value, label }) => ({ value, label }))];

// What the photos are for, and the task they belong to, if there is one.
export default function PurposeFields({ jobId, purpose, task, onPurpose, onTask }) {
  const [choosing, setChoosing] = useState(false);
  return (
    <div className="space-y-2">
      <Choice label="What the photos show" options={OPTIONS} value={purpose} onChange={onPurpose} />
      {task ? (
        <p className="flex items-center gap-2 rounded-lg border py-1 pl-3 pr-1 text-sm"><ClipboardPlus className="h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{task.text}</span><Button variant="ghost" size="icon" className="h-10 w-10" onClick={() => onTask(null)} aria-label="Don't put them on this task"><X /></Button></p>
      ) : choosing ? <TaskChooser jobId={jobId} onPick={(picked) => { onTask(picked); setChoosing(false); }} /> : <Button variant="outline" className="h-10" onClick={() => setChoosing(true)}><ClipboardPlus />Put them on a task</Button>}
    </div>
  );
}