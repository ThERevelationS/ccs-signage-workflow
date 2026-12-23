import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import MediaThumb from "../MediaThumb";
import { moved } from "../templates/templateWords";

const TOOL = "grid h-9 w-9 place-items-center bg-black/60 text-white disabled:opacity-30";

export default function GalleryPhotos({ photos, onChange, onAdd }) {
  return (
    <section aria-label="Photos in this gallery">
      <h3 className="text-sm font-medium">Photos <span className="font-normal tabular-nums text-muted-foreground">{photos.length}</span></h3>
      <p className="mb-2 text-sm text-muted-foreground">Customers see the photo and its date. Markup, tags, descriptions, names and location stay internal.</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {photos.map((photo, place) => (
          <li key={photo.id} className="relative aspect-[4/3] overflow-hidden rounded-lg">
            <MediaThumb asset={photo} />
            <button type="button" className={`${TOOL} absolute right-0 top-0 rounded-bl-lg`} onClick={() => onChange(photos.filter((one) => one.id !== photo.id))} aria-label={`Remove photo ${place + 1}`}><X className="h-4 w-4" aria-hidden="true" /></button>
            <span className="absolute bottom-0 left-0 flex overflow-hidden rounded-tr-lg">
              <button type="button" className={TOOL} disabled={!place} onClick={() => onChange(moved(photos, place, -1))} aria-label={`Move photo ${place + 1} earlier`}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={TOOL} disabled={place === photos.length - 1} onClick={() => onChange(moved(photos, place, 1))} aria-label={`Move photo ${place + 1} later`}><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
            </span>
          </li>
        ))}
        <li><button type="button" onClick={onAdd} className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm font-medium outline-none hover:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-500"><Plus className="h-5 w-5 text-violet-600" aria-hidden="true" />Add photos</button></li>
      </ul>
    </section>
  );
}