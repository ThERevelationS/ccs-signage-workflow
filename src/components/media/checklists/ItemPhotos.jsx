import { useState } from "react";
import { Camera, Play, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { recheckTasks } from "../mediaCache";
import { errorText } from "../mediaClient";
import MediaThumb from "../MediaThumb";
import { detachFromItem } from "./checklistActions";

const WORDS = { photo: "photo", video: "video", media: "photo or video" };

// The photos that answer one item, with room for the ones still missing.
export default function ItemPhotos({ item, photos, standing, checklistId, disabled, onAdd, onOpen }) {
  const [busy, setBusy] = useState("");
  const left = Math.max(0, (standing.want || 1) - photos.length);
  const remove = async (id) => {
    setBusy(id);
    try {
      await detachFromItem({ checklist_id: checklistId, item_id: item.id }, [id]);
      recheckTasks();
    } catch (error) {
      toast({ variant: "destructive", title: "The photo is still on the checklist", description: errorText(error) });
    } finally {
      setBusy("");
    }
  };
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((photo) => (
        <li key={photo.id} className={`relative h-24 w-24 overflow-hidden rounded-lg ${busy === photo.id ? "opacity-50" : ""}`}>
          <button type="button" onClick={() => onOpen(photo.id)} aria-label={`Open ${photo.file_name}`} className="h-full w-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-500"><MediaThumb asset={photo} /></button>
          {photo.kind === "video" && <Play className="pointer-events-none absolute bottom-1.5 left-1.5 h-4 w-4 fill-white text-white drop-shadow" aria-hidden="true" />}
          {!disabled && <button type="button" disabled={Boolean(busy)} onClick={() => remove(photo.id)} aria-label={`Take ${photo.file_name} off this item`} className="absolute right-0 top-0 grid h-9 w-9 place-items-center rounded-bl-lg bg-black/60 text-white"><X className="h-4 w-4" aria-hidden="true" /></button>}
        </li>
      ))}
      {!disabled && (
        <li>
          <button type="button" onClick={onAdd} className="flex h-24 min-w-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 text-xs font-medium outline-none hover:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-500">
            <Camera className="h-5 w-5 text-violet-600" aria-hidden="true" />
            {left > 1 ? `Add ${left} ${WORDS[item.kind]}s` : left ? `Add a ${WORDS[item.kind]}` : "Add another"}
          </button>
        </li>
      )}
      {disabled && !photos.length && <li className="text-sm text-muted-foreground">No photos</li>}
    </ul>
  );
}