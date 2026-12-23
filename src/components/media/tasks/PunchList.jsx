import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListTodo, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { errorText, mediaCall } from "../mediaClient";
import Choice from "./Choice";
import PunchRow from "./PunchRow";
import { punchListKey } from "./taskCache";
import { isOverdue, taskKey } from "./taskModel";

const SHOW = [
  { value: "open", label: "To do", has: (task) => !task.completed, none: "Nothing left to do" },
  { value: "overdue", label: "Overdue", has: isOverdue, none: "Nothing is overdue" },
  { value: "blocked", label: "Blocked", has: (task) => task.blocked && !task.completed, none: "Nothing is blocked" },
  { value: "done", label: "Done", has: (task) => task.completed, none: "Nothing is done yet" },
];
const PAGE = 40;
const soonestFirst = (a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999") || b.timestamp.localeCompare(a.timestamp);

// Every task with photos or proof to collect: one job's, or all open jobs'.
export default function PunchList({ jobId }) {
  const { data, error, refetch } = useQuery({ queryKey: punchListKey(jobId), queryFn: () => mediaCall("punch_list", jobId ? { work_order_id: jobId } : {}) });
  const [show, setShow] = useState("open");
  const [room, setRoom] = useState(PAGE);
  const options = useMemo(() => SHOW.map((option) => ({ ...option, tasks: (data?.tasks || []).filter(option.has).sort(soonestFirst) })), [data]);
  const chosen = options.find((option) => option.value === show);

  if (!data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Tasks couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  if (!data.tasks.length) return <GalleryNotice icon={ListTodo} title="No tasks with photos yet" text="Open a photo and choose Tasks to pin what needs fixing, or add photos to a task from any board." />;
  return (
    <div className="space-y-2">
      <Choice label="Which tasks" className="max-w-xl" options={options.map(({ value, label, tasks }) => ({ value, label, count: tasks.length }))} value={show} onChange={(next) => { setShow(next); setRoom(PAGE); }} />
      {chosen.tasks.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-background p-1">
          {chosen.tasks.slice(0, room).map((task) => <PunchRow key={taskKey(task)} task={task} covers={data.covers} showJob={!jobId} />)}
        </ul>
      ) : <GalleryNotice icon={ListTodo} title={chosen.none} />}
      {chosen.tasks.length > room && <Button variant="outline" className="h-11 w-full" onClick={() => setRoom(room + PAGE)}>Show more</Button>}
      {data.more && <p className="text-center text-sm text-muted-foreground">These are from the 100 jobs that changed most recently. Open a job to see all of its tasks.</p>}
    </div>
  );
}