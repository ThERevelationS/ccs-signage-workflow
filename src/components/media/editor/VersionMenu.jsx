import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Loader2 } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/use-toast";
import { errorText, mediaCall } from "../mediaClient";
import { DARK_MENU, ToolButton } from "../ui";

// Every save is kept. Choosing one brings it into the editor, where it only
// becomes the current version once it's saved.
export default function VersionMenu({ asset, current, onRestore }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(0);
  const { data, error, isLoading } = useQuery({
    queryKey: ["media", "versions", asset.id, current],
    queryFn: () => mediaCall("annotation_versions", { media_id: asset.id }),
    enabled: open,
  });
  const restore = async (version) => {
    setLoading(version);
    try {
      onRestore((await mediaCall("annotation_open", { media_id: asset.id, version })).document);
      toast({ title: `Showing version ${version}`, description: "Save to make it the current one, or undo to go back." });
      setOpen(false);
    } catch (problem) {
      toast({ variant: "destructive", title: "That version couldn't be opened", description: errorText(problem) });
    } finally {
      setLoading(0);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><ToolButton icon={History} label="Earlier versions" /></PopoverTrigger>
      <PopoverContent align="end" className={`max-h-96 w-72 overflow-y-auto p-1.5 ${DARK_MENU}`}>
        {isLoading && <Loader2 className="mx-auto my-4 h-5 w-5 animate-spin" aria-label="Loading versions" />}
        {error && <p className="p-3 text-sm">{errorText(error)}</p>}
        {data?.versions.map(({ version, saved_by_name, saved_at, object_count }) => (
          <button key={version} type="button" disabled={Boolean(loading)} onClick={() => restore(version)} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-neutral-800 disabled:opacity-60">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Version {version}{version === data.current && <span className="ml-1.5 text-xs font-normal text-violet-300">Current</span>}</span>
              <span className="block truncate text-xs text-neutral-400">{saved_by_name}, {format(parseISO(saved_at), "MMM d 'at' h:mm a")} · {object_count} {object_count === 1 ? "mark" : "marks"}</span>
            </span>
            {loading === version && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}