import { useRef, useState } from "react";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getPermitLineRecommendation, isStepComplete } from "./permitQueue";

const dateTypes = new Set(["submitted_date", "followup_date", "permit_received_date"]);
const stepName = step => step.name || "Permit step";
const valueOf = step => step.type === "checkbox" ? !!step.checked : step.value || "";

// The button label belongs to the step it sits under — no hunting for the action.
const actionLabel = step => step.type === "submitted_date" ? "Record submission"
  : step.type === "permit_received_date" ? "Record received date"
    : step.type === "followup_date" ? "Set follow-up date"
      : step.type === "checkbox" ? "Check off this step"
        : "Enter value";

const shortActionLabel = step => step.type === "checkbox" ? "Check off" : dateTypes.has(step.type) ? "Add date" : "Enter";

const stepHint = step => step.type === "submitted_date" ? "Records the filing date and starts the submission workflow."
  : step.type === "permit_received_date" ? "Records when the office issued the permit. This does not close the permit."
    : step.type === "followup_date" ? `Sets a reminder ${step.followup_interval_days || 14} days after the date you enter. It does not record office contact.`
      : step.type === "checkbox" ? "Marks this step complete."
        : "Enter the value for this step.";

const readableDate = value => {
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(`${text}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? text
    : parsed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

const recordedValue = step => step.type === "checkbox"
  ? step.checked_date ? readableDate(step.checked_date) : "Done"
  : readableDate(step.value);

export function PermitChecklist({ line, today, canEdit, onOpen }) {
  const steps = line.steps || [];
  const recommendation = getPermitLineRecommendation(line, today);
  const current = recommendation.step;
  const doneCount = steps.filter(step => isStepComplete(step, steps)).length;
  const openStep = step => { if (canEdit) onOpen(line, step); };

  return <section aria-label="Permit workflow" className="space-y-2">
    <div className="flex items-baseline justify-between gap-2">
      <h4 className="font-semibold text-slate-900">Permit workflow</h4>
      <span className="text-xs text-slate-600">{doneCount} of {steps.length} done</span>
    </div>

    {!current && <div className="rounded-md border-l-4 border-slate-400 bg-slate-100 px-3 py-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">{recommendation.key === "waiting" ? "Waiting" : recommendation.key === "completed" ? "Complete" : "Next action"}</p>
      <p className="text-sm text-slate-900">{recommendation.nextAction}</p>
    </div>}

    <ol className="space-y-1.5">
      {steps.map((step, index) => {
        const complete = isStepComplete(step, steps);
        if (complete) {
          return <li key={step.id} className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm text-slate-800">{stepName(step)}</span>
              <span className="block break-words text-xs text-emerald-900">Recorded: {recordedValue(step)}</span>
            </span>
          </li>;
        }
        if (current?.id === step.id) {
          return <li key={step.id} className="rounded-md border border-purple-300 border-l-4 border-l-purple-600 bg-purple-50 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-purple-800">Do now · step {index + 1} of {steps.length}</p>
            <p className="mt-0.5 break-words text-sm font-semibold text-slate-900">{stepName(step)}</p>
            <p className="mt-0.5 text-xs text-slate-700">{stepHint(step)}</p>
            <Button type="button" size="sm" className="mt-2 w-full" disabled={!canEdit} onClick={() => openStep(step)}>
              {actionLabel(step)}
            </Button>
          </li>;
        }
        return <li key={step.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5">
          <Circle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="min-w-0 flex-1 break-words text-sm text-slate-800">{stepName(step)}</span>
          {canEdit && <Button type="button" variant="outline" size="sm" onClick={() => openStep(step)}>{shortActionLabel(step)}</Button>}
        </li>;
      })}
    </ol>
  </section>;
}

export function PermitHandoff({ initial, today, onSave, onClose, canEdit }) {
  const [record, setRecord] = useState(initial);
  const [value, setValue] = useState(() => initial.step.type === "checkbox" ? !initial.step.checked : valueOf(initial.step));
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const { line, step } = record;
  const checkbox = step.type === "checkbox";
  const filing = step.type === "submitted_date" && !line.submitted_date && !!value;
  const recommendation = result && getPermitLineRecommendation(result, today);
  const next = recommendation?.step;
  const canContinue = !!next && next.id !== step.id;
  const savedStep = result ? (result.steps || []).find(s => s.id === step.id) : null;

  async function save(e) {
    e.preventDefault();
    if (!canEdit || inFlight.current || value === valueOf(step)) return;
    inFlight.current = true; setBusy(true); setError("");
    try {
      const saved = await onSave(line, step, checkbox ? { checked: value } : { value });
      if (!saved?.id) throw new Error("The update was not confirmed. Close this window and check the latest permit before retrying.");
      setResult(saved);
    } catch (err) {
      setError(err?.message || "The permit update could not be confirmed.");
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  const goToStep = target => {
    setRecord({ line: result, step: target });
    setValue(target.type === "checkbox" ? !target.checked : valueOf(target));
    setResult(null);
    setError("");
  };

  return <Dialog open onOpenChange={open => { if (!open && !inFlight.current) onClose(); }}>
    <DialogContent hideClose={busy} className="bg-slate-50 border-slate-400 [&_input:not([type=checkbox])]:border-slate-500 [&_input:not([type=checkbox])]:bg-white [&_textarea]:border-slate-500 [&_[role=combobox]]:border-slate-500 [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-sky-800 max-h-[90dvh] w-[calc(100vw_-_2rem)] max-w-md overflow-y-auto">
      <DialogHeader className="rounded border-l-4 border-sky-800 bg-[#dce8ed] px-3 py-2">
        <DialogTitle>{result ? filing ? "Submission recorded" : "Step updated" : stepName(step)}</DialogTitle>
        <DialogDescription>{line.row_name || line.office_type || "Permit"} · {line.locality_name || "Office not set"}</DialogDescription>
      </DialogHeader>
      {result ? <>
        {savedStep && <p className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
          {stepName(step)}: <strong>{recordedValue(savedStep)}</strong>
        </p>}
        <p role="status" className="rounded border-l-4 border-emerald-600 bg-emerald-50 p-3 text-sm">
          {recommendation.nextAction}
        </p>
        {step.type === "followup_date" && <p className="text-sm">Next follow-up reminder: <strong>{result.next_followup_date || "Not scheduled"}</strong></p>}
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          {canContinue && <Button className="h-auto w-full whitespace-normal" disabled={busy} onClick={() => goToStep(next)}>Continue to {stepName(next)}</Button>}
          <Button variant="outline" className="w-full" onClick={onClose}>Back to permits</Button>
        </DialogFooter>
      </> : <form onSubmit={save} className="space-y-4">
        {checkbox ? <label className="flex items-center gap-2"><input type="checkbox" checked={value} disabled={busy || !canEdit} onChange={e => setValue(e.target.checked)} />Mark this step complete</label> :
          <label className="block text-sm font-semibold">{step.type === "followup_date" ? "Follow-up step date" : dateTypes.has(step.type) ? "Date" : stepName(step)}
            <input type={dateTypes.has(step.type) ? "date" : "text"} className="mt-1 block min-h-10 w-full rounded border px-3" value={value} disabled={busy || !canEdit} onChange={e => setValue(e.target.value)} />
          </label>}
        <p className="text-sm text-slate-700">{stepHint(step)}</p>
        {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button type="submit" className="w-full" disabled={busy || !canEdit || value === valueOf(step) || !!error}>{busy ? "Saving..." : filing ? "Confirm submission" : "Save update"}</Button>
          <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={onClose}>Cancel</Button>
        </DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>;
}