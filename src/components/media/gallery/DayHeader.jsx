import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { dayTitle } from "./galleryModel";

export default function DayHeader({ day, photos, partial, selection, onSelect }) {
  const chosen = selection.active ? photos.filter((photo) => selection.selected.has(photo.id)).length : 0;
  const all = chosen === photos.length;
  const title = dayTitle(day);
  return (
    <div className="flex h-full items-end pb-1.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={all ? true : chosen ? "mixed" : false}
        aria-label={`Select all photos from ${title}`}
        onClick={() => onSelect(day, photos, partial, !all)}
        className="group/day flex min-h-9 items-center gap-2 rounded-md px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        <span
          className={cn(
            "grid h-5 w-5 place-items-center rounded-full border-2 transition-opacity",
            chosen ? "border-violet-600 bg-violet-600 text-white" : "border-slate-400",
            !selection.active && "opacity-0 group-hover/day:opacity-100 group-focus-visible/day:opacity-100 max-md:hidden",
          )}
          aria-hidden="true"
        >
          {all && chosen > 0 && <Check className="h-3 w-3" strokeWidth={3} />}
          {!all && chosen > 0 && <Minus className="h-3 w-3" strokeWidth={3} />}
        </span>
        <span className={cn("font-semibold", !selection.active && "md:-ml-7 md:transition-[margin] md:group-hover/day:ml-0 md:group-focus-visible/day:ml-0")}>{title}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{photos.length}{partial ? "+" : ""}</span>
      </button>
    </div>
  );
}