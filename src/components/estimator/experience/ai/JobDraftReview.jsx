import { useRef, useState } from "react";

export function JobDraftFields({ rows }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map(({ label, fields }) => (
        <div key={label} className="rounded border border-slate-200 bg-white p-2 text-xs">
          <p className="font-semibold">{label}</p>
          <dl className="mt-1 space-y-1">
            {fields.map((field) => (
              <div key={field.label} className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-600">{field.label}</dt>
                <dd>{field.value}{field.safeDefault && <span className="ml-1 text-amber-800">(default)</span>}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export default function JobDraftReview({ draft, disabled, onApply, disabledMessage = "Turn off Auto-save and resolve any pending builder work before applying." }) {
  const applied = useRef(false);
  const [status, setStatus] = useState("");
  return (
    <section aria-label="Job intake draft" className="space-y-2 rounded-md border border-teal-200 bg-teal-50 p-3 text-sm">
      <h3 className="font-semibold">Review the job intake draft</h3>
      <p className="text-xs text-slate-700">Check the proposed measurements before applying. This is not engineering approval.</p>
      <JobDraftFields rows={draft.preview} />
      {!!draft.warnings?.length && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
          {draft.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      )}
      <button type="button" className="rounded bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50"
        disabled={disabled || applied.current} onClick={() => {
        if (applied.current || disabled) return;
        if (onApply(draft.edit) === false) {
          setStatus("The builder could not accept this draft. Resolve the builder warning before trying again.");
          return;
        }
        applied.current = true;
        setStatus("Draft applied to the builder. Use Save to keep these changes.");
      }}>Apply as unsaved edits</button>
      {disabled && !applied.current && <p className="text-xs">{disabledMessage}</p>}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
