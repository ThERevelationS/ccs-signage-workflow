import { Link } from "react-router-dom";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import TaskStatus from "./TaskStatus";
import { OFFICE, taskFacts } from "./taskModel";

// `state` arrives a moment after the window opens; until then the task's own
// words are enough to know the right one was opened.
export default function TaskHeading({ task, state, onLeave }) {
  return (
    <DialogHeader className="shrink-0 space-y-1.5 border-b px-5 pb-4 pr-12 pt-5 text-left">
      <DialogTitle className="text-lg leading-snug">{state?.task.text || task.text || "Task"}</DialogTitle>
      <DialogDescription asChild>
        <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
          {state && <TaskStatus task={state.task} className="font-medium text-foreground" />}
          {state && taskFacts(state.task).map((fact) => <span key={fact}>{fact}</span>)}
          {state?.job && <Link to={`/JobWorkspace?wo=${encodeURIComponent(state.job.id)}`} onClick={onLeave} className="text-violet-700 underline underline-offset-2 dark:text-violet-300">{state.job.client_name}</Link>}
          {task.work_order_id === OFFICE && <span>Office task</span>}
        </div>
      </DialogDescription>
    </DialogHeader>
  );
}