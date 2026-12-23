import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "../mediaClient";
import { allowWithoutProof } from "./taskActions";

// A manager can let one task finish without its proof, for a reason that stays
// on record.
export default function OverrideForm({ task }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });

  const allow = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: "" });
    try {
      await allowWithoutProof(task, { reason });
    } catch (error) {
      setState({ busy: false, error: errorText(error) });
    }
  };

  if (!open) return <Button variant="link" size="sm" className="mt-1 h-10 px-0 text-violet-700 dark:text-violet-300" onClick={() => setOpen(true)}>Let it finish without this</Button>;
  return (
    <form onSubmit={allow} className="mt-3 border-t pt-3">
      <Label htmlFor="override-reason">Why can it be finished without this?</Label>
      <Textarea id="override-reason" autoFocus value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} className="mt-1.5" />
      <p className="mt-1 text-xs text-muted-foreground">Your name and the reason stay on record.</p>
      {state.error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <div className="mt-2 flex gap-2">
        <Button type="submit" variant="outline" className="h-10" disabled={state.busy || reason.trim().length < 4}>Allow it</Button>
        <Button type="button" variant="ghost" className="h-10" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}