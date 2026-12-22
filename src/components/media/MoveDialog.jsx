import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { movePhotos } from "./bulk";
import JobPicker from "./JobPicker";
import { errorText } from "./mediaClient";

export default function MoveDialog({ ids, from, className, onClose, onMoved }) {
  const [busy, setBusy] = useState(false);
  const count = ids.length === 1 ? "this photo" : `${ids.length} photos`;

  const move = async (job) => {
    setBusy(true);
    try {
      const { moved, skipped } = await movePhotos(ids, job);
      toast({
        title: `Moved ${moved} ${moved === 1 ? "photo" : "photos"} to ${job.client_name}`,
        description: skipped ? `${skipped} added by other people stayed where they were.` : undefined,
      });
      onMoved(job);
    } catch (error) {
      toast({ variant: "destructive", title: "Nothing was moved", description: errorText(error) });
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle>Move {count}</DialogTitle>
          <DialogDescription>Choose the job {ids.length === 1 ? "it belongs" : "they belong"} to.</DialogDescription>
        </DialogHeader>
        <fieldset disabled={busy} className={busy ? "opacity-60" : undefined}><JobPicker onPick={move} except={from} /></fieldset>
      </DialogContent>
    </Dialog>
  );
}