import { useState } from "react";
import { Loader2, ChevronLeft, ChevronRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PermitTaskComposer from "./PermitTaskComposer";

// Three short stages, one idea each: what happened, the application and fee
// details, then what happens next. Nothing is written until the last confirm.
const STAGES = ["Record", "Application & fees", "Follow-up & task"];

const HINTS = {
  checkbox: "Marks this step complete. Recorded dates can never be in the future.",
  submitted_date: "Records the filing date and starts the submission workflow.",
  permit_received_date: "Records when the office issued the permit. This does not close the permit.",
  followup_date: "Does not record office contact — it schedules the next chase date.",
};

const METHODS = [["", "Not recorded"], ["portal", "Online portal"], ["email", "Email"], ["fax", "Fax"], ["in_person", "In person"], ["mail", "Mail"], ["other", "Other"]];
const FEE_STATUSES = [["", "Not recorded"], ["due", "Due"], ["paid", "Paid"], ["waived", "Waived"]];

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
const fieldClass = "mt-1 block min-h-11 w-full rounded border px-3 text-base";
const selectClass = "mt-1 block min-h-11 w-full rounded border bg-white px-2 text-base";

export default function PermitStepWalkthrough({ line, step, today, users, busy, error, onSave, onClose }) {
  const [stage, setStage] = useState(0);
  const [date, setDate] = useState(isDate(today) ? today : new Date().toISOString().slice(0, 10));
  const [assignee, setAssignee] = useState(line.assigned_to || "");
  const [reference, setReference] = useState(line.application_reference_number || "");
  const [confirmation, setConfirmation] = useState(line.confirmation_number || "");
  const [method, setMethod] = useState(line.submission_method || "");
  const [feeAmount, setFeeAmount] = useState(line.jurisdiction_fee_amount ?? "");
  const [feeStatus, setFeeStatus] = useState(line.jurisdiction_fee_status || "");
  const [feePaidDate, setFeePaidDate] = useState(line.jurisdiction_fee_paid_date || "");
  const [followUpDate, setFollowUpDate] = useState(line.follow_up_date || "");
  const [nextAction, setNextAction] = useState(line.next_action || "");
  const [task, setTask] = useState({ text: "", assignee: line.assigned_to || "", dueDate: "" });
  const [done, setDone] = useState(null);

  const owners = [...new Set((users || []).map((user) => user.full_name || user.email).filter(Boolean))].sort();
  const dateOk = isDate(date) && date <= today;

  const submit = async () => {
    if (!dateOk || busy) return;
    const lineFields = {};
    const put = (field, value, original) => {
      if (String(value ?? "") !== String(original ?? "")) lineFields[field] = value;
    };
    put("assigned_to", assignee, line.assigned_to);
    put("application_reference_number", reference.trim(), line.application_reference_number);
    put("confirmation_number", confirmation.trim(), line.confirmation_number);
    put("submission_method", method || null, line.submission_method);
    put("jurisdiction_fee_amount", feeAmount === "" ? null : Number(feeAmount), line.jurisdiction_fee_amount);
    put("jurisdiction_fee_status", feeStatus || null, line.jurisdiction_fee_status);
    put("jurisdiction_fee_paid_date", feeStatus === "paid" ? (feePaidDate || date) : null, line.jurisdiction_fee_paid_date);
    put("follow_up_date", followUpDate || null, line.follow_up_date);
    put("next_action", nextAction.trim(), line.next_action);
    const result = await onSave({ date, lineFields, task: task.text.trim() ? task : null });
    if (result) setDone(result);
  };

  const stageBody = [
    <div key="record" className="space-y-3">
      <div>
        <label htmlFor="walkthrough-date" className="text-sm font-semibold text-slate-900">Date</label>
        <input id="walkthrough-date" type="date" value={date} max={today} disabled={busy} autoFocus
          className={fieldClass} onChange={(event) => setDate(event.target.value)} />
        {!dateOk && <p className="mt-1 text-xs font-semibold text-red-700">Pick today or an earlier date.</p>}
      </div>
      <div>
        <label htmlFor="walkthrough-owner" className="text-sm font-semibold text-slate-900">This permit belongs to</label>
        <select id="walkthrough-owner" value={assignee} disabled={busy} className={selectClass}
          onChange={(event) => setAssignee(event.target.value)}>
          <option value="">Unassigned</option>
          {owners.map((owner) => <option key={owner} value={owner}>{owner}</option>)}
        </select>
        <p className="mt-1 text-xs text-slate-600">Whoever owns this line shows up in their assigned permits.</p>
      </div>
      <p className="rounded border-l-4 border-sky-700 bg-sky-50 px-3 py-2 text-sm text-slate-800">{HINTS[step.type] || "Records this step."}</p>
    </div>,
    <div key="details" className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="walkthrough-ref" className="text-sm font-semibold text-slate-900">Application #</label>
          <input id="walkthrough-ref" type="text" value={reference} disabled={busy} className={fieldClass}
            placeholder="Office reference / case #" onChange={(event) => setReference(event.target.value)} />
        </div>
        <div>
          <label htmlFor="walkthrough-conf" className="text-sm font-semibold text-slate-900">Confirmation #</label>
          <input id="walkthrough-conf" type="text" value={confirmation} disabled={busy} className={fieldClass}
            placeholder="Receipt / confirmation" onChange={(event) => setConfirmation(event.target.value)} />
        </div>
      </div>
      <div>
        <label htmlFor="walkthrough-method" className="text-sm font-semibold text-slate-900">Submitted by</label>
        <select id="walkthrough-method" value={method} disabled={busy} className={selectClass}
          onChange={(event) => setMethod(event.target.value)}>
          {METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="walkthrough-fee" className="text-sm font-semibold text-slate-900">Jurisdiction fee</label>
          <input id="walkthrough-fee" type="number" inputMode="decimal" min="0" step="0.01" value={feeAmount} disabled={busy}
            className={fieldClass} placeholder="0.00" onChange={(event) => setFeeAmount(event.target.value)} />
        </div>
        <div>
          <label htmlFor="walkthrough-fee-status" className="text-sm font-semibold text-slate-900">Fee status</label>
          <select id="walkthrough-fee-status" value={feeStatus} disabled={busy} className={selectClass}
            onChange={(event) => setFeeStatus(event.target.value)}>
            {FEE_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      {feeStatus === "paid" && (
        <div>
          <label htmlFor="walkthrough-fee-paid" className="text-sm font-semibold text-slate-900">Fee paid on</label>
          <input id="walkthrough-fee-paid" type="date" value={feePaidDate || date} max={today} disabled={busy}
            className={fieldClass} onChange={(event) => setFeePaidDate(event.target.value)} />
        </div>
      )}
    </div>,
    <div key="followup" className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="walkthrough-followup" className="text-sm font-semibold text-slate-900">Follow-up date</label>
          <input id="walkthrough-followup" type="date" value={followUpDate} min={today} disabled={busy}
            className={fieldClass} onChange={(event) => setFollowUpDate(event.target.value)} />
          <p className="mt-1 text-xs text-slate-600">Scheduled ahead — this is the chase date, not a recorded date.</p>
        </div>
        <div>
          <label htmlFor="walkthrough-next" className="text-sm font-semibold text-slate-900">Next action</label>
          <input id="walkthrough-next" type="text" value={nextAction} disabled={busy} className={fieldClass}
            placeholder="e.g. Call the office Friday" onChange={(event) => setNextAction(event.target.value)} />
        </div>
      </div>
      <PermitTaskComposer value={task} onChange={setTask} users={users} today={today} />
    </div>,
  ][stage];

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent hideClose={busy} className="bg-slate-50 border-slate-400 [&_input:not([type=checkbox])]:border-slate-500 [&_input:not([type=checkbox])]:bg-white [&_select]:border-slate-500 [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-sky-800 max-h-[92dvh] w-[calc(100vw_-_2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="rounded border-l-4 border-sky-800 bg-[#dce8ed] px-3 py-2">
          <DialogTitle className="break-words">{step.name || "Permit step"}</DialogTitle>
          <DialogDescription>{line.row_name || line.office_type || "Permit"} · {line.locality_name || "Office not set"}</DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 rounded border-l-4 border-emerald-600 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
              <Check className="h-4 w-4" /> Recorded {date}
            </p>
            {done.taskError && <p role="alert" className="rounded bg-amber-50 p-2 text-sm text-amber-900">{done.taskError}</p>}
            <Button className="w-full" onClick={onClose}>Done</Button>
          </div>
        ) : (
          <>
            <ol className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide">
              {STAGES.map((label, index) => (
                <li key={label} className={`flex-1 rounded border px-2 py-1 text-center ${index === stage ? "border-sky-800 bg-sky-100 text-sky-900" : index < stage ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-500"}`}>
                  {index + 1}. {label}
                </li>
              ))}
            </ol>
            {stageBody}
            {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
            <DialogFooter className="flex-col gap-2 sm:flex-col">
              {stage < STAGES.length - 1 ? (
                <Button type="button" className="w-full" disabled={busy || (stage === 0 && !dateOk)} onClick={() => setStage(stage + 1)}>
                  Next: {STAGES[stage + 1]} <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
                <Button type="button" className="w-full" disabled={busy || !dateOk} onClick={submit}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                  {busy ? "Saving..." : `Confirm · record ${date}`}
                </Button>
              )}
              <div className="flex w-full gap-2">
                {stage > 0 && (
                  <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => setStage(stage - 1)}>
                    <ChevronLeft className="mr-1 h-4 w-4" /> Back
                  </Button>
                )}
                <Button type="button" variant="ghost" className="flex-1" disabled={busy} onClick={onClose}>Cancel</Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}