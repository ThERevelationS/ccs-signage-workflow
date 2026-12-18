import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { Button } from "@/components/ui/button";
import { SOURCE_BY_KEY } from "./inventorySources";
import InventoryFormModal from "./InventoryFormModal";

const control = "w-full rounded border border-slate-300 bg-white p-2 text-sm";
const panel = "space-y-2 rounded border border-slate-200 bg-slate-50 p-3 text-sm";
const failure = "Could not verify the request. Refresh before retrying a decision.";
const human = (value) => String(value ?? "").replaceAll("_", " ");
const labelOf = (key) => SOURCE_BY_KEY[key]?.label || human(key);
const FIELDS = [
  ["name", "Part name", 120, true], ["description", "Description", 500], ["supplier", "Supplier", 120],
  ["mfg_part_number", "Manufacturer part number", 120], ["vendor_url", "Vendor URL", 1000],
  ["image_url", "Image URL", 1000], ["notes", "Notes", 1000],
];

export function visibleReviewInputs(inputs, draft, config) {
  const typeKey = config?.typeKey || "product_type";
  return (inputs || []).filter((input) => !Array.isArray(input[4]) || input[4].includes(draft?.[typeKey]));
}

async function action(payload) {
  const token = getSessionToken();
  if (!token) throw new Error("Sign in again to review inventory requests.");
  let response;
  try {
    response = await base44.functions.invoke("inventoryPartRequestAction", { ...payload, session_token: token });
  } catch (error) {
    throw new Error(error?.response?.data?.error || failure);
  }
  const result = response?.data ?? response;
  if (result?.ok !== true) throw new Error(result?.error || failure);
  return result;
}

async function pending(offset = 0) {
  const result = await action({ action: "list_pending", offset });
  if (!Array.isArray(result.requests)) throw new Error(failure);
  return result;
}

export function usePendingInventoryRequests(enabled) {
  const [state, setState] = useState({ rows: [], next: null, count: null, busy: true, error: "" });
  const generation = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const version = ++generation.current;
    setState((prev) => ({ ...prev, busy: true, error: "" }));
    try {
      const result = await pending(offset);
      if (generation.current !== version) return;
      setState((prev) => ({
        rows: offset ? [...new Map([...prev.rows, ...result.requests].map((row) => [row.id, row])).values()] : result.requests,
        next: result.next_offset ?? null,
        count: offset ? prev.count : `${result.requests.length}${result.next_offset != null ? "+" : ""}`,
        busy: false, error: "",
      }));
    } catch (error) {
      if (generation.current === version) setState((prev) => ({ ...prev, busy: false, count: null, error: error.message }));
    }
  }, []);
  useEffect(() => {
    if (enabled) load();
    return () => { ++generation.current; };
  }, [enabled, load]);
  return { ...state, load };
}

export function InventoryRequestsHomeLink({ isAdmin }) {
  const { count, busy, error } = usePendingInventoryRequests(isAdmin);
  if (!isAdmin) return null;
  return <Link className="rounded border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
    to="/MasterInventory?src=requests">
    Inventory requests {count != null ? `(${count})` : !busy && error ? "(count unavailable)" : ""}
  </Link>;
}

function DuplicateHints({ data }) {
  return (
    <section className={panel}>
      <h3 className="font-semibold">Possible duplicates</h3>
      {data.duplicate_hints?.length ? <ul className="list-disc break-words pl-5">
        {data.duplicate_hints.map(({ id, name }) => <li key={id}>{name}</li>)}
      </ul> : <p>No similar names found in the scanned rows.</p>}
      {!data.duplicate_scan_complete && <p className="text-amber-800">Scan incomplete. Check the catalog before approving.</p>}
      <p className="text-xs text-slate-600">These are suggestions, not verified matches. Approval creates a new item.</p>
    </section>
  );
}

function Evidence({ rows }) {
  return (
    <section className={panel}>
      <h3 className="font-semibold">Submitted price evidence</h3>
      {!rows?.length && <p>No saved evidence was submitted.</p>}
      {rows?.map((entry, index) => (
        <div key={index} className="break-words border-t border-slate-200 pt-2">
          <p>{entry.currency} {Number.isSafeInteger(entry.unit_cost_cents) ? (entry.unit_cost_cents / 100).toFixed(2) : "Price unavailable"} / {entry.unit_label || "unspecified unit"}</p>
          <p className="text-xs text-slate-600">{[entry.source_type, entry.verification_status, entry.checked_at].filter(Boolean).join(" | ")}</p>
          {entry.quoted_text && <blockquote>{entry.quoted_text}</blockquote>}
          {entry.url && <p className="text-xs text-slate-600">{entry.url}</p>}
        </div>
      ))}
    </section>
  );
}

function RequestDialog({ id, onClose, onDecision }) {
  const [review, setReview] = useState(null);
  const [draft, setDraft] = useState({});
  const [details, setDetails] = useState({});
  const [preview, setPreview] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  async function run(task) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { await task(); } catch (error) { setError(error.message || failure); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function reload() {
    setReview(null);
    setPreview(null);
    setRejecting(false);
    return run(async () => {
      const result = await action({ action: "review", id });
      if (result.request?.id !== id || !result.options) throw new Error(failure);
      setReview(result);
      const proposal = result.request.proposed;
      const options = result.options[proposal.target_source_key];
      setDraft({
        ...proposal,
        unit_type: options?.modes.includes(result.unit_mode) ? result.unit_mode : "",
        [options?.typeKey || "product_type"]: options?.types.includes(proposal[options.typeKey]) ? proposal[options.typeKey] : "",
      });
      setDetails({});
    });
  }

  useEffect(() => { reload(); }, []);

  const request = review?.request;
  const claim = request?.approval_pending;
  const config = review?.options[draft.target_source_key];
  const fields = [
    ...visibleReviewInputs(config?.inputs, draft, config),
    ...(["per_box", "per_pack"].includes(draft.unit_type) ? [["units_per_box", "Units per package", "number"]] : []),
  ];
  function prepare(event) {
    event.preventDefault();
    const proposed = { ...draft, cost_per_unit: Number(draft.cost_per_unit) };
    if (draft.cost_per_unit == null || String(draft.cost_per_unit).trim() === "") {
      setError("Enter the unit cost, including zero only when intentional.");
      return;
    }
    const values = fields.filter(([key]) => key !== "material_type").map(([key, , type]) =>
      [key, type === "number" ? Number(details[key]) : key === "needs_painting" ? details[key] === "yes" : details[key]]);
    const payload = { id, proposed, ...Object.fromEntries(values) };
    run(async () => {
      const result = await action({ action: "preview_approval", ...payload });
      if (!result.catalog) throw new Error(failure);
      setPreview({ ...result, payload });
    });
  }

  function decide(kind, payload) {
    return run(async () => {
      const result = await action({ action: kind, id, ...payload });
      if (result.request?.id !== id || result.request.status !== (kind === "approve" ? "approved" : "rejected")) throw new Error(failure);
      onDecision(result.request);
    });
  }

  const close = () => { if (!inFlight.current) onClose(); };
  const select = (label, value, options, change) => <label className="block text-xs font-semibold">{label}
    <select className={control} required value={value || ""} onChange={(event) => change(event.target.value)}>
      <option value="">Select...</option>
      {options.map((option) => <option key={option} value={option}>{human(option)}</option>)}
    </select>
  </label>;
  return <InventoryFormModal onCancel={close} review={{ busy, content: <div className="space-y-3">
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
    {busy && <p role="status" className="text-sm">Working...</p>}
    {request && <>
      <section className={panel}>
        <h3 className="break-words font-semibold">{request.proposed.name}</h3>
        <p className="break-words text-slate-600">{request.requested_by_name} | {labelOf(request.proposed.target_source_key)} | ${request.proposed.cost_per_unit} / {request.proposed.unit_type}</p>
        {request.source_builder_part_id && <p className="text-xs text-slate-600">From a saved estimate Part</p>}
      </section>
      <Evidence rows={request.price_evidence} />
      <DuplicateHints data={preview || review} />
      {claim ? <section className={panel}>
        <h3 className="font-semibold">Approval already started</h3>
        <p>Resume checks for the existing catalog record. It will not create a second one.</p>
        <Button disabled={busy} onClick={() => decide("approve")}>Resume approval</Button>
      </section> : preview ? (
        <section className={panel}>
          <h3 className="font-semibold">Catalog values to create</h3>
          <dl className="grid gap-1 sm:grid-cols-2">
            {Object.entries(preview.catalog).filter(([key, value]) => key !== "creation_request_key" && value !== "").map(([key, value]) =>
              <div className="min-w-0 break-words" key={key}><dt className="text-xs text-slate-600">{human(key)}</dt>
                <dd>{typeof value === "boolean" ? (value ? "Yes" : "No") : Array.isArray(value) ? value.join(", ") || "None" : String(value)}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => { setPreview(null); setError(""); }}>Back to edits</Button>
            <Button disabled={busy} onClick={() => decide("approve", { ...preview.payload, expected_catalog: preview.catalog })}>Approve and create item</Button>
          </div>
        </section>
      ) : rejecting ? (
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) decide("reject", { decision_note: reason.trim() });
          else setError("Enter a rejection reason.");
        }}>
          <label className="block text-xs font-semibold">Rejection reason
            <textarea className={control} required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          <Button variant="destructive" type="submit" disabled={busy}>Confirm rejection</Button>
          <Button variant="outline" type="button" disabled={busy} className="ml-2" onClick={() => setRejecting(false)}>Back</Button>
        </form>
      ) : (
        <form className="space-y-3" onSubmit={prepare}>
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            {select("Inventory category", draft.target_source_key, Object.keys(review.options), (key) => {
              setDraft({ ...draft, target_source_key: key, unit_type: "", product_type: "", material_type: "" });
              setDetails({});
            })}
            {config?.types.length > 0 && select("Item type", draft[config.typeKey], config.types,
              (value) => setDraft({ ...draft, [config.typeKey]: value }))}
            {select("Pricing unit", draft.unit_type, config?.modes || [], (value) => setDraft({ ...draft, unit_type: value }))}
            <label className="block text-xs font-semibold">Unit cost (USD)
              <input className={control} required type="number" min="0" max="10000000" step="any"
                value={draft.cost_per_unit ?? ""} onChange={(event) => setDraft({ ...draft, cost_per_unit: event.target.value })} />
            </label>
            {fields.map(([key, label, type, required = true]) => <div key={key}>
              {Array.isArray(type) ? select(label, key === "material_type" ? draft[key] : details[key], type, (value) => {
                if (key === "material_type") setDraft({ ...draft, [key]: value });
                else setDetails({ ...details, [key]: value });
              }) : <label className="block text-xs font-semibold">{label}
                <input className={control} required={required} type={type} step={type === "number" ? "any" : undefined}
                  value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} />
              </label>}
            </div>)}
            {FIELDS.map(([key, label, max, required]) => <label className="block text-xs font-semibold" key={key}>{label}
              <input className={control} value={draft[key] ?? ""} required={required} maxLength={max}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
            </label>)}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>Preview approval</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setRejecting(true); setError(""); }}>Reject request</Button>
          </div>
        </form>
      )}
    </>}
    <div className="flex flex-wrap gap-2 border-t pt-3">
      {error && <Button variant="outline" disabled={busy} onClick={reload}>Reload request</Button>}
      <Button variant="outline" disabled={busy} onClick={close}>Close</Button>
    </div>
  </div> }} />;
}

export default function InventoryRequestQueue({ queue, onApproved }) {
  const [id, setId] = useState("");
  const [message, setMessage] = useState("");
  return (
    <section className="space-y-3 rounded-xl border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Pending inventory requests</h2><p className="text-sm text-slate-600">Review staff proposals before adding them to the catalog.</p></div>
        <Button variant="outline" disabled={queue.busy} onClick={() => queue.load()}>Refresh requests</Button>
      </div>
      {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
      {queue.error && <p role="alert" className="text-sm text-red-800">{queue.error}</p>}
      {queue.busy && <p role="status" className="text-sm">Loading requests...</p>}
      {!queue.busy && !queue.error && !queue.rows.length && <p className="text-sm text-slate-600">No pending requests.</p>}
      <ul className="divide-y">
        {queue.rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0 break-words">
            <p className="font-medium">{row.proposed?.name || "Inventory part"}</p>
            <p className="text-xs text-slate-600">{labelOf(row.proposed?.target_source_key)} | {row.requested_by_name}
              {row.approval_pending ? " | Approval in progress" : ""}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { setMessage(""); setId(row.id); }}>Review {row.proposed?.name || "request"}</Button>
        </li>)}
      </ul>
      {queue.next != null && <Button variant="outline" disabled={queue.busy} onClick={() => queue.load(queue.next)}>Load more</Button>}
      {id && <RequestDialog key={id} id={id} onClose={() => setId("")} onDecision={(row) => {
        setMessage(row.status === "approved" ? "Request approved and inventory item verified." : "Request rejected.");
        setId("");
        if (row.status === "approved") onApproved?.();
        queue.load();
      }} />}
    </section>
  );
}
