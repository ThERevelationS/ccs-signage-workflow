import MediaThumb from "../MediaThumb";
import TaskStatus from "./TaskStatus";
import { openTask } from "./openTask";
import { taskFacts } from "./taskModel";

function Cover({ asset, label }) {
  if (!asset) return <span className="grid aspect-square w-16 place-items-center rounded-md border-2 border-dashed px-1 text-center text-[11px] leading-tight text-muted-foreground sm:w-20">No {label.toLowerCase()} photo</span>;
  return (
    <span className="relative block aspect-square w-16 overflow-hidden rounded-md sm:w-20">
      <MediaThumb asset={asset} />
      <span className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-center text-[11px] leading-tight text-white">{label}</span>
    </span>
  );
}

// The problem and the fix side by side, with what is still missing.
export default function PunchRow({ task, covers, showJob }) {
  const { before, done, lines, overridden } = task.mark;
  const missing = task.completed || overridden ? [] : lines.filter((line) => !line.met);
  return (
    <li>
      <button type="button" onClick={() => openTask(task)} className="flex w-full items-start gap-3 rounded-lg p-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
        <span className="flex shrink-0 gap-1"><Cover asset={covers[before]} label="Before" /><Cover asset={covers[done]} label="After" /></span>
        <span className="min-w-0 flex-1 space-y-0.5 text-sm">
          <TaskStatus task={task} className="text-xs font-medium" />
          <span className={`block break-words ${task.completed ? "text-muted-foreground line-through" : "font-medium"}`}>{task.text}</span>
          {taskFacts(task).length > 0 && <span className="block text-xs text-muted-foreground">{taskFacts(task).join(" · ")}</span>}
          {showJob && <span className="block truncate text-xs text-muted-foreground">{task.job ? [task.job.client_name, task.job.job_ref].filter(Boolean).join(" · ") : "Office task"}</span>}
          {missing.length > 0 && <span className="block text-xs text-amber-800 dark:text-amber-300">Still needs: {missing.length > 2 ? `${missing[0].label} and ${missing.length - 1} more` : missing.map((line) => line.label).join(", ")}</span>}
        </span>
      </button>
    </li>
  );
}