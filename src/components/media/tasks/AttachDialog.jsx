import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { errorText } from "../mediaClient";
import { ABOVE, SHEET } from "../ui";
import Choice from "./Choice";
import NewTaskForm from "./NewTaskForm";
import TaskChooser from "./TaskChooser";
import { addTask, attachPhotos, saveNeeds } from "./taskActions";
import { ROLES } from "./taskModel";

const MODES = [{ value: "new", label: "New task" }, { value: "existing", label: "Existing task" }];

// Puts photos on a task: a new one, or one the job already has. With a `pin`,
// the task also marks that spot on the photo.
export default function AttachDialog({ ids, job, pin, text, onClose, onAttached }) {
  const { currentUser } = useAuth();
  const [mode, setMode] = useState("new");
  const [picked, setPicked] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });
  const [newId] = useState(() => `task_${crypto.randomUUID()}`);
  const created = useRef(null);
  const single = ids.length === 1;
  // A new task or a pin usually shows the problem; a task that was already
  // there usually gets a photo of the result.
  const role = picked || (mode === "new" || pin ? "before" : "done");

  const attach = async (findTask) => {
    setState({ busy: true, error: "" });
    try {
      const task = await attachPhotos(await findTask(), ids, { role, pin });
      toast({ title: pin ? "Task pinned" : single ? "The photo is on the task" : `${ids.length} photos are on the task`, description: task.text });
      onAttached?.(task);
      onClose();
    } catch (error) {
      setState({ busy: false, error: `${created.current ? "The task was added, but this step didn't finish. " : ""}${errorText(error)}` });
    }
  };
  // Trying again after a dropped connection carries on with the same task.
  const add = ({ proof, ...values }) => attach(async () => {
    created.current ||= await addTask(job.id, newId, { ...values, by: currentUser?.full_name || currentUser?.email || "Unknown" });
    if (proof) await saveNeeds(created.current, { rules: { photos: 1 } });
    return created.current;
  });

  const roles = (
    <div>
      <p className="mb-1.5 text-sm font-medium">{single ? "What the photo shows" : "What the photos show"}</p>
      <Choice label="What the photo shows" options={ROLES} value={role} onChange={setPicked} />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn(SHEET, ABOVE)} onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader className="text-left">
          <DialogTitle>{pin ? "Pin a task here" : single ? "Put this photo on a task" : `Put ${ids.length} photos on a task`}</DialogTitle>
          <DialogDescription>{job.client_name}</DialogDescription>
        </DialogHeader>
        <Choice label="Which task" options={MODES} value={mode} onChange={setMode} />
        {state.error && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200">{state.error}</p>}
        {mode === "new"
          ? <NewTaskForm text={text} busy={state.busy} onSave={add}>{roles}</NewTaskForm>
          : <>{roles}<TaskChooser jobId={job.id} busy={state.busy} onPick={(task) => attach(() => task)} /></>}
      </DialogContent>
    </Dialog>
  );
}