import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import TaskPhoto from "./TaskPhoto";

// `prompt` turns an empty group into one large button, for the photos the task
// is still waiting on.
export default function TaskPhotoGroup({ task, role, photos, locked, prompt, onAdd, onOpen }) {
  return (
    <section aria-label={role.label}>
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{role.label}{photos.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{photos.length}</span>}</h3>
        {(photos.length > 0 || !prompt) && <Button variant="ghost" size="sm" className="-mr-2 h-10" onClick={onAdd} aria-label={role.add}><Camera />Add</Button>}
      </div>
      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-1.5">
          {photos.map((photo) => <TaskPhoto key={photo.id} task={task} photo={photo} locked={locked} onOpen={() => onOpen(photo.id)} />)}
        </ul>
      )}
      {!photos.length && prompt && (
        <button type="button" onClick={onAdd} className="flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed p-3 text-center text-sm font-medium outline-none hover:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-500">
          <Camera className="h-6 w-6 text-violet-600" aria-hidden="true" />{role.add}
        </button>
      )}
    </section>
  );
}