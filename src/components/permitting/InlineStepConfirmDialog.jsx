import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Every card action lands here first: the date is chosen deliberately and the
// save only happens on confirm, so a stray click can never complete a step.
const HINTS = {
  checkbox: "Marks this step complete and records the date below.",
  submitted_date: "Records the filing date and starts the submission workflow.",
  permit_received_date: "Records when the office issued the permit. This does not close the permit.",
  followup_date: "Does not record office contact — it only schedules the next follow-up reminder.",
};

const CONFIRM_LABELS = {
  checkbox: "Mark complete",
  submitted_date: "Record submission",
  permit_received_date: "Record received",
  followup_date: "Save follow-up",
};

const reminderDate = (dateKey, step) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ""))) return "";
  const days = Number(step.followup_interval_days) || 14;
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function InlineStepConfirmDialog({ line, step, today, busy, error, onConfirm, onClose }) {
  const [date, setDate] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(String(today || "")) ? String(today) : new Date().toISOString().slice(0, 10)));
  const isCheckbox = step.type === "checkbox";
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const nextReminder = step.type === "followup_date" ? reminderDate(date, step) : "";

  const submit = (event) => {
    event.preventDefault();
    if (!dateOk || busy) return;
    onConfirm(date);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent hideClose={busy} className="bg-slate-50 border-slate-400 [&_input:not([type=checkbox])]:border-slate-500 [&_input:not([type=checkbox])]:bg-white [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-sky-800 w-[calc(100vw_-_2rem)] max-w-md">
        <DialogHeader className="rounded border-l-4 border-sky-800 bg-[#dce8ed] px-3 py-2">
          <DialogTitle>{step.name || "Permit step"}</DialogTitle>
          <DialogDescription>{line.row_name || line.office_type || "Permit"} · {line.locality_name || "Office not set"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-semibold text-slate-900">
            {isCheckbox ? "Completion date" : "Date to record"}
            <input type="date" value={date} disabled={busy} autoFocus
              className="mt-1 block min-h-11 w-full rounded border px-3 text-base"
              onChange={(event) => setDate(event.target.value)} />
          </label>
          <p className="text-sm text-slate-700">{HINTS[step.type] || "Records this step."}</p>
          {nextReminder && dateOk && (
            <p className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
              Next follow-up reminder: <strong>{nextReminder}</strong>
            </p>
          )}
          <p className="rounded border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            Nothing is saved until you confirm.
          </p>
          {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button type="submit" className="w-full" disabled={busy || !dateOk}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {busy ? "Saving..." : `${CONFIRM_LABELS[step.type] || "Confirm"} · ${dateOk ? date : "pick a date"}`}
            </Button>
            <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={onClose}>Cancel</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}