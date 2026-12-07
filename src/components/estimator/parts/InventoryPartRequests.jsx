import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { INVENTORY_SOURCES } from "@/components/masterInventory/inventorySources";
import { money } from "@/components/estimator/aioPricing";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const FIELDS = [
  ["name", "Part name", 120, true], ["description", "Description", 500],
  ["unit_type", "Unit (e.g. each)", 40, true], ["cost_per_unit", "Unit cost (USD)", null, true, "number"],
  ["supplier", "Supplier", 120], ["mfg_part_number", "Manufacturer part number", 120],
  ["vendor_url", "Vendor URL", 1000, false, "url"], ["image_url", "Image URL", 1000, false, "url"],
  ["notes", "Notes", 1000],
];
const control = "block w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-sm";
const statusLabels = { pending: "Request pending", approved: "Approved", rejected: "Rejected", withdrawn: "Withdrawn" };
const categoryLabel = (key) => INVENTORY_SOURCES.find((source) => source.key === key)?.label || key;
const recoveryMessage = "The request could not be verified. Check My requests before starting a new submission.";

async function requestAction(payload) {
  const sessionToken = getSessionToken();
  if (!sessionToken) throw new Error("Sign in again to manage inventory requests.");
  try {
    const response = await base44.functions.invoke("inventoryPartRequestAction", { ...payload, session_token: sessionToken });
    const data = response?.data ?? response;
    if (data?.ok === true) return data;
    throw new Error(typeof data?.error === "string" ? data.error : recoveryMessage);
  } catch (error) {
    const serverMessage = error?.response?.data?.error;
    if (typeof serverMessage === "string") throw Object.assign(new Error(serverMessage), { status: error.response.status });
    if (error?.response || !(error instanceof Error)) throw new Error(recoveryMessage);
    throw error;
  }
}

function RequestStatus({ request }) {
  return (
    <div className="min-w-0 text-xs">
      <span className="font-semibold text-gray-800">{statusLabels[request.status] || "Status unavailable"}</span>
      {request.approval_pending && request.status === "pending" && <span className="ml-2 text-gray-600">Approval in progress</span>}
      {request.status === "rejected" && request.decision_note && <p className="mt-1 break-words text-gray-700">{request.decision_note}</p>}
    </div>
  );
}

function SubmitRequestDialog({ open, onClose, part, estimateId, onSubmitted }) {
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const attempt = useRef(null);
  const submitting = useRef(false);
  const category = part?.builder_data?.one_off_part?.categoryKey || part?.builder_data?.catalog_category;

  async function submit(event) {
    event.preventDefault();
    if (submitting.current || result) return;
    const proposal = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
    if (!part && (!proposal.name || !proposal.unit_type || !proposal.target_source_key || !proposal.cost_per_unit
      || !Number.isFinite(Number(proposal.cost_per_unit)) || Number(proposal.cost_per_unit) < 0 || Number(proposal.cost_per_unit) > 10_000_000)) {
      setError("Enter a name, category, unit, and nonnegative unit cost. Use 0 only when the item is free.");
      return;
    }
    const payload = part ? { source_builder_part_id: part.id, estimate_id: estimateId } : {
      proposed: { ...proposal, cost_per_unit: Number(proposal.cost_per_unit) },
    };
    attempt.current ??= { ...payload, request_id: crypto.randomUUID() };
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await requestAction({ action: "submit", ...attempt.current });
      if (!data.request?.id) throw new Error(recoveryMessage);
      setResult(data);
      onSubmitted?.(data.request);
    } catch (error) {
      // A validation or authentication rejection is known to precede any write.
      if ([400, 401, 403].includes(error.status)) attempt.current = null;
      setError(error.message || recoveryMessage);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (submitting.current) return;
    if (result) {
      setForm({});
      setResult(null);
      attempt.current = null;
    }
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{part ? "Submit for permanent inventory" : "Request a new inventory part"}</DialogTitle>
          <DialogDescription>An admin reviews the request before anything is added to Master Inventory. This does not change estimate pricing.</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3 text-sm">
            <p role="status">{result.reused ? "Existing request found." : "Inventory request submitted."}</p>
            <RequestStatus request={result.request} />
            {result.duplicate_hints?.length > 0 && <div className="rounded border border-amber-200 bg-amber-50 p-3">
              <p className="font-semibold">Possible catalog matches (not verified duplicates)</p>
              <ul className="mt-1 list-disc pl-5">{result.duplicate_hints.map(({ id, name }) => <li key={id} className="break-words">{name}</li>)}</ul>
            </div>}
            {!result.duplicate_scan_complete && <p className="text-xs text-gray-600">The duplicate scan was incomplete.</p>}
            <Button type="button" onClick={close}>Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {part ? (
              <div className="space-y-1 rounded border border-gray-200 bg-gray-50 p-3 text-sm">
                <p className="font-semibold">{part.part_name}</p>
                <p>{categoryLabel(category)} · {money(part.frozen_unit_cost)} / {part.unit}</p>
                <p className="text-xs text-gray-600">Uses the saved Part, including any saved price evidence.</p>
              </div>
            ) : (
              <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium sm:col-span-2">Inventory category
                  <select className={control} required value={form.target_source_key || ""} onChange={(event) => {
                    setForm({ ...form, target_source_key: event.target.value });
                  }} disabled={!!attempt.current}>
                    <option value="">Choose a category</option>
                    {INVENTORY_SOURCES.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                {FIELDS.map(([key, label, maxLength, required, type = "text"]) => (
                  <label key={key} className="text-xs font-medium">{label}
                    <input className={control} type={type} required={required} maxLength={maxLength ?? undefined}
                      min={type === "number" ? 0 : undefined} max={type === "number" ? 10_000_000 : undefined}
                      step={type === "number" ? "any" : undefined} readOnly={!!attempt.current}
                      value={form[key] ?? ""} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
                  </label>
                ))}
              </fieldset>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {error && attempt.current && <p className="text-xs text-gray-600">Retry keeps the same submission ID and details.</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>Close</Button>
              <Button type="submit" disabled={busy}>{busy ? "Submitting…" : attempt.current ? "Retry submission" : "Submit request"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PartInventoryRequest({ part, estimateId, readOnly }) {
  const [request, setRequest] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const category = part.builder_data?.one_off_part?.categoryKey || part.builder_data?.catalog_category;
  const trackable = part.inventory_link_state === "manual" && INVENTORY_SOURCES.some(({ key }) => key === category);
  const eligible = !readOnly && !part.inventory_item_id && trackable && !!part.unit
    && typeof part.frozen_unit_cost === "number" && Number.isFinite(part.frozen_unit_cost) && part.frozen_unit_cost >= 0;

  useEffect(() => {
    if (!trackable) return;
    let active = true;
    setLoading(true);
    setError("");
    requestAction({ action: "list_mine", source_builder_part_id: part.id }).then((data) => {
      if (active) setRequest(data.requests[0] || null);
    }).catch(() => {
      if (active) setError("Request status unavailable.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [part.id, refresh, trackable]);

  if (!trackable) return null;

  return (
    <>
      {loading && <span className="text-xs text-gray-500" role="status">Checking request…</span>}
      {error && <Button type="button" size="sm" variant="outline" onClick={() => setRefresh((n) => n + 1)}>{error} Retry</Button>}
      {!loading && !error && request && <RequestStatus request={request} />}
      {!loading && !error && eligible && !["pending", "approved"].includes(request?.status) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" aria-label="Inventory request actions"><MoreHorizontal className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => setOpen(true)}>Submit for permanent inventory</DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      )}
      <SubmitRequestDialog open={open} onClose={() => setOpen(false)} part={part} estimateId={estimateId} onSubmitted={setRequest} />
    </>
  );
}

function MyRequests({ open, onClose, requestId, onShowAll }) {
  const [rows, setRows] = useState([]);
  const [nextOffset, setNextOffset] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const inFlight = useRef(false);

  async function run(task) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { await task(); } catch (error) { setError(error.message || recoveryMessage); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function load(offset = 0) {
    return run(async () => {
      const data = await requestAction({ action: "list_mine", offset, ...(requestId ? { id: requestId } : {}) });
      if (!Array.isArray(data.requests)) throw new Error("Request list could not be verified.");
      setRows((previous) => offset ? [...new Map([...previous, ...data.requests].map((row) => [row.id, row])).values()] : data.requests);
      setNextOffset(data.next_offset ?? null);
    });
  }

  function withdraw(id) {
    return run(async () => {
      const data = await requestAction({ action: "withdraw", id });
      if (data.request?.id !== id || data.request.status !== "withdrawn") throw new Error("Withdrawal could not be verified.");
      setRows((previous) => previous.map((row) => row.id === id ? data.request : row));
      setConfirmId("");
    });
  }

  useEffect(() => { if (open) load(); }, [open, requestId]);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !inFlight.current && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>My requests</DialogTitle><DialogDescription>Track your requests for permanent inventory.</DialogDescription></DialogHeader>
        {busy && <p role="status" className="text-xs text-gray-600">Working…</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        {!busy && !error && !rows.length && <p className="text-sm text-gray-600">{requestId ? "This request is not available to you." : "You haven’t submitted any requests."}</p>}
        <ul className="space-y-2">
          {rows.map((row) => <li key={row.id} className="rounded border border-gray-200 p-3">
            <p className="break-words text-sm font-semibold">{row.proposed?.name || "Inventory part"}</p>
            <p className="mb-1 text-xs text-gray-600">{categoryLabel(row.proposed?.target_source_key)}{row.source_builder_part_id ? " · From an estimate Part" : ""}</p>
            <RequestStatus request={row} />
            {row.status === "pending" && !row.approval_pending && (
              <div className="mt-2 flex flex-wrap gap-2">
                {confirmId === row.id ? <>
                  <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => withdraw(row.id)}>Confirm withdrawal</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirmId("")}>Cancel</Button>
                </> : <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirmId(row.id)}>Withdraw request</Button>}
              </div>
            )}
          </li>)}
        </ul>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => { setConfirmId(""); load(); }}>Refresh</Button>
          {requestId && <Button type="button" variant="outline" disabled={busy} onClick={onShowAll}>Show all requests</Button>}
          {nextOffset != null && <Button type="button" variant="outline" disabled={busy} onClick={() => load(nextOffset)}>Load more</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function InventoryPartRequestActions() {
  const [dialog, setDialog] = useState("");
  const [params, setParams] = useSearchParams();
  const requestId = params.get("inventory_request") || "";
  const clearRequest = () => {
    const next = new URLSearchParams(params);
    next.delete("inventory_request");
    setParams(next, { replace: true });
  };
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setDialog("submit")}>Request a new inventory part</Button>
      <Button type="button" variant="outline" size="sm" onClick={() => setDialog("mine")}>My requests</Button>
      <SubmitRequestDialog open={dialog === "submit"} onClose={() => setDialog("")} />
      {(dialog === "mine" || requestId) && <MyRequests key={requestId || "all"} open requestId={requestId}
        onClose={() => { setDialog(""); if (requestId) clearRequest(); }}
        onShowAll={() => { setDialog("mine"); clearRequest(); }} />}
    </>
  );
}
