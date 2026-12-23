import { useMemo, useState } from "react";
import { Images, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import GalleryNotice from "../gallery/GalleryNotice";
import PhotoGrid from "../gallery/PhotoGrid";
import { useGallery } from "../gallery/useGallery";
import { useSelection } from "../gallery/useSelection";
import { errorText } from "../mediaClient";
import { ABOVE, SHEET } from "../ui";
import { attachPhotos } from "./taskActions";
import { roleOf } from "./taskModel";

const DISPLAY = { size: "small", time: true, people: false, tags: false };
const NO_FILTERS = {};

// Photos the job already has, for putting on a task without adding them again.
// `onAttach` puts them somewhere other than a task.
export default function PickPhotos({ task, role, job, taken, title, onAttach, onClose }) {
  const gallery = useGallery({ jobId: job.id, filters: NO_FILTERS, oldestFirst: false });
  const items = useMemo(() => gallery.items.filter((item) => !taken.some((photo) => photo.id === item.id)), [gallery.items, taken]);
  const selection = useSelection(items);
  const [busy, setBusy] = useState(false);
  const count = selection.selected.size;
  const more = { available: gallery.hasNextPage, loading: gallery.isFetchingNextPage, failed: gallery.isFetchNextPageError, load: gallery.fetchNextPage };

  const attach = async () => {
    setBusy(true);
    try {
      const ids = [...selection.selected];
      if (onAttach) await onAttach(ids, items.filter((item) => selection.selected.has(item.id)));
      else await attachPhotos(task, ids, { role });
      onClose();
    } catch (error) {
      toast({ variant: "destructive", title: "The photos weren't added", description: errorText(error) });
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn(SHEET, ABOVE, "flex h-[85vh] max-w-3xl flex-col gap-0 overflow-hidden p-0")}>
        <DialogHeader className="shrink-0 border-b px-5 pb-3 pr-12 pt-5 text-left">
          <DialogTitle>{title || roleOf(role).add}</DialogTitle>
          <DialogDescription>From the photos of {job.client_name}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          {gallery.isPending && <Loader2 className="mx-auto mt-16 h-7 w-7 animate-spin text-muted-foreground" aria-label="Loading photos" />}
          {gallery.isError && !items.length && <GalleryNotice role="alert" icon={Images} title="Photos couldn't be loaded" text={errorText(gallery.error)} action="Try again" onAction={() => gallery.refetch()} />}
          {gallery.isSuccess && !items.length && !more.available && <GalleryNotice icon={Images} title={taken.length ? "All of this job's photos are already here" : "This job has no photos yet"} />}
          {items.length > 0 && (
            <PhotoGrid
              items={items} display={DISPLAY} selection={{ ...selection, active: true }} more={more} placeKey={`pick ${job.id}`}
              onSelectDay={(_day, photos, _partial, on) => selection.setMany(photos.map((photo) => photo.id), on)}
            />
          )}
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          <Button variant="outline" className="h-11" onClick={onClose}>Cancel</Button>
          <Button className="h-11 min-w-32 bg-violet-600 text-white hover:bg-violet-700" disabled={!count || busy} onClick={attach}>{busy && <Loader2 className="animate-spin" />}Add {count || ""} {count === 1 ? "photo" : "photos"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}