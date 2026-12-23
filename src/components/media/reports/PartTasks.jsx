import { Checkbox } from "@/components/ui/checkbox";
import Toggle from "./Toggle";

// Tasks on the job that have photos or need proof. They print in job order.
export default function PartTasks({ part, tasks, onChange }) {
  const flip = (id, on) => onChange(({ task_ids }) => ({ task_ids: tasks.map((task) => task.task_id).filter((one) => (one === id ? on : task_ids.includes(one))) }));
  return (
    <div>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
        {tasks.map(({ task_id, text, completed, photos }) => (
          <li key={task_id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent">
              <Checkbox checked={part.task_ids.includes(task_id)} onCheckedChange={(on) => flip(task_id, on === true)} />
              <span className="min-w-0 flex-1 break-words">{text}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{completed ? "Done" : "Not done yet"} · {photos} {photos === 1 ? "photo" : "photos"}</span>
            </label>
          </li>
        ))}
      </ul>
      <Toggle label="Show markup on their photos" checked={part.marked} onChange={(marked) => onChange({ marked })} />
    </div>
  );
}