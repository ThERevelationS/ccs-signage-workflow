import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Camera, Images, Loader2, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { lazyPage } from "@/lib/lazyPage";
import { describeJob, jobPhotosPath } from "./jobs";
import { summaryKey } from "./mediaCache";
import { errorText, mediaCall } from "./mediaClient";
import MediaThumb from "./MediaThumb";
import AddPhotos from "./upload/AddPhotos";
import { onPhotoAdded } from "./upload/uploadManager";

const PhotoViewer = lazyPage(() => import("./viewer/PhotoViewer"));
const NO_MORE = { available: false, loading: false, failed: false, load: () => {} };

export const useJobPhotos = (jobId) => useQuery({
  queryKey: summaryKey(jobId), queryFn: () => mediaCall("job_summary", { work_order_id: jobId }), enabled: Boolean(jobId),
});

// The newest photos of one job, for screens that show the whole job at once.
export default function JobPhotosCard({ workOrder }) {
  const { data, error, isPending, refetch } = useJobPhotos(workOrder.id);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState("");
  const items = data?.items || [];
  return (
    <section aria-label="Photos" className="clay-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Images className="h-4 w-4 text-violet-600" aria-hidden="true" />Photos
          {data?.total > 0 && <Badge variant="secondary" className="text-xs">{data.total.toLocaleString()}</Badge>}
        </h3>
        <span className="flex items-center gap-1">
          {data?.total > 0 && <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs"><Link to={jobPhotosPath(workOrder.id)}>View all</Link></Button>}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAdding(true)}><Camera />Add</Button>
        </span>
      </div>
      {isPending && <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading photos" />}
      {error && <p className="text-sm text-muted-foreground">{errorText(error)} <button type="button" onClick={() => refetch()} className="font-medium underline">Try again</button></p>}
      {data && !items.length && <button type="button" onClick={() => setAdding(true)} className="w-full rounded-lg border-2 border-dashed p-5 text-sm text-muted-foreground hover:border-violet-400 hover:text-foreground">Add the first photo of this job</button>}
      {items.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {items.map((item) => (
            <button key={item.id} type="button" onClick={() => setViewing(item.id)} aria-label={`Open ${item.file_name}`} className="relative aspect-square overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
              <MediaThumb asset={item} />
              {item.kind === "video" && <Play className="absolute bottom-1 right-1 h-4 w-4 fill-white text-white drop-shadow" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
      {adding && <AddPhotos job={describeJob(workOrder)} onClose={() => setAdding(false)} />}
      {viewing && <Suspense fallback={null}><PhotoViewer id={viewing} items={items} total={items.length} more={NO_MORE} onShow={setViewing} onClose={() => setViewing("")} /></Suspense>}
    </section>
  );
}