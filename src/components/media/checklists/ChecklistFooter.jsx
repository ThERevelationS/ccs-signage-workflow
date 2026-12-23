import { useState } from "react";
import { CheckCircle2, FileText, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/components/ui/use-toast";
import { errorText } from "../mediaClient";
import { useAsk } from "../ui";
import { finishChecklist, removeChecklist, reopenChecklist, restoreChecklist } from "./checklistActions";
import { checklistTitle } from "./model";

// Finishing asks for a reason only when something required is missing, and only
// a manager can do it then.
export default function ChecklistFooter({ state, view, saving, onReport, onClose }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(null);
  const [problem, setProblem] = useState("");
  const { ask, dialog } = useAsk();
  const { checklist, can } = state;
  const left = view.missing.length;
  const run = async (work) => {
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const finish = () => run(async () => {
    await finishChecklist(state, reason || "");
    toast({ title: "Checklist finished", description: checklistTitle(checklist) });
    onClose();
  });
  const remove = async () => {
    const agreed = await ask({ title: "Take this checklist off the job?", text: "Its open tasks go with it. Photos, and tasks someone has started, stay on the job.", action: "Take it off" });
    if (!agreed) return;
    run(async () => {
      await removeChecklist(state);
      const undo = () => restoreChecklist(state).catch((error) => toast({ variant: "destructive", title: "It couldn't be brought back", description: errorText(error) }));
      toast({ title: "Checklist taken off the job", action: <ToastAction altText="Undo" onClick={undo}>Undo</ToastAction> });
      onClose();
    });
  };

  return (
    <div className="shrink-0 space-y-2 border-t px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
      {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{problem}</p>}
      {checklist.exception && <p className="text-sm text-muted-foreground">Finished without: {checklist.exception.missing.join(", ")}. {checklist.exception.by_name}: {checklist.exception.reason}</p>}
      {reason !== null && <Textarea autoFocus value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={2} placeholder="Why can it be finished like this?" aria-label="Reason for finishing with things missing" />}
      <div className="flex items-center gap-2">
        {can.remove && reason === null && <Button variant="ghost" size="icon" className="h-11 w-11 text-red-600" disabled={busy} onClick={remove} aria-label="Take this checklist off the job"><Trash2 /></Button>}
        {reason === null && <Button variant="ghost" className="h-11 px-2" disabled={busy || saving} onClick={onReport} aria-label="Make a PDF of this checklist"><FileText />PDF</Button>}
        <span className="min-w-0 flex-1 text-sm text-muted-foreground">
          {checklist.status === "done" ? <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />Finished{checklist.finished_by_name ? ` by ${checklist.finished_by_name}` : ""}</span> : left ? `${left} still needed` : "Everything required is here"}
        </span>
        {reason !== null && <Button variant="outline" className="h-11" onClick={() => setReason(null)}>Back</Button>}
        {checklist.status === "done"
          ? <Button variant="outline" className="h-11" disabled={busy} onClick={() => run(() => reopenChecklist(state))}>{busy && <Loader2 className="animate-spin" />}Reopen</Button>
          : left && reason === null
            ? can.finish_short && <Button variant="outline" className="h-11" disabled={saving} onClick={() => setReason("")}>Finish anyway</Button>
            : <Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={busy || saving || (left > 0 && reason.trim().length < 4)} onClick={finish}>{busy && <Loader2 className="animate-spin" />}Finish</Button>}
      </div>
      {dialog}
    </div>
  );
}