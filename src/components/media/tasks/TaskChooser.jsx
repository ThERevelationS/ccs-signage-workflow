import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { errorText, mediaCall } from "../mediaClient";
import TaskStatus from "./TaskStatus";
import { taskFacts } from "./taskModel";

const SEARCH_FROM = 8;

// Every task the job already has, with the finished ones last.
export default function TaskChooser({ jobId, busy, onPick }) {
  const { data, error, refetch } = useQuery({ queryKey: ["media", "jobTasks", jobId], queryFn: () => mediaCall("job_tasks", { work_order_id: jobId }), staleTime: 0 });
  const [search, setSearch] = useState("");
  const all = data?.tasks || [];
  const tasks = all.filter((task) => task.text.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => Number(a.completed) - Number(b.completed));

  if (!data) {
    return (
      <div className="grid min-h-32 place-items-center text-center text-sm" role="status">
        {error ? <p>{errorText(error)} <button type="button" onClick={() => refetch()} className="font-medium underline">Try again</button></p> : <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading tasks" />}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {all.length > SEARCH_FROM && <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a task" aria-label="Find a task" className="h-10" />}
      <ul className="max-h-[40vh] divide-y overflow-y-auto rounded-lg border" aria-label="Tasks on this job">
        {tasks.map((task) => (
          <li key={task.task_id || `${task.timestamp} ${task.text}`}>
            <button type="button" disabled={busy} onClick={() => onPick(task)} className="flex min-h-12 w-full items-start gap-3 px-3 py-2.5 text-left outline-none hover:bg-accent focus-visible:bg-accent disabled:opacity-50">
              <TaskStatus task={task} iconOnly className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className={`block break-words text-sm ${task.completed ? "text-muted-foreground line-through" : "font-medium"}`}>{task.text}</span>
                {taskFacts(task).length > 0 && <span className="block text-xs text-muted-foreground">{taskFacts(task).join(" · ")}</span>}
              </span>
            </button>
          </li>
        ))}
        {!tasks.length && <li className="p-6 text-center text-sm text-muted-foreground">{all.length ? "No task matches that." : "This job has no tasks yet."}</li>}
      </ul>
    </div>
  );
}