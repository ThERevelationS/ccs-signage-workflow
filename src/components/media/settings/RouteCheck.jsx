import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { jobDetail } from "../jobs";
import JobPicker from "../JobPicker";
import { errorText, mediaCall } from "../mediaClient";
import { Pick, Section } from "./SettingsPieces";
import { FILE_KINDS } from "./storageRules";

function Place({ title, place }) {
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="font-medium">{place.label}</p>
      {place.name && <p className="mt-0.5 break-words font-mono text-xs text-muted-foreground">{place.folder}/{place.name}</p>}
    </div>
  );
}

// Shows where a real job's file would go, using the choices on screen even
// before they're saved.
export default function RouteCheck({ draft }) {
  const [job, setJob] = useState(null);
  const [picking, setPicking] = useState(false);
  const [category, setCategory] = useState("photo_original");
  const [settled, setSettled] = useState(draft);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(draft), 500);
    return () => clearTimeout(timer);
  }, [draft]);
  const { data, error, isFetching } = useQuery({
    queryKey: ["media", "route", job?.id, category, settled],
    queryFn: () => mediaCall("route_preview", { work_order_id: job.id, category, storage: settled }),
    enabled: Boolean(job),
    placeholderData: (previous) => previous,
  });
  return (
    <Section title="Check where a file would go">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" className="h-10 justify-start overflow-hidden" onClick={() => setPicking(true)}><span className="truncate">{job ? [job.client_name, jobDetail(job)].filter(Boolean).join(" · ") : "Choose a job"}</span></Button>
        <Pick label="Kind of file" value={category} options={FILE_KINDS} onChange={setCategory} />
      </div>
      <div aria-live="polite" className="space-y-2">
        {isFetching && !data && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Checking" />}
        {error && <p className="text-sm text-red-700 dark:text-red-400">{errorText(error)}</p>}
        {data && !error && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Place title="Stored in" place={data.primary} />
              {data.copy ? <Place title="Second copy" place={data.copy} /> : <p className="self-center px-3 text-sm text-muted-foreground">No second copy</p>}
            </div>
            <p className="text-sm text-muted-foreground">Decided by: {data.policy}</p>
          </>
        )}
      </div>
      {picking && (
        <Dialog open onOpenChange={setPicking}>
          <DialogContent>
            <DialogHeader><DialogTitle>Choose a job to check</DialogTitle></DialogHeader>
            <JobPicker onPick={(picked) => { setJob(picked); setPicking(false); }} />
          </DialogContent>
        </Dialog>
      )}
    </Section>
  );
}