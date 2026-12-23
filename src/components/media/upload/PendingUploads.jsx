import { CloudOff, Film, Image as ImageIcon, Loader2, TriangleAlert } from "lucide-react";
import { sameTask } from "../tasks/taskModel";
import { isFinished, uploadStatus, useUploads } from "./useUploads";

const ICONS = { failed: TriangleAlert, offline: CloudOff, storage: CloudOff };

// Photos on their way in, shown in the gallery or on the task they're headed for.
export default function PendingUploads({ jobId, task }) {
  const headedHere = (item) => (task ? Boolean(item.task) && sameTask(item.task, task) : !jobId || item.jobId === jobId);
  const waiting = useUploads().filter((item) => !isFinished(item) && headedHere(item));
  if (!waiting.length) return null;
  return (
    <ul aria-label="Photos being added" className="flex gap-2 overflow-x-auto rounded-xl border bg-background p-2">
      {waiting.slice(0, 40).map((item) => {
        const Icon = ICONS[item.status] || Loader2;
        const Blank = item.kind === "video" ? Film : ImageIcon;
        return (
          <li key={item.id} title={item.error || item.name} className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-800">
            {item.thumbUrl ? <img src={item.thumbUrl} alt="" className="h-full w-full object-cover opacity-60" /> : <Blank className="absolute left-1/2 top-3 h-6 w-6 -translate-x-1/2 text-slate-400" aria-hidden="true" />}
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/70 px-1.5 py-1 text-[11px] leading-tight text-white">
              <Icon className={`h-3 w-3 shrink-0 ${Icon === Loader2 ? "animate-spin" : ""}`} aria-hidden="true" />
              <span className="truncate">{uploadStatus(item)}</span>
            </span>
          </li>
        );
      })}
      {waiting.length > 40 && <li className="grid h-20 w-20 shrink-0 place-items-center text-sm text-muted-foreground">+{waiting.length - 40}</li>}
    </ul>
  );
}