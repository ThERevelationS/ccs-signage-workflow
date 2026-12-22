import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/use-toast";
import { tagPhotos } from "../bulk";
import { errorText } from "../mediaClient";
import { DARK_MENU } from "../ui";

export default function DetailTags({ asset, tags }) {
  const [busy, setBusy] = useState(false);
  const locked = busy || asset.status === "deleted";
  const change = async (edit) => {
    setBusy(true);
    try {
      await tagPhotos([asset.id], edit);
    } catch (error) {
      toast({ variant: "destructive", title: "The tag wasn't changed", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Tags">
      {asset.tags.map((tag) => (
        <span key={tag} className="inline-flex min-h-8 items-center gap-0.5 rounded-full bg-neutral-800 pl-3 pr-1 text-xs font-medium">
          {tag}
          <button type="button" disabled={locked} aria-label={`Remove ${tag}`} onClick={() => change({ remove: [tag] })} className="grid h-7 w-7 place-items-center rounded-full text-neutral-400 hover:bg-neutral-700 hover:text-neutral-50 disabled:opacity-40"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
        </span>
      ))}
      <Popover>
        <PopoverTrigger disabled={locked} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed border-neutral-600 px-3 text-xs font-medium text-neutral-300 hover:border-neutral-400 hover:text-neutral-50 disabled:opacity-40"><Plus className="h-3.5 w-3.5" aria-hidden="true" />Tag</PopoverTrigger>
        <PopoverContent align="start" className={`max-h-80 w-56 overflow-y-auto p-1.5 ${DARK_MENU}`}>
          {tags.map((tag) => {
            const on = asset.tags.includes(tag);
            return (
              <button key={tag} type="button" role="checkbox" aria-checked={on} disabled={busy} onClick={() => change(on ? { remove: [tag] } : { add: [tag] })} className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-neutral-800 disabled:opacity-50">
                <span className="w-4">{on && <Check className="h-4 w-4 text-violet-400" aria-hidden="true" />}</span>{tag}
              </button>
            );
          })}
          {!tags.length && <p className="p-3 text-center text-sm text-neutral-400">No tags are set up yet.</p>}
        </PopoverContent>
      </Popover>
    </div>
  );
}