import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, RotateCcw, TriangleAlert } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { fileSize } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import CopyList from "../settings/CopyList";
import { retryUploads } from "../upload/uploadManager";
import { useUploads } from "../upload/useUploads";
import { storageAdvice } from "./storageAdvice";

const STORED = { photo: "Photos", video: "Videos", report: "Report PDFs" };
const big = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : fileSize(bytes) || "0 MB");
const Section = ({ title, children }) => <section className="rounded-xl border bg-background p-4"><h2 className="mb-2 text-base font-semibold">{title}</h2>{children}</section>;

function Provider({ place }) {
  const share = place.limit_bytes ? Math.min(100, (place.used_bytes / place.limit_bytes) * 100) : 0;
  let state = place.connected ? "Working" : "Not connected";
  if (place.key === "shop_server" && !place.online) state = place.last_seen_ms ? `Offline, last seen ${formatDistanceToNow(place.last_seen_ms, { addSuffix: true })}` : "Never connected";
  else if (place.key === "shop_server" && !place.folders) state = "Online, but no shared folder is set up";
  const Icon = place.connected ? CheckCircle2 : CircleAlert;
  return (
    <li className="space-y-1.5 py-3 text-sm first:pt-0 last:pb-0">
      <p className="flex flex-wrap items-center gap-2"><Icon className={`h-4 w-4 ${place.connected ? "text-emerald-600" : place.in_use ? "text-red-600" : "text-muted-foreground"}`} aria-hidden="true" /><span className="font-medium">{place.label}</span><span className="text-muted-foreground">{state}{place.in_use ? "" : ", not in use"}</span></p>
      {place.limit_bytes > 0 && (
        <>
          <div role="progressbar" aria-label={`${place.label} space used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)} className="h-2 max-w-md overflow-hidden rounded-full bg-muted"><div className={`h-full ${share > 90 ? "bg-red-600" : "bg-violet-600"}`} style={{ width: `${share}%` }} /></div>
          <p className="text-muted-foreground">{big(place.used_bytes)} of {big(place.limit_bytes)} used</p>
        </>
      )}
      {place.key === "app" && <p className="text-muted-foreground">Uses the workspace&apos;s monthly credits. The app can&apos;t see how many are left; uploads say so when they run out.</p>}
    </li>
  );
}

export default function StorageHealth() {
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ["media", "health"], queryFn: () => mediaCall("storage_health"), staleTime: 0 });
  const uploads = useUploads();
  if (!data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Storage health couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  const problems = storageAdvice(data, uploads);
  const act = { retry: retryUploads };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Checked at {format(new Date(data.checked_at), "h:mm a")}</span>
        <Button variant="outline" className="h-10" disabled={isFetching} onClick={() => refetch()}><RotateCcw className={isFetching ? "animate-spin" : ""} />Check again</Button>
      </div>
      <Section title={problems.length ? "Needs attention" : "Nothing needs attention"}>
        {!problems.length && <p className="text-sm text-muted-foreground">Every photo in the app has its original stored, and no copy has failed.</p>}
        <ul className="divide-y">
          {problems.map((problem) => (
            <li key={problem.title} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <TriangleAlert className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div className="min-w-60 flex-1 text-sm"><p className="font-medium">{problem.title}</p><p className="text-muted-foreground">{problem.text}</p></div>
              {problem.act && <Button variant="outline" className="h-10" onClick={act[problem.act]}>Retry uploads</Button>}
              {problem.settings && data.can_manage && <Button asChild variant="outline" className="h-10"><Link to="/AdminSettings?tab=photos">Storage settings</Link></Button>}
            </li>
          ))}
        </ul>
      </Section>
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Where photos are kept">
          <p className="mb-3 text-sm text-muted-foreground">New photos go to {data.route.photos}{data.route.copy ? `, with a second copy on ${data.route.copy}` : ", with no second copy"}, unless a job or customer has its own rule.</p>
          <ul className="divide-y">{data.providers.map((place) => <Provider key={place.key} place={place} />)}</ul>
        </Section>
        <Section title="What is stored">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm tabular-nums">
            {data.stored.map((row) => <div key={row.kind} className="contents"><dt className="text-muted-foreground">{STORED[row.kind]}</dt><dd>{row.count.toLocaleString()}, {big(row.bytes)}</dd></div>)}
            {!data.stored.length && <div className="contents"><dt className="text-muted-foreground">Photos</dt><dd>None yet</dd></div>}
            <dt className="text-muted-foreground">Second copies made</dt><dd>{data.copies.verified.toLocaleString()}</dd>
            <dt className="text-muted-foreground">Copies waiting</dt><dd>{data.copies.waiting.toLocaleString()}</dd>
            <dt className="text-muted-foreground">Copies failed</dt><dd>{data.copies.failed.toLocaleString()}</dd>
            <dt className="text-muted-foreground">Largest file</dt><dd>{big(data.limits.photo_bytes)} per photo, {big(data.limits.video_bytes)} per video</dd>
          </dl>
        </Section>
      </div>
      {data.can_manage && (data.copies.waiting > 0 || data.copies.failed > 0) && <CopyList />}
    </div>
  );
}