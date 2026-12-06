import { useState } from "react";
import { money } from "../../aioPricing";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";

export default function ExplainBuilderNumber({ moduleKey, total, totalLabel, rows }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-1 text-xs" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer font-semibold text-slate-700">Explain this number</summary>
      {open && <Breakdown key={JSON.stringify([moduleKey, total, rows])}
        moduleKey={moduleKey} total={total} totalLabel={totalLabel} rows={rows} />}
    </details>
  );
}

function Breakdown({ moduleKey, total, totalLabel, rows }) {
  const [busy, setBusy] = useState(false);
  const [explanation, setExplanation] = useState("");
  const [error, setError] = useState("");

  async function explain() {
    setBusy(true);
    setError("");
    try {
      const { result } = await invokeEstimatorAiAction({
        action: "explain_estimate_number",
        module_key: moduleKey,
        input: { categories: [...new Set(rows.map((row) => row.category))] },
      });
      if (!result?.explanation) throw new Error("No explanation returned.");
      setExplanation(result.explanation);
    } catch (err) {
      setError(estimatorAiErrorMessage(err, "Could not explain this cost"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 max-h-[35vh] max-w-md space-y-2 overflow-auto rounded border border-slate-200 bg-white p-2">
      <dl className="space-y-1">
        {rows.map(({ label, amount }, index) => (
          <div key={index} className="flex justify-between gap-3">
            <dt className="min-w-0 break-words">{label}</dt><dd className="shrink-0 tabular-nums">{money(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t pt-1 font-semibold">
          <dt>{totalLabel}</dt><dd className="tabular-nums">{money(total)}</dd>
        </div>
      </dl>
      <p className="text-slate-600">Current builder cost, not the customer quote. Displayed amounts are rounded.</p>
      <button type="button" disabled={busy || !!explanation} onClick={explain}
        className="rounded border px-2 py-1 disabled:opacity-50">{busy ? "Explaining..." : "Explain with AI"}</button>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {explanation && <p role="status"><strong>AI explanation:</strong> {explanation}</p>}
    </div>
  );
}
