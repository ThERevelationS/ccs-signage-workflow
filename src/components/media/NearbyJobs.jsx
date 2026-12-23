import { useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { jobDetail } from "./jobs";
import { errorText, mediaCall } from "./mediaClient";

const whereNow = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) reject(new Error("This device can't share its location."));
  else navigator.geolocation.getCurrentPosition(({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }), () => reject(new Error("Your location isn't available. Allow it for this site, then try again.")), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 });
});

// Location is only read when someone asks for it here.
export default function NearbyJobs({ onPick }) {
  const [state, setState] = useState({});
  const find = async () => {
    setState({ busy: true });
    try {
      setState(await mediaCall("nearby_jobs", await whereNow()));
    } catch (error) {
      setState({ error: errorText(error) });
    }
  };
  return (
    <div className="space-y-1.5">
      {!state.jobs && <Button variant="outline" className="h-11 w-full" disabled={state.busy} onClick={find}>{state.busy ? <Loader2 className="animate-spin" /> : <MapPin />}Find jobs near me</Button>}
      {state.error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      {state.jobs?.length === 0 && <p role="status" className="text-sm text-muted-foreground">No job has photos taken around here yet. Search for it below.</p>}
      {state.jobs?.length > 0 && (
        <ul aria-label="Jobs near you" className="divide-y rounded-lg border border-violet-300 dark:border-violet-700">
          {state.jobs.map((job) => <li key={job.id}><button type="button" onClick={() => onPick(job)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"><MapPin className="h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{job.client_name}</span><span className="block truncate text-xs text-muted-foreground">{jobDetail(job)}</span></span><span className="text-xs text-muted-foreground">{job.away_m} m away</span></button></li>)}
        </ul>
      )}
    </div>
  );
}