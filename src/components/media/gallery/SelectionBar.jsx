import { Suspense, useMemo, useState } from "react";
import { ClipboardPlus, Download, FileText, FolderInput, Layers, Loader2, RotateCcw, Share2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/use-toast";
import { lazyPage } from "@/lib/lazyPage";
import { tagPhotos } from "../bulk";
import CompareView from "../compare/CompareView";
import { useDownload } from "../downloads";
import GalleryEditor from "../galleries/GalleryEditor";
import { errorText, mediaCall } from "../mediaClient";
import MoveDialog from "../MoveDialog";
import { MOST_PHOTOS, newPart, photosOf } from "../reports/reportModel";
import AttachDialog from "../tasks/AttachDialog";
import { restoreWithNotice, useDeletePhotos } from "../useDeletePhotos";
import TagMenu from "./TagMenu";

const ReportEditor = lazyPage(() => import("../reports/ReportEditor"));

// Takes the toolbar's place while photos are selected.
export default function SelectionBar({ items, total, request, selection, tags, label, jobId, deleted }) {
  const ids = useMemo(() => [...selection.selected], [selection.selected]);
  const photos = useMemo(() => items.filter((item) => selection.selected.has(item.id)), [items, selection.selected]);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [comparing, setComparing] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [reporting, setReporting] = useState(null);
  const download = useDownload();
  const trash = useDeletePhotos();
  // A task belongs to one job. Photos that aren't loaded yet could be from any.
  const [first] = photos;
  const oneJob = Boolean(first) && (jobId || (photos.length === ids.length && photos.every((photo) => photo.work_order_id === first.work_order_id)));
  const attach = () => (oneJob ? setAttaching(true) : toast({ title: "Select photos from one job", description: "A task belongs to one job, and so do the photos on it." }));
  const report = () => {
    if (!oneJob) return toast({ title: "Select photos from one job", description: "A report is about one job." });
    if (ids.length > MOST_PHOTOS) return toast({ title: `Select up to ${MOST_PHOTOS} photos`, description: "You can add more to the report in a second part." });
    return setReporting([newPart("photos", { photos: photosOf(ids) })]);
  };

  const run = async (work) => {
    setBusy(true);
    try {
      return await work();
    } catch (error) {
      return void toast({ variant: "destructive", title: "That didn't work", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };
  const selectAll = () => run(async () => {
    if (total <= items.length) return selection.setMany(items.map((item) => item.id), true);
    const found = await mediaCall("ids", { filters: request });
    selection.setMany(found.ids, true);
    if (found.truncated) toast({ title: `Selected the newest ${found.ids.length.toLocaleString()} photos`, description: "Use a filter to reach the rest." });
    return undefined;
  });
  const working = busy || trash.busy;

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-1 gap-y-1.5" role="toolbar" aria-label="Selected photos">
      <Button variant="ghost" size="icon" onClick={selection.clear} aria-label="Clear selection"><X /></Button>
      <span className="mr-1 text-sm font-semibold tabular-nums" role="status">{ids.length ? `${ids.length.toLocaleString()} selected` : "Select photos"}</span>
      {total > ids.length && <Button variant="link" size="sm" className="px-1 text-violet-700 dark:text-violet-300" disabled={working} onClick={selectAll}>Select all {total.toLocaleString()}</Button>}
      {working && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Working" />}
      {download.progress ? (
        <span className="ml-auto flex items-center gap-2 text-sm" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Preparing {download.progress.done} of {download.progress.total}
          <Button variant="outline" size="sm" onClick={download.cancel}>Cancel</Button>
        </span>
      ) : ids.length > 0 && (
        <span className="ml-auto flex flex-wrap items-center gap-0.5">
          {deleted ? (
            <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={() => run(async () => { if (await restoreWithNotice(ids)) selection.clear(); })}><RotateCcw />Restore</Button>
          ) : (
            <>
              {ids.length === 2 && photos.length === 2 && photos.every((photo) => photo.kind === "photo") && <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={() => setComparing(photos)}><Layers />Compare</Button>}
              <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={attach}><ClipboardPlus />Task</Button>
              <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={report}><FileText />Report</Button>
              <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={() => (oneJob ? setSharing(true) : toast({ title: "Select photos from one job", description: "A customer gallery shows the photos of one job." }))}><Share2 />Customer gallery</Button>
              <TagMenu tags={tags} photos={photos} busy={working} onChange={(change) => run(() => tagPhotos(ids, change))} />
              <Button variant="ghost" size="sm" className="h-9" disabled={working} onClick={() => setMoving(true)}><FolderInput />Move</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="h-9" disabled={working}><Download />Download</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-10" onSelect={() => download.start(ids, { label })}>Original files</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-10" onSelect={() => download.start(ids, { label, marked: true })}>With markup, where there is any</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" size="sm" className="h-9 text-red-600 hover:text-red-700 dark:text-red-400" disabled={working} onClick={async () => { if (await trash.remove(ids)) selection.clear(); }}><Trash2 />Delete</Button>
            </>
          )}
        </span>
      )}
      {moving && <MoveDialog ids={ids} from={jobId} onClose={() => setMoving(false)} onMoved={() => { setMoving(false); selection.clear(); }} />}
      {attaching && <AttachDialog ids={ids} job={{ id: first.work_order_id, client_name: first.client_name }} onClose={() => setAttaching(false)} onAttached={selection.clear} />}
      {sharing && <GalleryEditor jobId={first.work_order_id} ids={ids} onClose={() => { setSharing(false); selection.clear(); }} />}
      {reporting && <Suspense fallback={null}><ReportEditor jobId={first.work_order_id} parts={reporting} onClose={() => { setReporting(null); selection.clear(); }} /></Suspense>}
      {comparing && <CompareView photos={comparing} onClose={() => setComparing(null)} />}
      {trash.dialog}
    </div>
  );
}