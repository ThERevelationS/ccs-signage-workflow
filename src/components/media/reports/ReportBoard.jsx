import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download, FileText, Loader2, Plus, TriangleAlert } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import JobPicker from "../JobPicker";
import { jobDetail } from "../jobs";
import { errorText, mediaCall } from "../mediaClient";
import { downloadPdf, fetchPdf, reportsKey } from "./pdfFiles";
import ReportEditor from "./ReportEditor";

const day = (at) => format(new Date(at), "MMM d, yyyy");

function ReportRow({ report, showJob, onOpen }) {
  const [busy, setBusy] = useState(false);
  const { title, last_file: file, job, saved_at, saved_by_name } = report;
  const download = async () => {
    setBusy(true);
    try {
      downloadPdf(await fetchPdf(file.id), title, file.version);
    } catch (error) {
      toast({ variant: "destructive", title: "The PDF couldn't be downloaded", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex items-center gap-1 p-2">
      <button type="button" onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
        <FileText className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{title}</span>
          {showJob && <span className="block truncate text-muted-foreground">{[job.client_name, jobDetail(job)].filter(Boolean).join(" · ")}</span>}
          <span className="block text-xs text-muted-foreground">{file ? `Version ${file.version} saved ${day(file.at)} by ${file.by}` : `No PDF yet. Changed ${day(saved_at)} by ${saved_by_name}`}</span>
        </span>
      </button>
      {file && <Button variant="ghost" size="icon" className="h-11 w-11" disabled={busy} onClick={download} aria-label={`Download ${title}, version ${file.version}`}>{busy ? <Loader2 className="animate-spin" /> : <Download />}</Button>}
    </li>
  );
}

export default function ReportBoard({ jobId }) {
  const [open, setOpen] = useState(null);
  const [picking, setPicking] = useState(false);
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: reportsKey(jobId), queryFn: ({ pageParam }) => mediaCall("reports", { ...(jobId ? { work_order_id: jobId } : {}), cursor: pageParam }), initialPageParam: null, getNextPageParam: (page) => page.next_cursor,
  });
  const start = () => (jobId ? setOpen({ jobId }) : setPicking(true));
  if (!data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Reports couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  const reports = data.pages.flatMap((page) => page.reports);
  return (
    <div className="space-y-3">
      {reports.length > 0 ? (
        <>
          <div className="flex justify-end"><Button className="h-10 bg-violet-600 text-white hover:bg-violet-700" onClick={start}><Plus />New report</Button></div>
          <ul className="divide-y rounded-xl border bg-background">{reports.map((report) => <ReportRow key={report.id} report={report} showJob={!jobId} onOpen={() => setOpen({ id: report.id })} />)}</ul>
          {hasNextPage && <Button variant="outline" className="h-11 w-full" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>{isFetchingNextPage && <Loader2 className="animate-spin" />}Show more</Button>}
        </>
      ) : <GalleryNotice icon={FileText} title="No reports yet" text="Put a job's photos, checklists and finished work into a PDF." action="New report" onAction={start} />}
      {picking && (
        <Dialog open onOpenChange={setPicking}>
          <DialogContent><DialogHeader><DialogTitle>Which job is the report about?</DialogTitle></DialogHeader><JobPicker onPick={(job) => { setPicking(false); setOpen({ jobId: job.id }); }} /></DialogContent>
        </Dialog>
      )}
      {open && <ReportEditor key={open.id || open.jobId} id={open.id} jobId={open.jobId} onClose={() => setOpen(null)} />}
    </div>
  );
}