// Server-side logic for the fleet-facing office-lead handoff. Pure functions
// over a db-like object so the whole contract is testable without Base44.
// The fleet is untrusted input: every lead field is re-bounded here, claims
// are compare-and-swap, and a report must echo the exact claim it closes.

const INPUT_KEYS = ["name", "role", "state", "locality", "county", "person", "phone", "email", "address", "website"];

const REPORT_KEYS = ["category", "previous", "correction", "source_url"];
const keysFor = (d) => d?.category ? [...INPUT_KEYS, ...REPORT_KEYS] : INPUT_KEYS;

// Deterministic non-cryptographic digest — consistency token only, never a
// security boundary. The server computes it; the fleet only echoes it back.
export function inputHash(details) {
  const src = keysFor(details).map((k) => `${k}=${String(details?.[k] || "").trim().toLowerCase().replace(/\s+/g, " ")}`).join("|");
  let h = 5381;
  for (let i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) >>> 0;
  return `ih${h.toString(36)}`;
}

const text = (v, n) => String(v ?? "").trim().slice(0, n);
const idem = (v) => text(v, 80).replace(/[^\w-]/g, "");

export function leadNeedsResearch(event) {
  const d = event?.details;
  if (!d?.name) return false;
  // Only contact disputes with a page to check are researchable today; other
  // reports stay submitted for a person instead of implying a queue position.
  if (event.kind === "report" ? !(["phone", "email"].includes(d.category) && (d.source_url || d.website)) : event.kind !== "lead" || !d.role) return false;
  const fleet = event.details.fleet;
  if (!fleet?.status) return true;
  const hash = inputHash(event.details);
  if (fleet.input_hash !== hash) return true;
  if (fleet.status === "claimed") {
    const lease = Date.parse(fleet.lease_until || "");
    return !Number.isFinite(lease) || lease <= Date.now();
  }
  if (fleet.status === "site_unreachable") return (fleet.attempts || 0) < 3 && Date.parse(fleet.finished_at) <= Date.now() - 86400000;
  return false;
}

export function leadPayload(event) {
  const d = event.details;
  return {
    event_id: event.id,
    kind: event.kind,
    updated_date: event.updated_date,
    input_hash: inputHash(d),
    priority: event.scope === "project" ? 2 : 1,
    scope: event.scope,
    locality_id: event.locality_id,
    project_id: event.project_id || "",
    lead: Object.fromEntries(keysFor(d).map((k) => [k, text(d[k], 500)])),
  };
}

const TERMINAL = new Set(["confirmed_listing", "partial_evidence", "no_website_manual_followup", "site_unreachable", "invalid_input"]);
const REPORT_TERMINAL = new Set(["correction_found", "conflicting_evidence", "unable_to_confirm", "site_unreachable", "invalid_input"]);
const CLAIM_MS = 10 * 60 * 1000;

function bad(status, error) {
  const err = new Error(error);
  err.status = status;
  throw err;
}

export async function fleetAction(db, user, body) {
  if (user?.role !== "admin") bad(403, "Fleet access requires the service account");
  const events = db.PermitOfficeEvent;
  const action = text(body?.action, 30);

  if (action === "list_pending") {
    const limit = Math.min(10, Math.max(1, Number(body?.limit) || 5));
    const rows = [];
    const latest = new Map();
    for (let skip = 0; skip < 2000; skip += 100) {
      const page = await events.filter({ kind: { $in: ["lead", "report", "resolve", "reopen"] } }, "-created_date", 100, skip);
      if (!Array.isArray(page) || !page.length) break;
      for (const event of page) {
        // Newest first: the first resolve/reopen seen decides a report's state.
        if (event.target_id && !latest.has(event.target_id)) latest.set(event.target_id, event.kind);
        if (latest.get(event.id) === "resolve") continue;
        if (leadNeedsResearch(event)) rows.push(leadPayload(event));
      }
      if (page.length < 100) break;
    }
    rows.sort((a, b) => b.priority - a.priority || a.event_id.localeCompare(b.event_id));
    return { leads: rows.slice(0, limit) };
  }

  const id = text(body?.event_id, 80);
  if (!id) bad(400, "event_id required");
  const current = await events.get(id);
  if (!current?.id || !["lead", "report"].includes(current.kind)) bad(404, "Lead not found");
  const hash = inputHash(current.details);
  if (text(body?.input_hash, 20) !== hash) bad(409, "Lead changed since it was read");

  if (action === "claim") {
    if (!leadNeedsResearch(current) && current.details?.fleet?.status !== "claimed") bad(409, "Lead already resolved");
    const fleet = current.details?.fleet || {};
    if (fleet.status === "claimed" && Date.parse(fleet.lease_until || "") > Date.now() && fleet.claim_id !== text(body?.claim_id, 80)) {
      bad(409, "Lead already claimed");
    }
    const claimId = idem(body?.claim_id) || `c${Date.now().toString(36)}`;
    const now = new Date();
    const nextFleet = {
      ...fleet, status: "claimed", input_hash: hash, claim_id: claimId,
      claimed_by: text(body?.worker, 60) || "fleet", claimed_at: now.toISOString(),
      lease_until: new Date(now.getTime() + CLAIM_MS).toISOString(),
      attempts: (fleet.attempts || 0) + 1,
    };
    const details = { ...current.details, fleet: nextFleet };
    const result = await events.updateMany({ id, updated_date: current.updated_date }, { $set: { details } });
    if (!result?.updated) bad(409, "Lead changed while claiming");
    return { claimed: true, claim_id: claimId, lease_until: nextFleet.lease_until };
  }

  if (action === "report") {
    const fleet = current.details?.fleet;
    if (!fleet || fleet.status !== "claimed" || fleet.claim_id !== text(body?.claim_id, 80)) bad(409, "Claim mismatch");
    const outcome = body?.outcome && typeof body.outcome === "object" ? body.outcome : bad(400, "outcome required");
    const status = text(outcome.status, 60);
    if (!(current.kind === "report" ? REPORT_TERMINAL : TERMINAL).has(status)) bad(400, "Unknown outcome status");
    const evidence = Array.isArray(outcome.evidence) ? outcome.evidence.slice(0, 8).map((e) => ({
      kind: text(e?.kind, 40), value: text(e?.value, 300), url: text(e?.url, 500),
    })).filter((e) => e.kind && e.value) : [];
    const nextFleet = {
      ...fleet, status, finished_at: new Date().toISOString(),
      summary: text(outcome.summary, 400), evidence,
      contacts: outcome.contacts && typeof outcome.contacts === "object" ? {
        phone: text(outcome.contacts.phone, 60), email: text(outcome.contacts.email, 254),
        address: text(outcome.contacts.address, 300), website: text(outcome.contacts.website, 500),
      } : undefined,
    };
    const details = { ...current.details, fleet: nextFleet };
    const result = await events.updateMany({ id, updated_date: current.updated_date }, { $set: { details } });
    if (!result?.updated) bad(409, "Lead changed while reporting");
    return { recorded: true, status };
  }

  bad(400, "Unknown fleet action");
}
