import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dialog, DialogClose, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import * as DialogPrimitive from "@radix-ui/react-dialog";

const BUTTON = "grid h-12 w-12 place-items-center rounded-full bg-black/60 text-white disabled:opacity-30";

// One photo at full size, with the arrow keys to move through the rest.
export default function PortalPhoto({ photos, place, label, onPlace, onClose }) {
  const step = (by) => { if (photos[place + by]) onPlace(place + by); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPortal>
        <DialogPrimitive.Content aria-describedby={undefined} onKeyDown={(event) => { if (event.key === "ArrowLeft") step(-1); if (event.key === "ArrowRight") step(1); }} className="fixed inset-0 z-[70] flex flex-col bg-slate-950 text-white outline-none">
          <div className="flex items-center justify-between gap-3 p-3">
            <DialogTitle className="text-sm font-medium">{place + 1} of {photos.length}{label ? `, ${label}` : ""}</DialogTitle>
            <DialogClose className={BUTTON} aria-label="Close photo"><X className="h-5 w-5" /></DialogClose>
          </div>
          <div className="relative min-h-0 flex-1">
            <img src={photos[place].url} alt={`Photo ${place + 1}`} className="absolute inset-0 h-full w-full object-contain" />
            <button type="button" className={`${BUTTON} absolute left-3 top-1/2 -translate-y-1/2`} disabled={!place} onClick={() => step(-1)} aria-label="Previous photo"><ChevronLeft /></button>
            <button type="button" className={`${BUTTON} absolute right-3 top-1/2 -translate-y-1/2`} disabled={place === photos.length - 1} onClick={() => step(1)} aria-label="Next photo"><ChevronRight /></button>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}