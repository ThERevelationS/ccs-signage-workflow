import { useRef, useState } from "react";
import { estimateScopeReviewInput, scopeReviewChecks } from "../../../../../base44/shared/estimateScopeReview.mjs";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";

export default function EstimateScopeReview({ estimate, readiness, onFix }) {
  const input = estimateScopeReviewInput(estimate);
  return <ScopeReview key={JSON.stringify([estimate?.id, input])}
    input={input} estimateId={estimate?.id} readiness={readiness} onFix={onFix} />;
}

function ScopeReview({ input, estimateId, readiness, onFix }) {
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function run() {
    if (!readiness || !input.products.length || active.current) return;
    active.current = true;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const { result: response } = await invokeEstimatorAiAction({ action: "estimate_review", estimate_id: estimateId, input });
      if (!Array.isArray(response?.findings)) throw new Error("Invalid scope review response.");
      setResult(response);
    } catch (err) {
      setError(estimatorAiErrorMessage(err, "Could not check estimate scope"));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded border border-slate-300 bg-white p-3 text-xs">
      <h3 className="font-semibold text-slate-800">Check my estimate</h3>
      <p className="text-slate-600">After the readiness checklist, use AI to look for gaps in customer-facing scope. This never edits the estimate or its prices.</p>
      <button type="button" className="rounded border border-slate-300 px-2 py-1 font-semibold disabled:opacity-50"
        onClick={run} disabled={!readiness || !input.products.length || busy}>
        {busy ? "Checking scope..." : "Check scope with AI"}
      </button>
      {!input.products.length && <p>Add a customer-facing product before checking scope.</p>}
      {input.partial && <p>Only the first {input.products.length} customer-facing products are included.</p>}
      {busy && <p role="status">Reviewing customer-facing scope...</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {result && (
        <div aria-live="polite">
          {!result.findings.length ? <p>No scope checks were flagged in the information reviewed. This does not confirm completeness.</p> : (
            <ul className="divide-y divide-slate-200">
              {result.findings.map(({ check, ref }) => {
                const fix = Object.hasOwn(scopeReviewChecks, check) ? scopeReviewChecks[check] : null;
                if (!fix) return null;
                const label = ref > 0 ? input.products[ref - 1]?.label || `Product ${ref}` : "Whole estimate";
                return <li key={`${check}:${ref}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <p><strong>{label}:</strong> {fix.message}</p>
                  <button type="button" className="underline" onClick={() => onFix({ step: fix.step })}>
                    {fix.step === 2 ? "Review Products & Parts" : "Review quote scope"}
                  </button>
                </li>;
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
