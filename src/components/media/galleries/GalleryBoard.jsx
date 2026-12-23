import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleDashed, Images, Plus, Share2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import JobPicker from "../JobPicker";
import { errorText, mediaCall } from "../mediaClient";
import MediaThumb from "../MediaThumb";
import GalleryEditor from "./GalleryEditor";

export const galleriesKey = (jobId) => ["media", "galleries", jobId || "all"];

function Card({ gallery, cover, showJob, onOpen }) {
  const shared = gallery.status === "approved";
  const Icon = shared ? CheckCircle2 : CircleDashed;
  return (
    <li>
      <button type="button" onClick={onOpen} className="w-full overflow-hidden rounded-xl border bg-background text-left outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-violet-500">
        <span className="block aspect-[16/10] bg-muted">{cover ? <MediaThumb asset={cover} /> : <span className="grid h-full place-items-center"><Images className="h-8 w-8 text-muted-foreground" aria-hidden="true" /></span>}</span>
        <span className="block space-y-0.5 p-3 text-sm">
          <span className="block truncate font-semibold">{gallery.title}</span>
          {showJob && <span className="block truncate text-muted-foreground">{gallery.client_name}</span>}
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className={`h-4 w-4 ${shared ? "text-emerald-600" : ""}`} aria-hidden="true" />{shared ? "Customer can see it" : "Not shared"} · {gallery.media_ids.length} {gallery.media_ids.length === 1 ? "photo" : "photos"}</span>
        </span>
      </button>
    </li>
  );
}

export default function GalleryBoard({ jobId }) {
  const { data, error, refetch } = useQuery({ queryKey: galleriesKey(jobId), queryFn: () => mediaCall("galleries", jobId ? { work_order_id: jobId } : {}) });
  const [open, setOpen] = useState(null);
  const [picking, setPicking] = useState(false);
  const start = () => (jobId ? setOpen({ jobId }) : setPicking(true));
  if (!data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Galleries couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  return (
    <div className="space-y-3">
      {data.galleries.length > 0 ? (
        <>
          <div className="flex justify-end"><Button className="h-10 bg-violet-600 text-white hover:bg-violet-700" onClick={start}><Plus />New gallery</Button></div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6">{data.galleries.map((gallery) => <Card key={gallery.id} gallery={gallery} cover={data.covers[gallery.media_ids?.[0]]} showJob={!jobId} onOpen={() => setOpen({ id: gallery.id })} />)}</ul>
        </>
      ) : <GalleryNotice icon={Share2} title="No customer galleries yet" text="Pick photos of a job for the customer. They only see them in their portal after a manager approves." action="New gallery" onAction={start} />}
      {picking && (
        <Dialog open onOpenChange={setPicking}>
          <DialogContent><DialogHeader><DialogTitle>Which job are the photos from?</DialogTitle></DialogHeader><JobPicker onPick={(job) => { setPicking(false); setOpen({ jobId: job.id }); }} /></DialogContent>
        </Dialog>
      )}
      {open && <GalleryEditor key={open.id || open.jobId} id={open.id} jobId={open.jobId} onClose={() => setOpen(null)} />}
    </div>
  );
}