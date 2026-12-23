import { useState } from "react";
import { Ellipsis, Plus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/use-toast";
import { errorText } from "../mediaClient";
import TaskStatus from "../tasks/TaskStatus";
import { openTask } from "../tasks/openTask";
import { attachPhotos, detachPhotos } from "../tasks/taskActions";
import { roleOf, taskFacts, taskKey } from "../tasks/taskModel";
import { DARK_ITEM, DARK_MENU } from "../ui";

// The tasks this photo is on, and changing that.
export default function DetailTasks({ asset, tasks, onAttach, onPlace }) {
  const [busy, setBusy] = useState(false);
  const locked = asset.status === "deleted";
  const change = async (work) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast({ variant: "destructive", title: "The task wasn't changed", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Tasks" className="mt-4 border-t border-neutral-800 pt-2">
      <div className="flex min-h-10 items-center justify-between">
        <h3 className="font-semibold">Tasks</h3>
        {!locked && <button type="button" onClick={onAttach} className="-mr-2 inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-neutral-200 outline-none hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-violet-400"><Plus className="h-4 w-4" aria-hidden="true" />Add</button>}
      </div>
      <ul className={busy ? "opacity-60" : undefined}>
        {tasks.map((task) => (
          <li key={taskKey(task)} className="-mx-2 flex items-start">
            <button type="button" onClick={() => openTask(task)} className="flex min-h-11 min-w-0 flex-1 items-start gap-2.5 rounded-lg px-2 py-2 text-left outline-none hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-violet-400">
              <TaskStatus task={task} iconOnly className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className={`block break-words ${task.completed ? "text-neutral-400 line-through" : ""}`}>{task.text}</span>
                <span className="block text-xs text-neutral-400">{[task.number && `Pin ${task.number}`, roleOf(task.role)?.label, ...taskFacts(task)].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            {!locked && (
              <DropdownMenu>
                <DropdownMenuTrigger disabled={busy} aria-label={`Change ${task.text}`} className="grid h-11 w-10 shrink-0 place-items-center rounded-lg text-neutral-400 outline-none hover:bg-neutral-800 hover:text-neutral-50 focus-visible:ring-2 focus-visible:ring-violet-400"><Ellipsis className="h-5 w-5" aria-hidden="true" /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={DARK_MENU}>
                  {asset.kind === "photo" && <DropdownMenuItem className={DARK_ITEM} onSelect={() => onPlace(task)}>{task.pin ? "Move its pin" : "Pin it on the photo"}</DropdownMenuItem>}
                  {task.pin && <DropdownMenuItem className={DARK_ITEM} onSelect={() => change(() => attachPhotos(task, [asset.id], { pin: null }))}>Remove its pin</DropdownMenuItem>}
                  <DropdownMenuItem className={DARK_ITEM} onSelect={() => change(() => detachPhotos(task, [asset.id]))}>Take the photo off this task</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}