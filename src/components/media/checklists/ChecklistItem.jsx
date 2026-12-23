import { useId } from "react";
import { Check, ChevronRight, CircleAlert, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import MediaThumb from "../MediaThumb";
import { openTask } from "../tasks/openTask";
import TaskStatus from "../tasks/TaskStatus";
import ItemPhotos from "./ItemPhotos";
import { ButtonsAnswer, ChoiceAnswer, RatingAnswer, WhenAnswer } from "./PickedAnswer";
import TypedAnswer from "./TypedAnswer";
import { holdsMedia } from "./model";

const FIELDS = { yes_no: ButtonsAnswer, choices: ButtonsAnswer, choice: ChoiceAnswer, rating: RatingAnswer, date: WhenAnswer, time: WhenAnswer };

function CheckAnswer({ value, disabled, labelId, onChange }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={value === true} aria-labelledby={labelId} disabled={disabled} onClick={() => onChange(value ? null : true)}
      className={cn("grid h-11 w-11 place-items-center rounded-lg border-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-500", value ? "border-violet-600 bg-violet-600 text-white" : "hover:border-violet-400")}
    >
      {value && <Check className="h-6 w-6" aria-hidden="true" />}
    </button>
  );
}

function AddedTask({ task }) {
  if (!task) return <p className="text-sm text-muted-foreground">This is added to the job as a task.</p>;
  if (task.removed) return <p className="text-sm text-muted-foreground">This task was taken off the job.</p>;
  return (
    <button type="button" onClick={() => openTask(task)} className="flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
      <TaskStatus task={task} className="font-medium" />
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{task.assigned_to.join(", ") || "Nobody assigned"}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

export default function ChecklistItem({ item, state, standing, answer, waiting, disabled, onSave, onRetry, onAdd, onOpen }) {
  const labelId = useId();
  const photos = state.photos[item.id] || [];
  const examples = (item.examples || []).map((id) => state.examples[id]).filter(Boolean);
  const off = disabled || standing.na;
  const change = (value) => onSave(value === null ? null : { value });
  const Field = FIELDS[item.kind] || TypedAnswer;

  let body;
  if (item.kind === "note") body = null;
  else if (item.kind === "task") body = <AddedTask task={state.tasks[item.id]} />;
  else if (holdsMedia(item)) body = <ItemPhotos item={item} photos={photos} standing={standing} checklistId={state.checklist.id} disabled={off} onAdd={onAdd} onOpen={(id) => onOpen(id, photos)} />;
  else if (item.kind === "check") body = <CheckAnswer value={answer?.value} disabled={off} labelId={labelId} onChange={change} />;
  else body = <Field item={item} value={answer?.value} disabled={off} labelId={labelId} onChange={change} />;

  return (
    <li className={cn("space-y-2.5 py-4", item.kind === "check" && "flex items-start gap-3 space-y-0")}>
      {item.kind === "check" && body}
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="min-w-0 flex-1">
          <p id={labelId} className="text-sm font-medium">{item.title}{standing.required && !standing.done && <span className="ml-1.5 text-xs font-normal text-amber-800 dark:text-amber-300">Required</span>}</p>
          {item.help && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{item.help}</p>}
          {answer?.by_name && <p className="mt-0.5 text-xs text-muted-foreground">{answer.by_name}</p>}
        </div>
        {item.na && !disabled && (
          <Button variant={standing.na ? "secondary" : "ghost"} size="sm" className="h-9 shrink-0" aria-pressed={standing.na} onClick={() => onSave(standing.na ? (answer?.value === undefined ? null : { value: answer.value }) : { value: answer?.value, na: true })}>Doesn&apos;t apply</Button>
        )}
        {waiting && !waiting.error && <Loader2 className="mt-1 h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Saving" />}
      </div>
      {examples.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">Example
          {examples.map((photo) => <button key={photo.id} type="button" onClick={() => onOpen(photo.id, examples)} aria-label="Open example photo" className="h-14 w-14 overflow-hidden rounded-md"><MediaThumb asset={photo} /></button>)}
        </div>
      )}
      {item.kind !== "check" && body}
      {waiting?.error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-400"><CircleAlert className="h-4 w-4" aria-hidden="true" />{waiting.error}<Button variant="outline" size="sm" onClick={onRetry}>Try again</Button></p>}
    </li>
  );
}