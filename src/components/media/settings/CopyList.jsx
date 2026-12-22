import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { fileSize } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import { Section } from "./SettingsPieces";

const PLACES = { google_drive: "Google Drive", shop_server: "Shop server" };
const STATES = { queued: "Waiting", copying: "Copying", failed: "Failed" };

// Second copies that haven't finished. The original of each one is already
// safely stored, whatever this list says.
export default function CopyList() {
  const [busy, setBusy] = useState([]);
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["media", "copies"], queryFn: () => mediaCall("transfers"), staleTime: 10_000 });
  const items = data?.items || [];
  const retry = async (ids) => {
    setBusy(ids);
    try {
      const { items: results } = await mediaCall("transfers_retry", { ids });
      const failed = results.filter((item) => item.status === "failed");
      if (failed.length) toast({ variant: "destructive", title: `${failed.length} still didn't copy`, description: failed[0].last_error });
      await refetch();
    } catch (problem) {
      toast({ variant: "destructive", title: "Couldn't try again", description: errorText(problem) });
    } finally {
      setBusy([]);
    }
  };
  return (
    <Section
      title="Second copies in progress"
      text="The original is always stored first, so nothing here means a photo is missing."
      action={items.length > 0 && <Button variant="outline" size="sm" disabled={busy.length > 0} onClick={() => retry(items.slice(0, 10).map((item) => item.id))}><RotateCcw />Retry {items.length > 10 ? "first 10" : "all"}</Button>}
    >
      {isPending && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading copies" />}
      {error && <p className="text-sm text-red-700 dark:text-red-400">{errorText(error)}</p>}
      {data && !items.length && <p className="text-sm text-muted-foreground">Nothing is waiting.</p>}
      <ul className="max-h-80 divide-y overflow-y-auto">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{item.file_name} <span className="font-normal text-muted-foreground">{[item.client_name, fileSize(item.size_bytes)].filter(Boolean).join(" · ")}</span></p>
              <p className={item.status === "failed" ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}>{STATES[item.status]}, {PLACES[item.provider]}{item.last_error && `. ${item.last_error}`}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={`Retry ${item.file_name}`} disabled={busy.length > 0} onClick={() => retry([item.id])}>{busy.includes(item.id) ? <Loader2 className="animate-spin" /> : <RotateCcw />}</Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}