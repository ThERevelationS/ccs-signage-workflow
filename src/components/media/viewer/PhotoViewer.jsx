import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { lazyPage } from "@/lib/lazyPage";
import { itemKey } from "../mediaCache";
import { errorText, mediaCall } from "../mediaClient";
import MoveDialog from "../MoveDialog";
import AttachDialog from "../tasks/AttachDialog";
import { attachPhotos } from "../tasks/taskActions";
import { ABOVE, FullScreen, ToolButton } from "../ui";
import { useDeletePhotos } from "../useDeletePhotos";
import { useMediaSetup } from "../useMediaSetup";
import Filmstrip from "./Filmstrip";
import PhotoDetails from "./PhotoDetails";
import ViewerActions from "./ViewerActions";
import ViewerHeader from "./ViewerHeader";
import ViewerStage from "./ViewerStage";
import { usePhotoTasks } from "./usePhotoTasks";
import { useViewerChoice } from "./useViewerChoice";

const MarkupEditor = lazyPage(() => import("../editor/MarkupEditor"));

export default function PhotoViewer({ id, items, total, more, onShow, onClose }) {
  const setup = useMediaSetup();
  const [details, setDetails] = useViewerChoice("details", window.innerWidth >= 1280);
  const [strip, setStrip] = useViewerChoice("strip", true);
  const [plain, setPlain] = useState(false);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [attaching, setAttaching] = useState(null);
  const trash = useDeletePhotos();

  const index = items.findIndex((item) => item.id === id);
  const query = useQuery({ queryKey: itemKey(id), queryFn: () => mediaCall("get", { media_id: id }), enabled: index < 0 || details });
  const asset = index >= 0 ? items[index] : query.data?.asset;
  const photoTasks = usePhotoTasks(asset, plain);
  const before = index > 0 ? items[index - 1] : null;
  const after = index >= 0 ? items[index + 1] : null;
  const neighbors = useMemo(() => [after, before].filter(Boolean), [after, before]);

  useEffect(() => setPlain(false), [id]);
  // On a phone the details lie over the photo, right where the pin has to go.
  useEffect(() => { if (photoTasks.placing && window.innerWidth < 768) setDetails(false); }, [photoTasks.placing, setDetails]);
  const { available, loading, failed, load } = more;
  useEffect(() => {
    if (index >= 0 && index >= items.length - 4 && available && !loading && !failed) load();
  }, [index, items.length, available, loading, failed, load]);

  const step = useCallback((by) => { const next = by > 0 ? after : before; if (next) onShow(next.id); }, [after, before, onShow]);
  // Deleting or restoring a photo carries on with the next one.
  const leave = () => { const next = after || before; if (next) onShow(next.id); else onClose(); };
  const fullScreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
  const pinHere = async (pin) => {
    const { task } = photoTasks.placing;
    photoTasks.stopPlacing();
    if (!task) return setAttaching({ pin });
    return attachPhotos(task, [id], { pin }).catch((error) => { toast({ variant: "destructive", title: "The pin wasn't saved", description: errorText(error) }); });
  };

  if (editing && asset) return <Suspense fallback={<FullScreen title="Opening markup" onClose={() => setEditing(false)}><Loader2 className="m-auto h-8 w-8 animate-spin" aria-label="Opening markup" /></FullScreen>}><MarkupEditor asset={asset} onClose={() => setEditing(false)} /></Suspense>;

  const attach = () => setAttaching({});
  const actions = asset && (
    <ViewerActions
      asset={asset} can={setup.can} logoUrl={setup.company.logo_url} plain={plain} onPlain={() => setPlain(!plain)} details={details} onDetails={() => setDetails(!details)}
      strip={strip} onStrip={() => setStrip(!strip)} onMarkUp={() => setEditing(true)} photoTasks={photoTasks} onAttach={attach} onMove={() => setMoving(true)} onFullScreen={fullScreen}
      busy={trash.busy} onDelete={async () => { if (await trash.remove([id])) leave(); }} onRestored={leave}
    />
  );
  const onKey = (event) => {
    if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else if (event.key === "i" && !event.ctrlKey && !event.metaKey) setDetails(!details);
  };
  const onEscape = (event) => {
    if (!photoTasks.placing) return;
    event.preventDefault();
    photoTasks.stopPlacing();
  };

  return (
    <FullScreen title={asset ? `Photo from ${asset.client_name}` : "Photo"} onClose={onClose} onEscape={onEscape} onKey={onKey}>
      <ViewerHeader asset={asset} position={index >= 0 && total ? `${index + 1} of ${total.toLocaleString()}` : ""} onClose={onClose}><div className="flex items-center gap-0.5 max-md:hidden">{actions}</div></ViewerHeader>
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            {asset ? <ViewerStage key={`${id}:${asset.annotation_version || 0}:${plain}`} asset={asset} part={plain ? "preview" : "shown"} neighbors={neighbors} photoTasks={photoTasks} onPin={pinHere} onStep={step} /> : (
              <div className="grid h-full place-items-center p-6 text-center text-sm" role="status">{query.error ? errorText(query.error) : <Loader2 className="h-8 w-8 animate-spin" aria-label="Opening photo" />}</div>
            )}
            {before && <ToolButton icon={ChevronLeft} label="Previous" hint="Left arrow" onClick={() => step(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 max-md:hidden md:h-12 md:w-12" />}
            {after && <ToolButton icon={ChevronRight} label="Next" hint="Right arrow" onClick={() => step(1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 max-md:hidden md:h-12 md:w-12" />}
          </div>
          {strip && items.length > 1 && index >= 0 && <Filmstrip items={items} index={index} onShow={onShow} />}
          {actions && <div className="flex items-center justify-around border-t border-neutral-800 px-1 pb-[max(4px,env(safe-area-inset-bottom))] pt-1 md:hidden">{actions}</div>}
        </div>
        {details && asset && <PhotoDetails key={id} asset={asset} job={query.data?.job} tags={setup.tags} photoTasks={photoTasks} onAttach={attach} onClose={() => setDetails(false)} />}
      </div>
      {moving && <MoveDialog ids={[id]} from={asset.work_order_id} className={ABOVE} onClose={() => setMoving(false)} onMoved={() => setMoving(false)} />}
      {attaching && <AttachDialog ids={[id]} job={{ id: asset.work_order_id, client_name: asset.client_name }} pin={attaching.pin} onClose={() => setAttaching(null)} />}
      {trash.dialog}
    </FullScreen>
  );
}