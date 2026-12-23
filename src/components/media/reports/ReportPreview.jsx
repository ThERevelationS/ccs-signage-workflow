import { Suspense, useEffect } from "react";
import { Download, FileText, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lazyPage } from "@/lib/lazyPage";
import GalleryNotice from "../gallery/GalleryNotice";
import { fileSize } from "../gallery/galleryModel";
import { downloadPdf } from "./pdfFiles";

export const PdfPages = lazyPage(() => import("./PdfPages"));

// Shows the PDF itself, so what is saved later is exactly what was seen here.
export default function ReportPreview({ pdf, title, filled }) {
  const { file, error, progress, key } = pdf;
  useEffect(() => { if (filled) pdf.make().catch(() => {}); }, [filled, key]);

  if (!filled) return <GalleryNotice icon={FileText} title="Nothing to preview yet" text="Add photos, a checklist or some text first." />;
  if (error) return <GalleryNotice role="alert" icon={TriangleAlert} title="The PDF couldn't be made" text={error} action="Try again" onAction={() => pdf.make().catch(() => {})} />;
  if (!file) {
    return (
      <div role="status" className="flex min-h-[45vh] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
        {progress?.total ? `Opening photos, ${progress.done} of ${progress.total}` : "Making the PDF"}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{file.pages} {file.pages === 1 ? "page" : "pages"}, {fileSize(file.blob.size)}</span>
        <Button variant="outline" className="h-10" onClick={() => downloadPdf(file.blob, title)}><Download />Download</Button>
      </div>
      {file.missed > 0 && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">{file.missed === 1 ? "1 photo" : `${file.missed} photos`} couldn&apos;t be opened. Their places in the PDF say so.</p>}
      <Suspense fallback={null}><PdfPages blob={file.blob} /></Suspense>
    </div>
  );
}