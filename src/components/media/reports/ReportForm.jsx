import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { jobDetail } from "../jobs";
import { errorText, mediaCall } from "../mediaClient";
import Choice from "../tasks/Choice";
import PickPhotos from "../tasks/PickPhotos";
import { ABOVE, SHEET, useAsk } from "../ui";
import { downloadPdf, reportsChanged, storePdf } from "./pdfFiles";
import ReportContents from "./ReportContents";
import { byDate, hasContent, MOST_PHOTOS, photosOf } from "./reportModel";
import ReportPreview from "./ReportPreview";
import SavedPdfs from "./SavedPdfs";
import { usePdf } from "./usePdf";

const draftOf = ({ title, look, sections }) => ({ title, look, sections });
const byId = (photos) => new Map(photos.map((photo) => [photo.id, photo]));

export default function ReportForm({ start, title, onClose }) {
  const [state, setState] = useState(start);
  const [assets, setAssets] = useState(() => byId(start.photos));
  // Photos picked for a new report start in the order they were taken.
  const [draft, setDraft] = useState(() => (start.report.id ? draftOf(start.report) : {
    title: title || "Photo report", look: start.report.look, sections: start.report.sections.map((part) => (part.photos ? { ...part, photos: byDate(part.photos, byId(start.photos)) } : part)),
  }));
  const [files, setFiles] = useState(start.files);
  const [view, setView] = useState("contents");
  const [picking, setPicking] = useState("");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [operation_id] = useState(() => crypto.randomUUID());
  const { ask, dialog } = useAsk();
  const { report, job, can } = state;
  const pdf = usePdf(draft, job.id);
  const dirty = !report.id || JSON.stringify(draft) !== JSON.stringify(draftOf(report));
  const filled = draft.sections.some(hasContent);
  const ready = Boolean(draft.title.trim()) && !busy;

  const edit = useCallback((id, values) => setDraft((now) => ({
    ...now, sections: now.sections.map((part) => (part.id === id ? { ...part, ...(typeof values === "function" ? values(part) : values) } : part)),
  })), []);

  const run = async (name, work) => {
    setBusy(name);
    setProblem("");
    try {
      return await work();
    } catch (error) {
      setProblem(errorText(error));
      return null;
    } finally {
      setBusy("");
    }
  };
  const save = async () => {
    const { report: saved } = await mediaCall("report_save", { ...draft, ...(report.id ? { report_id: report.id, revision: report.revision } : { operation_id, work_order_id: job.id }) });
    setState((now) => ({ ...now, report: saved }));
    // Anything typed while it was being saved is kept.
    setDraft((now) => (now === draft ? draftOf(saved) : now));
    reportsChanged();
    return saved;
  };
  const savePdf = () => run("pdf", async () => {
    const made = await pdf.make();
    const { missed } = made;
    if (missed && !await ask({ title: `${missed === 1 ? "1 photo" : `${missed} photos`} couldn't be opened`, text: "Their places in the PDF will say so. You can also try again later.", action: "Save anyway", danger: false })) return;
    const { id } = dirty ? await save() : report;
    const file = await storePdf(id, made);
    setFiles((known) => [file, ...known.filter((one) => one.id !== file.id)]);
    reportsChanged();
    toast({ title: `Version ${file.version} is saved with this job`, action: <ToastAction altText="Download" onClick={() => downloadPdf(made.blob, file.title, file.version)}>Download</ToastAction> });
  });
  const remove = async () => {
    const saved = files.length === 1 ? "Its saved PDF goes with it. " : files.length ? `Its ${files.length} saved PDFs go with it. ` : "";
    if (!await ask({ title: "Delete this report?", text: `${saved}The photos stay on the job.`, action: "Delete" })) return;
    if (!await run("delete", () => mediaCall("report_delete", { report_id: report.id }))) return;
    reportsChanged();
    onClose();
  };
  const leave = async () => { if (!dirty || !filled || await ask({ title: "Leave without saving?", text: "The changes to this report will be lost.", action: "Leave" })) onClose(); };

  const part = picking && draft.sections.find((one) => one.id === picking);
  if (part) {
    const compare = part.kind === "compare";
    const add = async (_ids, picked) => {
      const held = compare ? part.photos.filter(({ id }) => assets.has(id)) : part.photos;
      const usable = picked.filter((photo) => photo.has_tile && (!compare || photo.kind === "photo")).slice(0, (compare ? 2 : MOST_PHOTOS) - held.length);
      setAssets((known) => new Map([...known, ...byId(usable)]));
      edit(part.id, { photos: [...held, ...byDate(photosOf(usable.map(({ id }) => id)), byId(usable))] });
      if (usable.length < picked.length) toast({ title: "Some were left out", description: compare ? "This part compares two photos." : `One part holds ${MOST_PHOTOS} photos, and only ones with a picture to print.` });
    };
    return <PickPhotos title={compare ? "Choose the photos to compare" : "Add photos to the report"} job={job} taken={part.photos} onClose={() => setPicking("")} onAttach={add} />;
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent
        className={cn(SHEET, ABOVE, "flex h-[94vh] max-w-5xl flex-col gap-0 overflow-hidden p-0")} onInteractOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }}
      >
        <DialogHeader className="shrink-0 space-y-1 border-b px-5 pb-3 pr-12 pt-5 text-left">
          <DialogTitle>{report.id ? report.title : "New report"}</DialogTitle>
          <DialogDescription>{[job.client_name, jobDetail(job)].filter(Boolean).join(" · ")}</DialogDescription>
          <Choice className="!mt-3 max-w-md" label="Show" value={view} onChange={setView} options={[{ value: "contents", label: "Contents" }, { value: "preview", label: "Preview" }, { value: "saved", label: "PDFs", count: files.length }]} />
        </DialogHeader>
        <div data-scroller className="min-h-0 flex-1 overflow-y-auto bg-muted/40">
          {view === "contents" && <ReportContents draft={draft} setDraft={setDraft} state={state} assets={assets} onEdit={edit} onPick={setPicking} />}
          {view === "preview" && <div className="p-5"><ReportPreview pdf={pdf} title={draft.title} filled={filled} /></div>}
          {view === "saved" && <div className="p-5"><SavedPdfs files={files} ask={ask} onRemoved={(id) => { setFiles((known) => known.filter((one) => one.id !== id)); reportsChanged(); }} /></div>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          {problem && (
            <p role="alert" className="w-full text-sm text-red-700 dark:text-red-400">
              {problem} {pdf.file && <button type="button" className="font-medium underline underline-offset-2" onClick={() => downloadPdf(pdf.file.blob, draft.title)}>Download the PDF to this device</button>}
            </p>
          )}
          {report.id && can.remove && <Button variant="ghost" className="h-11 text-red-600" disabled={Boolean(busy)} onClick={remove}>Delete</Button>}
          <span role="status" className="ml-auto text-sm text-muted-foreground">{busy === "pdf" && (pdf.progress?.total ? `Opening photos, ${pdf.progress.done} of ${pdf.progress.total}` : "Saving the PDF")}</span>
          {dirty && <Button variant="outline" className="h-11" disabled={!ready} onClick={() => run("save", save)}>{busy === "save" && <Loader2 className="animate-spin" />}Save</Button>}
          <Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={!ready || !filled} onClick={savePdf}>{busy === "pdf" && <Loader2 className="animate-spin" />}Save PDF</Button>
        </div>
        {dialog}
      </DialogContent>
    </Dialog>
  );
}