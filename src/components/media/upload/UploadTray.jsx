import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronDown, ChevronUp, CloudOff, Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useAuth } from "@/components/auth/EmailGate";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { photoAdded } from "../mediaCache";
import { jobChanged } from "../tasks/jobChanges";
import { taskChanged } from "../tasks/taskCache";
import { useMediaSetup } from "../useMediaSetup";
import { clearFinished, onPhotoAdded, removeUpload, restoreUploads, retryUploads } from "./uploadManager";
import { isFinished, uploadStatus, useUploads } from "./useUploads";

const count = (number) => `${number} ${number === 1 ? "photo" : "photos"}`;

function summarize(items) {
  const having = (status) => items.filter((item) => item.status === status);
  const finished = items.filter(isFinished).length;
  const [storage, offline, failed] = ["storage", "offline", "failed"].map((status) => having(status).length);
  const moving = items.length - finished - storage - offline - failed;
  if (moving) return { icon: Loader2, spin: true, text: `Adding ${count(moving)}`, moving };
  if (storage) return { icon: CloudOff, text: `${count(storage)} waiting for storage`, note: having("storage")[0].error, storage: true, retry: true };
  if (offline) return { icon: CloudOff, text: `${count(offline)} waiting for a connection`, note: "They're saved on this device and will upload by themselves." };
  if (failed) return { icon: TriangleAlert, text: `${count(failed)} didn't upload`, retry: items.some((item) => item.status === "failed" && !item.refused) };
  return { icon: CheckCircle2, text: `${count(finished)} added`, finished: true };
}

function arrived({ asset, duplicate, task, problem }) {
  if (!duplicate) photoAdded(asset);
  if (problem) {
    toast({ variant: "destructive", title: "The photo is saved, but it isn't on the task", description: problem });
  } else if (task) {
    if (duplicate) taskChanged(task, { photos: [asset.id] });
    // The task was given an id for its first photo, so its job changed too.
    if (!task.task_id) jobChanged(task.work_order_id);
  }
}

// The one place that shows every upload, on whatever page someone is on.
export default function UploadTray() {
  const { currentUser } = useAuth();
  const { can } = useMediaSetup();
  const items = useUploads();
  const [open, setOpen] = useState(false);
  const state = summarize(items);
  const share = items.reduce((sum, item) => sum + (isFinished(item) ? 100 : item.progress || 0), 0) / (items.length || 1);

  useEffect(() => onPhotoAdded(arrived), []);
  useEffect(() => { restoreUploads(currentUser?.email); }, [currentUser?.email]);
  useEffect(() => {
    if (!state.finished || !items.length) return undefined;
    const timer = setTimeout(() => { clearFinished(); setOpen(false); }, 5000);
    return () => clearTimeout(timer);
  }, [state.finished, items.length]);

  if (!items.length) return null;
  return (
    <section aria-label="Photo uploads" className="fixed bottom-3 left-1/2 z-40 w-[min(400px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-xl border bg-background shadow-xl max-md:bottom-[calc(76px+env(safe-area-inset-bottom))]">
      {open && (
        <ul className="max-h-72 divide-y overflow-y-auto border-b">
          {items.slice(0, 200).map((item) => (
            <li key={item.id} className="flex items-center gap-2.5 px-3 py-2">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">{item.thumbUrl && <img src={item.thumbUrl} alt="" className="h-full w-full object-cover" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.name}</span>
                <span className={`block text-xs ${item.status === "failed" ? "text-red-700 dark:text-red-400" : "truncate text-muted-foreground"}`}>{item.status === "failed" ? item.error : `${uploadStatus(item)} · ${item.jobName}`}</span>
              </span>
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => removeUpload(item.id)} aria-label={isFinished(item) ? `Dismiss ${item.name}` : `Cancel ${item.name}`}><X /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex min-h-12 items-center gap-2.5 px-3 py-1.5" role="status">
        <state.icon className={`h-5 w-5 shrink-0 ${state.spin ? "animate-spin text-violet-600" : state.finished ? "text-emerald-600" : "text-amber-600"}`} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm font-medium">
          {state.text}
          {state.note && <span className="block text-xs font-normal text-muted-foreground">{state.note}</span>}
          {state.storage && <span className="block text-xs font-normal text-muted-foreground">They&apos;re saved on this device. {can.manage_storage ? <Link to="/AdminSettings?tab=photos" className="font-medium text-violet-700 underline dark:text-violet-300">Choose other storage</Link> : "They'll upload once storage is available."}</span>}
        </span>
        {state.retry && <Button variant="outline" size="sm" onClick={retryUploads}><RotateCcw />Retry</Button>}
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Hide upload list" : "Show upload list"}>{open ? <ChevronDown /> : <ChevronUp />}</Button>
      </div>
      {state.moving > 0 && <div className="h-1 bg-violet-100 dark:bg-violet-950"><div className="h-full bg-violet-600 transition-[width] duration-300" style={{ width: `${share}%` }} /></div>}
    </section>
  );
}