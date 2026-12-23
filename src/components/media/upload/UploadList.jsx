import { CheckCircle2, Clock3, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { removeUpload } from "./uploadManager";
import { isFinished, uploadStatus } from "./useUploads";

const GROUPS = [
  { title: "Didn't upload", icon: TriangleAlert, tone: "text-red-700 dark:text-red-400", has: (item) => item.status === "failed" },
  { title: "Pending", icon: Clock3, tone: "text-amber-800 dark:text-amber-300", has: (item) => item.status !== "failed" && !isFinished(item) },
  { title: "Added", icon: CheckCircle2, tone: "text-emerald-700 dark:text-emerald-400", has: isFinished },
];

function Row({ item }) {
  const failed = item.status === "failed";
  return (
    <li className="flex items-center gap-2.5 px-3 py-2">
      <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">{item.thumbUrl && <img src={item.thumbUrl} alt="" className="h-full w-full object-cover" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{item.name}</span>
        <span className={`block text-xs ${failed ? "text-red-700 dark:text-red-400" : "truncate text-muted-foreground"}`}>{failed ? item.error : `${uploadStatus(item)} · ${item.jobName}`}</span>
      </span>
      <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => removeUpload(item.id)} aria-label={isFinished(item) ? `Dismiss ${item.name}` : `Cancel ${item.name}`}><X /></Button>
    </li>
  );
}

// Problems first, then what is still on its way, then what is safely there.
export default function UploadList({ items }) {
  return (
    <div className="max-h-80 overflow-y-auto border-b">
      {GROUPS.map(({ title, icon: Icon, tone, has }) => {
        const mine = items.filter(has);
        if (!mine.length) return null;
        return (
          <section key={title} aria-label={title}>
            <h3 className={`sticky top-0 flex items-center gap-1.5 bg-muted px-3 py-1.5 text-xs font-semibold ${tone}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{title}<span className="tabular-nums">{mine.length}</span></h3>
            <ul className="divide-y">{mine.slice(0, 100).map((item) => <Row key={item.id} item={item} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}