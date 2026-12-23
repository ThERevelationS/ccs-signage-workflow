import { Camera, CircleAlert } from "lucide-react";
import { useAuth } from "@/components/auth/EmailGate";
import { cn } from "@/lib/utils";
import { openTask } from "./openTask";
import { useTaskMark } from "./useTaskMark";

// The way into a task's photos from any board or list. The area that reacts to
// a finger is larger than the button, so busy rows stay compact.
export default function TaskPhotosButton({ task, className }) {
  const { currentUser } = useAuth();
  const { photos, lines, overridden } = useTaskMark(task);
  if (!currentUser) return null;
  const missing = overridden ? [] : lines.filter((line) => !line.met);
  const Icon = missing.length ? CircleAlert : Camera;
  const label = [
    photos ? `${photos} ${photos === 1 ? "photo" : "photos"}` : "Photos for this task",
    missing.length ? `Still needs: ${missing.map((line) => line.label).join(", ")}` : "",
  ].filter(Boolean).join(". ");
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(event) => { event.stopPropagation(); openTask(task); }}
      className={cn(
        "relative inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-0.5 rounded px-0.5 text-[11px] font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-violet-500 max-md:after:absolute max-md:after:-inset-2.5",
        missing.length ? "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200" : photos ? "text-violet-700 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-950" : "text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {photos > 0 && photos}
    </button>
  );
}