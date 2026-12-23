import { Download, Ellipsis, FolderInput, FolderOpen, Fullscreen, GalleryHorizontalEnd, Image as ImageIcon, Info, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/use-toast";
import { useDownload } from "../downloads";
import { jobPhotosPath } from "../jobs";
import { errorText } from "../mediaClient";
import { DARK_ITEM, DARK_MENU, ToolButton } from "../ui";
import { restoreWithNotice } from "../useDeletePhotos";
import TaskMenu from "./TaskMenu";

export default function ViewerActions({ asset, can, logoUrl, plain, onPlain, details, onDetails, strip, onStrip, onMarkUp, photoTasks, onAttach, onMove, onFullScreen, onDelete, onRestored, busy }) {
  const download = useDownload();
  const saving = Boolean(download.progress);
  const deleted = asset.status === "deleted";
  // Drawn again from the original, so the copy is as sharp as the photo itself.
  const saveMarked = () => import("../editor/markupFiles")
    .then(({ saveFullSize }) => saveFullSize(asset, logoUrl))
    .catch((error) => toast({ variant: "destructive", title: "The marked-up copy couldn't be made", description: errorText(error) }));

  return (
    <>
      {deleted && <ToolButton icon={RotateCcw} label="Restore" onClick={async () => { if (await restoreWithNotice([asset.id])) onRestored(); }}>Restore</ToolButton>}
      {!deleted && asset.kind === "photo" && can.annotate && <ToolButton icon={PenLine} label="Mark up" onClick={onMarkUp} className="bg-violet-600 text-white hover:bg-violet-700"><span className="max-[359px]:hidden">Mark up</span></ToolButton>}
      {!deleted && <TaskMenu asset={asset} photoTasks={photoTasks} onAttach={onAttach} />}
      {asset.annotated && <ToolButton icon={ImageIcon} label={plain ? "Show markup" : "Show original"} active={plain} onClick={onPlain}><span className="max-md:hidden">{plain ? "Original" : "Marked up"}</span></ToolButton>}
      {asset.annotated ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><ToolButton icon={Download} label="Download" disabled={saving} /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={DARK_MENU}>
            <DropdownMenuItem className={DARK_ITEM} onSelect={saveMarked}>Marked up, full size</DropdownMenuItem>
            <DropdownMenuItem className={DARK_ITEM} onSelect={() => download.start([asset.id])}>Original file</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : <ToolButton icon={Download} label="Download original" disabled={saving} onClick={() => download.start([asset.id])} />}
      <ToolButton icon={Info} label="Details" hint="I" active={details} onClick={onDetails} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild><ToolButton icon={Ellipsis} label="More" /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={DARK_MENU}>
          <DropdownMenuItem asChild className={DARK_ITEM}><Link to={jobPhotosPath(asset.work_order_id)}><FolderOpen />Open job</Link></DropdownMenuItem>
          {!deleted && <DropdownMenuItem className={DARK_ITEM} onSelect={onMove}><FolderInput />Move to another job</DropdownMenuItem>}
          <DropdownMenuItem className={`${DARK_ITEM} max-md:hidden`} onSelect={onStrip}><GalleryHorizontalEnd />{strip ? "Hide nearby photos" : "Show nearby photos"}</DropdownMenuItem>
          <DropdownMenuItem className={`${DARK_ITEM} max-md:hidden`} onSelect={onFullScreen}><Fullscreen />Full screen</DropdownMenuItem>
          {!deleted && <DropdownMenuSeparator className="bg-neutral-700" />}
          {!deleted && <DropdownMenuItem className={`${DARK_ITEM} text-red-400 focus:text-red-300`} disabled={busy} onSelect={onDelete}><Trash2 />Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}