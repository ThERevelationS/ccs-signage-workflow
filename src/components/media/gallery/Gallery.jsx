import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Camera, ImageUp, Images, SearchX, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { lazyPage } from "@/lib/lazyPage";
import { rememberJob } from "../jobs";
import JobPicker from "../JobPicker";
import { errorText, mediaCall } from "../mediaClient";
import AddPhotos from "../upload/AddPhotos";
import PendingUploads from "../upload/PendingUploads";
import { addUploads } from "../upload/uploadManager";
import { useFileDrop } from "../upload/useFileDrop";
import { useMediaSetup } from "../useMediaSetup";
import { ActiveFilters } from "./GalleryFilters";
import GalleryNotice, { GallerySkeleton } from "./GalleryNotice";
import GalleryToolbar from "./GalleryToolbar";
import PhotoGrid from "./PhotoGrid";
import SavedViews from "./SavedViews";
import { applyAddress } from "./savedFilters";
import SectionTabs, { SECTION_VIEWS, sectionOf } from "./SectionTabs";
import SelectionBar from "./SelectionBar";
import { hasFilters, readFilters, writeFilters } from "./galleryModel";
import { useDisplay } from "./useDisplay";
import { useGallery } from "./useGallery";
import { useGalleryAddress } from "./useGalleryAddress";
import { useSelection } from "./useSelection";

const PhotoViewer = lazyPage(() => import("../viewer/PhotoViewer"));
const PhotoMap = lazyPage(() => import("./PhotoMap"));
const JobTimeline = lazyPage(() => import("../timeline/JobTimeline"));
const EvidenceBoard = lazyPage(() => import("../evidence/EvidenceBoard"));
const GalleryBoard = lazyPage(() => import("../galleries/GalleryBoard"));
const ReportBoard = lazyPage(() => import("../reports/ReportBoard"));
const StorageHealth = lazyPage(() => import("../storage/StorageHealth"));
const NO_STAGES = [];
const ChecklistBoard = lazyPage(() => import("../checklists/ChecklistBoard"));

// Every photo in the company, or one job's photos when `jobId` is given.
// `local` keeps filters out of the page address when another page owns it.
export default function Gallery({ jobId = "", job: given, heading = false, local = false, onJob }) {
  const setup = useMediaSetup();
  const { params, update, photoId, openPhoto, closePhoto } = useGalleryAddress(local);
  const filters = useMemo(() => readFilters(params), [params]);
  const view = SECTION_VIEWS.includes(params.get("view")) ? params.get("view") : "grid";
  const section = sectionOf(view);
  const [display, setDisplay] = useDisplay();
  const gallery = useGallery({ jobId, filters, oldestFirst: display.oldestFirst });
  const selection = useSelection(gallery.items);
  const [adding, setAdding] = useState(null);
  const [picking, setPicking] = useState(false);
  const job = given || gallery.job;
  const request = useMemo(() => ({ ...filters, ...(jobId ? { work_order_id: jobId } : {}) }), [filters, jobId]);
  const more = { available: gallery.hasNextPage, loading: gallery.isFetchingNextPage, failed: gallery.isFetchNextPageError, load: gallery.fetchNextPage };

  const setFilters = (next) => update((address) => writeFilters(address, next));
  const setView = (next) => update((address) => { if (next === "grid") address.delete("view"); else address.set("view", next); });
  // Files dropped on a job go straight in. Anywhere else, ask which job first.
  const add = (files = []) => {
    if (!files.length || !jobId || !job) return setAdding(files);
    rememberJob(job.id);
    return addUploads(files, { job });
  };
  const drop = useFileDrop(add, !photoId && !adding && !filters.deleted);

  const { setMany, active, clear } = selection;
  const selectDay = useCallback(async (day, photos, partial, on) => {
    try {
      const ids = partial && day ? (await mediaCall("ids", { filters: { ...request, from: day, to: day } })).ids : photos.map((photo) => photo.id);
      setMany(ids, on);
    } catch (error) {
      toast({ variant: "destructive", title: "That day couldn't be selected", description: errorText(error) });
    }
  }, [request, setMany]);

  useEffect(() => {
    if (!active || photoId) return undefined;
    const onKey = (event) => { if (event.key === "Escape" && !document.querySelector("[role=dialog],[role=menu]")) clear(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, clear, photoId]);

  let content;
  if (view === "map") content = <Suspense fallback={<GallerySkeleton />}><PhotoMap jobId={jobId} filters={filters} onOpen={openPhoto} /></Suspense>;
  else if (section === "checklists") content = <Suspense fallback={<GallerySkeleton />}><ChecklistBoard key={jobId} jobId={jobId} job={job} /></Suspense>;
  else if (section === "timeline") content = <Suspense fallback={<GallerySkeleton />}><JobTimeline key={jobId} jobId={jobId} onPickJob={onJob && (() => setPicking(true))} onOpen={openPhoto} /></Suspense>;
  else if (section === "reports") content = <Suspense fallback={<GallerySkeleton />}><ReportBoard key={jobId} jobId={jobId} /></Suspense>;
  else if (section === "galleries") content = <Suspense fallback={<GallerySkeleton />}><GalleryBoard key={jobId} jobId={jobId} /></Suspense>;
  else if (section === "storage") content = <Suspense fallback={<GallerySkeleton />}><StorageHealth /></Suspense>;
  else if (section === "evidence") {
    const change = (patch) => update((address) => { if (patch.show) address.set("show", patch.show); if (patch.stages) { address.delete("stages"); patch.stages.forEach((stage) => address.append("stages", stage)); } });
    content = <Suspense fallback={<GallerySkeleton />}><EvidenceBoard key={jobId} jobId={jobId} show={params.get("show") || "waiting"} stages={filters.stages || NO_STAGES} onChange={change} /></Suspense>;
  }
  else if (gallery.isPending) content = <GallerySkeleton />;
  else if (gallery.isError && !gallery.items.length) content = <GalleryNotice role="alert" icon={TriangleAlert} title="Photos couldn't be loaded" text={errorText(gallery.error)} action="Try again" onAction={() => gallery.refetch()} />;
  else if (gallery.items.length) {
    content = (
      <div className={gallery.isPlaceholderData ? "opacity-50 transition-opacity" : undefined}>
        <PhotoGrid
          items={gallery.items} display={display} showJob={!jobId} selection={selection} more={more} onOpen={openPhoto} onSelectDay={selectDay}
          placeKey={JSON.stringify([jobId, filters, display.oldestFirst])}
        />
      </div>
    );
  } else if (hasFilters(filters)) content = <GalleryNotice icon={SearchX} title="No photos match" text="Try removing a filter or searching for something else." action="Reset filters" onAction={() => setFilters({})} />;
  else if (filters.deleted) content = <GalleryNotice icon={Images} title="No deleted photos" action="Back to photos" onAction={() => setFilters({})} />;
  else content = <GalleryNotice icon={Images} title="No photos yet" text="Take photos with your phone, or drop files anywhere on this page." action="Add photos" onAction={() => setAdding([])} />;

  return (
    <>
      <section {...drop.bind} aria-label={job ? `Photos for ${job.client_name}` : "Photos"} className="relative min-h-[60vh] space-y-2 pb-4">
        <div className={`z-20 space-y-2 rounded-xl border bg-background/95 p-2 shadow-sm backdrop-blur md:sticky md:top-0 ${active ? "sticky top-0" : ""}`}>
          {!active && <SectionTabs section={section} manager={!jobId && Boolean(setup.can.manage_templates)} onChange={setView} />}
          {active ? (
            <SelectionBar items={gallery.items} total={gallery.total || 0} request={request} selection={selection} tags={setup.tags} jobId={jobId} deleted={Boolean(filters.deleted)} label={job ? `${job.client_name} photos` : "Photos"} />
          ) : (
            <GalleryToolbar
              heading={heading} job={jobId ? job : null} jobId={jobId} total={gallery.total} tags={setup.tags} filters={filters} onFilters={setFilters}
              view={view} onView={setView} display={display} onDisplay={setDisplay} onSelect={selection.start} onAdd={() => setAdding([])}
              onPickJob={onJob && (() => setPicking(true))} onLeaveJob={() => onJob?.(null)}
            >
              {(section === "photos" || section === "evidence") && <SavedViews params={params} onApply={(saved) => update((address) => applyAddress(address, saved))} />}
            </GalleryToolbar>
          )}
          {!active && section === "photos" && <ActiveFilters jobId={jobId} filters={filters} onChange={setFilters} />}
        </div>
        <PendingUploads jobId={jobId} />
        {content}
        {drop.over && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-start justify-center rounded-xl border-4 border-dashed border-violet-500 bg-violet-100/80 pt-40 dark:bg-violet-950/80">
            <p className="flex items-center gap-2 text-lg font-semibold text-violet-800 dark:text-violet-200"><ImageUp className="h-6 w-6" aria-hidden="true" />Drop to add {jobId && job ? `to ${job.client_name}` : "photos"}</p>
          </div>
        )}
      </section>
      {!active && !filters.deleted && (
        <button type="button" onClick={() => setAdding([])} aria-label="Add photos" className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-violet-600 text-white shadow-lg active:scale-95 md:hidden">
          <Camera className="h-6 w-6" aria-hidden="true" />
        </button>
      )}
      {adding && <AddPhotos job={jobId ? job : null} files={adding} onClose={() => setAdding(null)} />}
      {picking && (
        <Dialog open onOpenChange={setPicking}>
          <DialogContent>
            <DialogHeader><DialogTitle>Show one job&apos;s photos</DialogTitle></DialogHeader>
            <JobPicker onPick={(picked) => { setPicking(false); onJob(picked); }} />
          </DialogContent>
        </Dialog>
      )}
      {photoId && (
        <Suspense fallback={null}>
          <PhotoViewer id={photoId} items={gallery.items} total={gallery.total} more={more} onShow={openPhoto} onClose={closePhoto} />
        </Suspense>
      )}
    </>
  );
}