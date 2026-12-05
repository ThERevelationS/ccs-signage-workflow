import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";
import { comparablePrice, comparisonUnit, confirmedPriceEvidence, previewEvidenceMedian, priceEvidenceKey, safeEvidenceLink } from "./priceEvidencePreview";

const units = "ea ft lb sf roll box pack gal qt hr day week month job mile cy pallet stock letter sheet bag set".split(" ");
const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;
const messages = {
  no_vendor_origins_configured: "No vendor origins are configured. No web research was run.",
  no_verified_vendor_evidence: "Web research returned no verified evidence for this item and unit.",
};

export default function PriceEvidencePanel({ description, partUnit, estimateId, disabled, onUsePrice, priceStaged }) {
  const normalized = comparisonUnit(partUnit);
  const [unit, setUnit] = useState(units.includes(normalized) ? normalized : "");
  const [results, setResults] = useState({});
  const [confirmed, setConfirmed] = useState(new Set());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false);
  const rows = [...(results.inventory?.evidence || []), ...(results.web?.evidence || [])];
  const { amounts, cents } = previewEvidenceMedian(rows, confirmed, unit);
  const canSearch = !disabled && !busy && unit && description?.trim().length >= 2 && description.trim().length <= 500;

  const search = async (kind) => {
    if (!canSearch || active.current) return;
    active.current = true;
    setBusy(kind);
    setError("");
    setConfirmed(new Set());
    setResults((prev) => ({ ...prev, [kind]: undefined }));
    const input = { item_description: description.trim(), unit_label: unit };
    try {
      let result;
      if (kind === "inventory") {
        const response = await base44.functions.invoke("estimatorPriceEvidenceAction",
          { action: "search_inventory", session_token: getSessionToken(), ...input });
        result = response?.data;
        if (!result?.success) throw Error(result?.error || "Inventory search failed.");
      } else {
        ({ result } = await invokeEstimatorAiAction({
          action: "price_research", input, estimate_id: estimateId, add_context_from_internet: true,
        }));
      }
      if (!Array.isArray(result?.evidence)) throw Error("The price evidence response was invalid.");
      setResults((prev) => ({ ...prev, [kind]: result }));
    } catch (err) {
      setError(estimatorAiErrorMessage(err, kind === "inventory" ? "Could not search inventory" : "Could not research vendor prices"));
    } finally {
      active.current = false;
      setBusy("");
    }
  };

  return (
    <details className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
      <summary className="cursor-pointer font-semibold">Check price evidence</summary>
      <div className="mt-3 space-y-3">
        <p>Confirm the same item, specifications, and package size before including a source. Research alone does not change the part cost.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">Compare prices per
            <select className="rounded border border-slate-300 bg-white p-1" value={unit} disabled={!!busy || disabled}
              onChange={(event) => { setUnit(event.target.value); setResults({}); setConfirmed(new Set()); setError(""); }}>
              <option value="">Select a unit</option>
              {units.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <button type="button" className="rounded border bg-white px-2 py-1 disabled:opacity-50"
            disabled={!canSearch} onClick={() => search("inventory")}>Search inventory</button>
          <button type="button" className="rounded border bg-white px-2 py-1 disabled:opacity-50"
            disabled={!canSearch} onClick={() => search("web")}>Research web prices with AI</button>
        </div>
        <p className="text-slate-600">Web research sends the part name and comparison unit to the AI gateway.</p>
        {busy && <p role="status">Checking {busy === "web" ? "vendor pages" : "Master Inventory"}...</p>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        {results.inventory?.incomplete_sources?.length > 0 && <p className="text-amber-800">
          Inventory scan incomplete: {results.inventory.incomplete_sources.join(", ")}.
        </p>}
        {results.inventory?.evidence.length === 0 && <p>No matching inventory evidence was returned.</p>}
        {messages[results.web?.reason] && <p>{messages[results.web.reason]}</p>}
        {rows.map((row, index) => {
          const key = priceEvidenceKey(row);
          const eligible = comparablePrice(row, unit);
          const link = safeEvidenceLink(row);
          return (
            <article key={key || index} className={`space-y-1 rounded border p-2 ${eligible ? "bg-white" : "bg-slate-100 text-slate-600"}`}>
              <p className="font-semibold">{row.item_description || row.vendor_name || "Vendor evidence"}</p>
              <p>{row.source_type === "inventory_record" ? "Master Inventory" : "Vendor page"}: {
                row.verification_status === "verified" ? "Verified price" : "Not verified"}</p>
              {row.spec_text && <p>{row.spec_text}</p>}
              <blockquote>{row.quoted_text}</blockquote>
              {row.checked_at && <p>Checked <time dateTime={row.checked_at}>{row.checked_at.slice(0, 10)}</time></p>}
              {link && <a className="block underline" href={link} target="_blank" rel="noreferrer">Open source</a>}
              {eligible ? <label className="flex items-center gap-2">
                <input type="checkbox" checked={confirmed.has(key)} disabled={!!busy || disabled}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setConfirmed((prev) => { const next = new Set(prev); if (checked) next.add(key); else next.delete(key); return next; });
                  }} />
                Comparable: include {dollars(row.unit_cost_cents)} per {unit}
              </label> : <p>{row.verification_detail?.replaceAll("_", " ") || "Not eligible for the median."}</p>}
            </article>
          );
        })}
        <div aria-live="polite" className="rounded border border-slate-300 bg-white p-2">
          {cents == null ? "No price suggested: confirm at least one verified, comparable price in this unit." : <>
            <strong>Suggested unit cost: {dollars(cents)} per {unit}</strong>
            <p>{amounts.length % 2 ? "Middle value" : "Mean of the two middle values, rounded to cents"} of {amounts.map(dollars).join(", ")}.</p>
            {onUsePrice && (unit === normalized ? (
              <button type="button" className="mt-2 rounded border bg-white px-2 py-1 disabled:opacity-50"
                disabled={!!busy || disabled} onClick={() => onUsePrice(cents / 100, confirmedPriceEvidence(rows, confirmed, unit))}>Use this price</button>
            ) : <p>Match the comparison unit to the part unit to use this price.</p>)}
          </>}
        </div>
        {priceStaged && <p role="status">Price and evidence staged. Save Part to keep both.</p>}
      </div>
    </details>
  );
}
