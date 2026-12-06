import { useRef, useState } from "react";
import { estimateScopeReviewInput } from "../../../../../base44/shared/estimateScopeReview.mjs";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";

const fields = Object.freeze({
  quote_intro_text: "Quote intro",
  scope_inclusions: "Inclusions",
  scope_exclusions: "Exclusions",
});

export default function QuoteScopeWriter({ estimate, onApply }) {
  const { products, partial } = estimateScopeReviewInput(estimate);
  const current = Object.fromEntries(Object.keys(fields).map((key) => [key, estimate[key] || ""]));
  const input = { products: products.map(({ label, scope }) => ({ label, scope })).filter((row) => row.label || row.scope), current, partial };
  const base = JSON.stringify([estimate.id, input]);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState(null);
  const [selected, setSelected] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const stale = proposal && proposal.base !== base;
  const edits = Object.keys(fields).filter((key) => typeof proposal?.draft[key] === "string"
    && proposal.draft[key].trim() && proposal.draft[key] !== current[key]);

  async function generate() {
    if (active.current || partial || !input.products.length) return;
    active.current = true;
    setBusy(true);
    setProposal(null);
    setSelected({});
    setMessage("");
    setError("");
    try {
      const bounded = Object.fromEntries(Object.entries(current).map(([key, value]) => [key, String(value).slice(0, 4000)]));
      const { result } = await invokeEstimatorAiAction({ action: "quote_scope_draft", estimate_id: estimate.id, input: { ...input, current: bounded } });
      if (!result?.draft || typeof result.draft !== "object" || Array.isArray(result.draft)) throw Error("Invalid quote draft response.");
      setProposal({ base, draft: result.draft });
    } catch (err) {
      setError(estimatorAiErrorMessage(err, "Could not draft quote scope"));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  function apply() {
    if (stale || busy) return;
    const patch = Object.fromEntries(edits.filter((key) => selected[key]).map((key) => [key, proposal.draft[key]]));
    if (!Object.keys(patch).length) return;
    onApply(patch);
    setProposal(null);
    setSelected({});
    setMessage("Applied to the unsaved estimate. Save the estimate to keep these changes.");
  }

  return (
    <section className="space-y-2 rounded border border-slate-300 bg-slate-50 p-3 text-xs">
      <h3 className="font-semibold">Scope &amp; quote writer</h3>
      <p>Draft from customer-facing products and current quote copy. Review every proposed change before applying.</p>
      <button type="button" className="rounded border bg-white px-2 py-1 disabled:opacity-50" onClick={generate}
        disabled={busy || partial || !input.products.length}>{busy ? "Drafting..." : "Draft quote scope with AI"}</button>
      {partial ? <p>Quote drafting supports up to 40 customer-facing products.</p>
        : !input.products.length && <p>Add a customer-facing product name or description to draft scope.</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {message && <p role="status">{message}</p>}
      {stale && <p role="status">Products or quote copy changed. Draft again before applying.</p>}
      {proposal && !stale && (edits.length ? <>
        {edits.map((key) => <div key={key} className="space-y-1 rounded border bg-white p-2">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={!!selected[key]}
              onChange={(event) => setSelected({ ...selected, [key]: event.target.checked })} />
            Replace {fields[key]}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><strong>Current</strong><p className="whitespace-pre-wrap break-words">{current[key] || "Empty"}</p></div>
            <div><strong>Proposed</strong><p className="whitespace-pre-wrap break-words">{proposal.draft[key]}</p></div>
          </div>
        </div>)}
        <button type="button" disabled={!edits.some((key) => selected[key])} onClick={apply}
          className="rounded border bg-white px-2 py-1 disabled:opacity-50">Apply selected as unsaved edits</button>
      </> : <p role="status">No changes were proposed.</p>)}
    </section>
  );
}
