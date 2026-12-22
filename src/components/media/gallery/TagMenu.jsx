import { Check, Minus, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

// Tags for everything selected. A dash means only some of the photos have it.
export default function TagMenu({ tags, photos, busy, onChange }) {
  const share = (tag) => {
    const have = photos.filter((photo) => photo.tags.includes(tag)).length;
    return !have ? "none" : have === photos.length ? "all" : "some";
  };
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="h-9" disabled={busy}><Tag />Tag</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5">
        <div className="max-h-80 overflow-y-auto">
          {tags.map((tag) => {
            const state = share(tag);
            return (
              <button
                key={tag}
                type="button"
                role="checkbox"
                aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
                disabled={busy}
                onClick={() => onChange(state === "all" ? { remove: [tag] } : { add: [tag] })}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm hover:bg-accent disabled:opacity-50"
              >
                <span className="grid h-4 w-4 place-items-center text-violet-700 dark:text-violet-300" aria-hidden="true">
                  {state === "all" && <Check className="h-4 w-4" />}
                  {state === "some" && <Minus className="h-4 w-4" />}
                </span>
                <span className="truncate">{tag}</span>
              </button>
            );
          })}
          {!tags.length && <p className="p-4 text-center text-sm text-muted-foreground">No tags are set up yet.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}