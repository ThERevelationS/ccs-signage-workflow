import { Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { lazyPage } from "@/lib/lazyPage";
import { cn } from "@/lib/utils";
import { errorText, mediaCall } from "../mediaClient";
import { ABOVE, SHEET } from "../ui";
import AddPhotos from "../upload/AddPhotos";
import PendingUploads from "../upload/PendingUploads";
import PickPhotos from "./PickPhotos";
import TaskFooter from "./TaskFooter";
import TaskHeading from "./TaskHeading";
import TaskNeeds from "./TaskNeeds";
import TaskNeedsForm from "./TaskNeedsForm";
import TaskPhotoGroup from "./TaskPhotoGroup";
import { finishTask } from "./taskActions";
import { taskStateKey } from "./taskCache";
import { ROLES } from "./taskModel";

const PhotoViewer = lazyPage(() => import("../viewer/PhotoViewer"));
const NO_MORE = { available: false, loading: false, failed: false, load: () => {} };
const ONLY_NEW = "Use the camera here. Photos taken earlier don't count as proof for this task.";

// One task and its photos. Adding a photo or opening one takes this window's
// place, so a phone only ever shows one thing at a time.
export default function TaskPanel({ task: asked, notice, onClose }) {
  const client = useQueryClient();
  const [task, setTask] = useState(asked);
  const [screen, setScreen] = useState({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: state, error, refetch } = useQuery({ queryKey: taskStateKey(task), queryFn: () => mediaCall("task_open", { task }), staleTime: 0 });

  // Carries on under the task's new id once it has been given one.
  useEffect(() => {
    if (!state || state.task.task_id === task.task_id) return;
    const known = { ...task, task_id: state.task.task_id };
    client.setQueryData(taskStateKey(known), state);
    setTask(known);
  }, [client, state, task]);

  const back = () => setScreen({});
  const finish = async () => {
    const finishing = !state.task.completed;
    setBusy(true);
    setProblem("");
    try {
      await finishTask({ ...task, text: state.task.text }, finishing);
      if (!finishing) return;
      toast({ title: "Task done", description: state.task.text });
      onClose();
    } catch (failure) {
      setProblem(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  if (state && screen.photo) return <Suspense fallback={null}><PhotoViewer id={screen.photo} items={state.photos} total={state.photos.length} more={NO_MORE} onShow={(photo) => setScreen({ photo })} onClose={back} /></Suspense>;
  if (state && screen.pick) return <PickPhotos task={task} role={screen.pick} job={screen.job} taken={state.photos} onClose={back} />;
  if (state && screen.add) {
    return (
      <AddPhotos
        job={state.job} task={{ ...task, role: screen.add }} tags={screen.add === "reference" ? [] : state.rules?.tags} note={state.rules?.fresh && screen.add === "done" ? ONLY_NEW : ""}
        onExisting={(job) => setScreen({ pick: screen.add, job })} onClose={back}
      />
    );
  }

  const locked = Boolean(state?.task.completed && state.lines.length && !state.can.override);
  const group = (role) => (
    <TaskPhotoGroup
      key={role.value} task={task} role={role} photos={state.photos.filter((photo) => photo.role === role.value)} locked={locked}
      prompt={role.value === "done" && !state.task.completed} onAdd={() => setScreen({ add: role.value })} onOpen={(photo) => setScreen({ photo })}
    />
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }} className={cn(SHEET, ABOVE, "flex max-w-2xl flex-col gap-0 overflow-hidden p-0")}>
        <TaskHeading task={task} state={state} onLeave={onClose} />
        <div className="min-h-40 flex-1 space-y-5 overflow-y-auto p-5">
          {notice && !state?.met && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">{notice}</p>}
          {problem && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200">{problem}</p>}
          {!state && !error && <Loader2 className="mx-auto h-7 w-7 animate-spin text-muted-foreground" aria-label="Opening the task" />}
          {!state && error && <div className="text-center text-sm"><p role="alert">{errorText(error)}</p><Button variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button></div>}
          {state && screen.needs && <TaskNeedsForm task={task} rules={state.rules} onClose={back} />}
          {state && !screen.needs && (
            <>
              <TaskNeeds task={task} state={state} onEdit={() => setScreen({ needs: true })} />
              <PendingUploads task={task} />
              <div className="grid gap-5 sm:grid-cols-2">{ROLES.slice(0, 2).map(group)}</div>
              {group(ROLES[2])}
            </>
          )}
        </div>
        {state && !screen.needs && <TaskFooter state={state} busy={busy} onAsk={() => setScreen({ needs: true })} onFinish={finish} />}
      </DialogContent>
    </Dialog>
  );
}