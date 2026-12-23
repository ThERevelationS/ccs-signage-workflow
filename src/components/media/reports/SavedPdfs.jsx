import { Suspense, useState } from "react";
import { ChevronLeft, Download, FileText, Loader2, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import GalleryNotice from "../gallery/GalleryNotice";
import { fileSize } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import { downloadPdf, fetchPdf } from "./pdfFiles";
import { PdfPages } from "./ReportPreview";

const about = ({ made_at, made_by_name, pages, size_bytes }) => [format(new Date(made_at), "MMM d, yyyy, h:mm a"), made_by_name, `${pages} ${pages === 1 ? "page" : "pages"}`, fileSize(size_bytes)].filter(Boolean).join(" · ");

// Every PDF saved from this report. Later changes never reach them.
export default function SavedPdfs({ files, ask, onRemoved }) {
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState("");
  const run = async (file, work) => {
    setBusy(file.id);
    try {
      await work();
    } catch (error) {
      toast({ variant: "destructive", title: "That didn't work", description: errorText(error) });
    } finally {
      setBusy("");
    }
  };
  const remove = async (file) => {
    if (!await ask({ title: `Delete version ${file.version}?`, text: "This PDF can't be brought back. The report and its photos stay.", action: "Delete" })) return;
    run(file, async () => {
      await mediaCall("report_file_delete", { file_id: file.id });
      onRemoved(file.id);
    });
  };

  if (viewing) {
    const { file, blob } = viewing;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" className="h-10 px-2" onClick={() => setViewing(null)}><ChevronLeft />Saved PDFs</Button>
          <span className="text-sm font-medium">Version {file.version}</span>
          <Button variant="outline" className="h-10" onClick={() => downloadPdf(blob, file.title, file.version)}><Download />Download</Button>
        </div>
        <Suspense fallback={null}><PdfPages blob={blob} /></Suspense>
      </div>
    );
  }
  if (!files.length) return <GalleryNotice icon={FileText} title="No PDFs saved yet" text="Save PDF keeps a copy with this job. Each one stays as it was, whatever changes later." />;
  return (
    <ul className="divide-y rounded-xl border bg-background">
      {files.map((file) => (
        <li key={file.id} className="flex items-center gap-1 p-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => run(file, async () => setViewing({ file, blob: await fetchPdf(file.id) }))} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
            {busy === file.id ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-label="Working" /> : <FileText className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />}
            <span className="min-w-0"><span className="block truncate font-medium">Version {file.version}: {file.title}</span><span className="block text-xs text-muted-foreground">{about(file)}</span></span>
          </button>
          <Button variant="ghost" size="icon" className="h-11 w-11" disabled={Boolean(busy)} aria-label={`Download version ${file.version}`} onClick={() => run(file, async () => downloadPdf(await fetchPdf(file.id), file.title, file.version))}><Download /></Button>
          {file.removable && <Button variant="ghost" size="icon" className="h-11 w-11 text-red-600" disabled={Boolean(busy)} aria-label={`Delete version ${file.version}`} onClick={() => remove(file)}><Trash2 /></Button>}
        </li>
      ))}
    </ul>
  );
}