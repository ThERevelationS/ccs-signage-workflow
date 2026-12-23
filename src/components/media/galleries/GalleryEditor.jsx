import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { queryClientInstance as client } from "@/lib/query-client";
import { cn } from "@/lib/utils";
import { errorText, mediaCall } from "../mediaClient";
import PickPhotos from "../tasks/PickPhotos";
import Pick from "../templates/Pick";
import { ABOVE, SHEET, useAsk } from "../ui";
import GalleryLinks from "./GalleryLinks";
import GalleryPhotos from "./GalleryPhotos";

const NONE = "none";
const draftOf = ({ gallery, photos }) => ({ title: gallery.title || "", message: gallery.message || "", estimate_id: gallery.estimate_id || "", media_ids: photos.map((photo) => photo.id) });

function Form({ start, onClose }) {
  const [state, setState] = useState(start);
  const [draft, setDraft] = useState(() => draftOf(start));
  const [photos, setPhotos] = useState(start.photos);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [operation_id] = useState(() => crypto.randomUUID());
  const { ask, dialog } = useAsk();
  const { gallery, job, estimates, can } = state;
  const shared = gallery.status === "approved";
  const now = { ...draft, media_ids: photos.map((photo) => photo.id) };
  const dirty = !gallery.id || JSON.stringify(now) !== JSON.stringify(draftOf(state));

  const run = async (name, action, payload) => {
    setBusy(name);
    setProblem("");
    try {
      const next = await mediaCall(action, payload);
      client.invalidateQueries({ queryKey: ["media", "galleries"] });
      if (next.gallery) { setState(next); setDraft(draftOf(next)); setPhotos(next.photos); }
      return next;
    } catch (error) {
      setProblem(errorText(error));
      return null;
    } finally {
      setBusy("");
    }
  };
  const save = () => run("save", "gallery_save", { ...now, ...(gallery.id ? { gallery_id: gallery.id, version: gallery.version } : { operation_id, work_order_id: job.id }) });
  // Approving saves first, so what is approved is what is on screen.
  const approve = async () => {
    const ready = dirty ? await save() : state;
    if (ready && await run("approve", "gallery_approve", { gallery_id: ready.gallery.id, version: ready.gallery.version })) toast({ title: "The customer can see this gallery", description: job.client_name });
  };
  const remove = async () => {
    if (!await ask({ title: "Delete this gallery?", text: shared ? "The customer stops seeing it right away. The photos stay on the job." : "The photos stay on the job.", action: "Delete" })) return;
    if (await run("delete", "gallery_delete", { gallery_id: gallery.id })) onClose();
  };
  const leave = async () => { if (!dirty || (!photos.length && !draft.title) || await ask({ title: "Leave without saving?", text: "The changes to this gallery will be lost.", action: "Leave" })) onClose(); };

  if (picking) return <PickPhotos title="Add photos for the customer" job={job} taken={photos} onClose={() => setPicking(false)} onAttach={async (_ids, picked) => {
    const usable = picked.filter((photo) => photo.kind === "photo" && photo.parts.preview);
    setPhotos([...photos, ...usable].slice(0, 100));
    if (usable.length < picked.length) toast({ title: "Some were left out", description: "Galleries hold photos only, and only ones with a preview." });
  }} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className={cn(SHEET, ABOVE, "flex h-[92vh] max-w-3xl flex-col gap-0 overflow-hidden p-0")} onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader className="shrink-0 border-b px-5 pb-3 pr-12 pt-5 text-left">
          <DialogTitle>{gallery.id ? "Customer gallery" : "New customer gallery"}</DialogTitle>
          <DialogDescription>{shared ? `${gallery.approved_by_name} approved this. The customer can see it.` : "Only staff can see this until a manager approves it."}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {shared && gallery.customer_id !== job.customer_id && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">This job now belongs to a different customer, so nobody outside can see this gallery. Save and approve it again to share it.</p>}
          <GalleryLinks job={job} estimateId={draft.estimate_id} shared={shared} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div><Label htmlFor="gallery-title">Title</Label><Input id="gallery-title" className="mt-1 h-11" value={draft.title} maxLength={120} placeholder="Your finished sign" onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div>
            <div><Label>Estimate</Label><Pick className="mt-1" label="Estimate" value={draft.estimate_id || NONE} onChange={(value) => setDraft({ ...draft, estimate_id: value === NONE ? "" : value })} options={[{ value: NONE, label: "Not linked" }, ...[...estimates].sort((a, b) => Number(b.on_job) - Number(a.on_job)).map((estimate) => ({ value: estimate.id, label: [estimate.number, estimate.name].filter(Boolean).join(" · ") || "Untitled estimate" }))]} /></div>
          </div>
          <div><Label htmlFor="gallery-message">Message to the customer (optional)</Label><Textarea id="gallery-message" className="mt-1" rows={2} maxLength={1000} value={draft.message} onChange={(event) => setDraft({ ...draft, message: event.target.value })} /></div>
          <GalleryPhotos photos={photos} onChange={setPhotos} onAdd={() => setPicking(true)} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          {problem && <p role="alert" className="w-full text-sm text-red-700 dark:text-red-400">{problem}</p>}
          {gallery.id && <Button variant="ghost" className="mr-auto h-11 text-red-600" disabled={Boolean(busy)} onClick={remove}>Delete</Button>}
          {shared && !dirty && <Button variant="outline" className="ml-auto h-11" disabled={Boolean(busy)} onClick={() => run("hide", "gallery_hide", { gallery_id: gallery.id })}>Stop sharing</Button>}
          {dirty && <Button variant="outline" className="ml-auto h-11" disabled={Boolean(busy) || !draft.title.trim()} onClick={save}>{busy === "save" && <Loader2 className="animate-spin" />}{shared ? "Save and stop sharing" : "Save"}</Button>}
          {can.approve && (dirty || !shared) && <Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={Boolean(busy) || !photos.length || !draft.title.trim()} onClick={approve}>{busy === "approve" && <Loader2 className="animate-spin" />}Approve and share</Button>}
          {!can.approve && !shared && gallery.id && !dirty && <span className="text-sm text-muted-foreground">Waiting for a manager to approve</span>}
        </div>
        {dialog}
      </DialogContent>
    </Dialog>
  );
}

// `ids` are photos someone already selected for a new gallery.
export default function GalleryEditor({ id, jobId, ids = [], onClose }) {
  const { data, error } = useQuery({ queryKey: ["media", "gallery", id || jobId, ids], queryFn: () => mediaCall("gallery_open", id ? { gallery_id: id } : { work_order_id: jobId, ids }), gcTime: 0, staleTime: Infinity, retry: false });
  if (data) return <Form start={data} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={ABOVE}>
        <DialogHeader><DialogTitle>Customer gallery</DialogTitle><DialogDescription>{error ? errorText(error) : "Opening"}</DialogDescription></DialogHeader>
        {!error && <Loader2 className="mx-auto h-7 w-7 animate-spin text-muted-foreground" aria-hidden="true" />}
      </DialogContent>
    </Dialog>
  );
}