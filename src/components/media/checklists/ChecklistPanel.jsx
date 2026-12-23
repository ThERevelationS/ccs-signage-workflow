import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lazyPage } from "@/lib/lazyPage";
import { cn } from "@/lib/utils";
import { jobDetail } from "../jobs";
import { recheckTasks } from "../mediaCache";
import { errorText, mediaCall } from "../mediaClient";
import { newPart } from "../reports/reportModel";
import PickPhotos from "../tasks/PickPhotos";
import { ABOVE, SHEET } from "../ui";
import AddPhotos from "../upload/AddPhotos";
import ChecklistFooter from "./ChecklistFooter";
import ChecklistItem from "./ChecklistItem";
import ProgressBar from "./ProgressBar";
import { attachToItem } from "./checklistActions";
import { checklistKey } from "./checklistCache";
import { checklistTitle } from "./model";
import { useAnswers } from "./useAnswers";

const PhotoViewer = lazyPage(() => import("../viewer/PhotoViewer"));
const ReportEditor = lazyPage(() => import("../reports/ReportEditor"));
const NO_MORE = { available: false, loading: false, failed: false, load: () => {} };
const ONLY_NEW = "Use the camera here. This one needs a photo taken now.";

// Filling in one checklist. Adding or opening a photo takes this window's
// place, and closing that comes back here.
export default function ChecklistPanel({ id, notice, onClose }) {
  const [screen, setScreen] = useState({});
  const { data: state, error, refetch } = useQuery({ queryKey: checklistKey(id), queryFn: () => mediaCall("checklist_open", { checklist_id: id }), staleTime: 0 });
  const form = useAnswers(state);
  const back = () => setScreen({});

  if (state && screen.photo) {
    const photos = screen.photos;
    return <Suspense fallback={null}><PhotoViewer id={screen.photo} items={photos} total={photos.length} more={NO_MORE} onShow={(photo) => setScreen({ photo, photos })} onClose={back} /></Suspense>;
  }
  if (state && screen.report) return <Suspense fallback={null}><ReportEditor jobId={state.job.id} title={checklistTitle(state.checklist)} parts={screen.report} onClose={back} /></Suspense>;
  if (state && screen.pick) {
    return (
      <PickPhotos
        title={screen.pick.title} job={state.job} taken={state.photos[screen.pick.id] || []} onClose={back}
        onAttach={async (ids) => { await attachToItem({ checklist_id: id, item_id: screen.pick.id }, ids); recheckTasks(); }}
      />
    );
  }
  if (state && screen.add) {
    const { add } = screen;
    return (
      <AddPhotos
        job={state.job} task={{ work_order_id: state.job.id, checklist_id: id, item_id: add.id, text: add.title }} tags={add.tags} note={add.fresh ? ONLY_NEW : ""}
        onExisting={add.fresh ? undefined : () => setScreen({ pick: add })} onClose={back}
      />
    );
  }

  const done = state?.checklist.status === "done";
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }} className={cn(SHEET, ABOVE, "flex h-[92vh] max-w-2xl flex-col gap-0 overflow-hidden p-0")}>
        <DialogHeader className="shrink-0 space-y-1 border-b px-5 pb-3 pr-12 pt-5 text-left">
          <DialogTitle>{state ? checklistTitle(state.checklist) : "Checklist"}</DialogTitle>
          <DialogDescription>{state ? [state.job.client_name, jobDetail(state.job)].filter(Boolean).join(" · ") : "Opening"}</DialogDescription>
          {form.view && <ProgressBar done={form.view.done} total={form.view.total} />}
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto p-5">
          {notice && !done && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">{notice}</p>}
          {!state && !error && <Loader2 className="mx-auto h-7 w-7 animate-spin text-muted-foreground" aria-label="Opening the checklist" />}
          {!state && error && <div className="text-center text-sm"><p role="alert">{errorText(error)}</p><Button variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button></div>}
          {state && state.checklist.definition.sections.map((section) => {
            const items = section.items.filter((item) => form.view.items[item.id]?.active);
            if (!items.length) return null;
            const { done: have, total } = form.view.sections[section.id];
            return (
              <section key={section.id} aria-label={section.title}>
                <h3 className="mb-1 flex items-baseline justify-between gap-3 border-b pb-1.5 text-base font-semibold">
                  {section.title || "Checklist"}
                  {total > 0 && <span className="text-xs font-normal tabular-nums text-muted-foreground">{have} of {total}</span>}
                </h3>
                <ul className="divide-y">
                  {items.map((item) => (
                    <ChecklistItem
                      key={item.id} item={item} state={state} standing={form.view.items[item.id]} answer={form.answers[item.id]} waiting={form.waiting[item.id]} disabled={done}
                      onSave={(answer) => form.save(item.id, answer)} onRetry={() => form.retry(item.id)} onAdd={() => setScreen({ add: item })} onOpen={(photo, photos) => setScreen({ photo, photos })}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {state && <ChecklistFooter state={state} view={form.view} saving={Object.keys(form.waiting).length > 0} onReport={() => setScreen({ report: [newPart("checklist", { checklist_id: id })] })} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}