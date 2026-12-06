import {
  createFoundationRecordWithRecovery,
  expectedFoundationFields,
  replaceFoundationFieldsIfUnchanged,
} from "./opportunityFoundationPersistence.mjs";

const SOURCE_KEYS = new Set([
  "equipment", "substrates", "supplies", "vinyl", "sign_lighting", "sign_hardware",
  "labor_services", "sign_parts_supplies", "extruded_metals_poles", "concrete_stone",
]);
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const emailOf = (value) => String(value ?? "").trim().toLowerCase();
const PAGE_SIZE = 50;

function text(value, max, label) {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > max) throw bad(`Invalid ${label}.`);
  return value.trim();
}

function proposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("Part details are required.");
  const fields = {
    name: 120, description: 500, target_source_key: 64, material_type: 120, product_type: 120,
    unit_type: 40, supplier: 120, vendor_url: 1000, mfg_part_number: 120, notes: 1000, image_url: 1000,
  };
  const row = Object.fromEntries(Object.entries(fields).map(([key, max]) => [key, text(input[key], max, key)]));
  const cost = input.cost_per_unit;
  if (!row.name || !row.unit_type || !SOURCE_KEYS.has(row.target_source_key)
    || typeof cost !== "number" || !Number.isFinite(cost) || cost < 0 || cost > 10_000_000) {
    throw bad("Enter a part name, inventory category, unit, and nonnegative unit cost.");
  }
  for (const field of ["vendor_url", "image_url"]) {
    if (!row[field]) continue;
    const url = URL.canParse(row[field]) ? new URL(row[field]) : null;
    if (!url || url.protocol !== "https:" || url.username || url.password) throw bad(`${field} must be an HTTPS URL.`);
  }
  return { ...row, cost_per_unit: cost };
}

async function list(entity, query, limit, offset = 0) {
  const rows = await entity.filter(query, "-created_date", limit, offset);
  if (!Array.isArray(rows) || rows.some((row) => !row?.id ||
    Object.entries(query).some(([key, value]) => row[key] !== value))) {
    throw new Error("Inventory request lookup could not be verified.");
  }
  return rows;
}

async function get(entity, id) {
  try {
    const row = await entity.get(id);
    if (row?.id === id) return row;
  } catch (error) {
    if (Number(error?.status ?? error?.response?.status) !== 404) throw error;
  }
  throw bad("Record not found.", 404);
}

async function partOrigin(entities, partId, requestedEstimateId) {
  const part = await get(entities.BuilderPart, partId);
  if (!part.builder_product_id || part.is_active === false
    || !["manual", "manual_addon"].includes(part.builder_sync_state)
    || part.inventory_link_state !== "manual" || part.inventory_item_id) {
    throw bad("Only active, unlinked manual Parts can be submitted.", 409);
  }
  const product = await get(entities.BuilderProduct, part.builder_product_id);
  if (!product.estimate_id || (requestedEstimateId && product.estimate_id !== requestedEstimateId)) {
    throw bad("The Part is not on the supplied estimate.", 409);
  }
  const estimate = await get(entities.AllInOneEstimate, product.estimate_id);
  if (!estimate.line_items?.some((line) => line.builder_product_id === product.id)) {
    throw bad("The Part is no longer on an estimate product.", 409);
  }
  return { part, estimateId: estimate.id };
}

export async function runInventoryPartRequest({ entities, user, body, now = () => new Date().toISOString() }) {
  const actor = emailOf(user?.email);
  if (!actor) throw bad("Authentication required.", 401);
  const admin = user.role === "admin";
  const action = body?.action;
  const entity = entities.InventoryPartRequest;
  if (action === "list_mine" || action === "list_pending") {
    if (action === "list_pending" && !admin) throw bad("Admin access required.", 403);
    const offset = body.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) throw bad("Invalid list offset.");
    const query = action === "list_mine" ? { requested_by_email: actor } : { status: "pending" };
    const rows = await list(entity, query, PAGE_SIZE + 1, offset);
    return { requests: rows.slice(0, PAGE_SIZE), next_offset: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null };
  }

  if (action === "submit") {
    const partId = text(body.source_builder_part_id, 128, "source Part");
    const requestedEstimateId = text(body.estimate_id, 128, "estimate");
    const requestId = text(body.request_id, 64, "submission ID");
    if (!/^[a-zA-Z0-9_-]{16,64}$/.test(requestId)) throw bad("A stable submission ID is required.");
    if (!partId && requestedEstimateId) throw bad("Estimate origin requires a source Part.");
    const key = `inventory-request:${actor}:${requestId}`;
    const lookup = () => list(entity, { creation_request_key: key }, 2);
    const matching = await lookup();
    if (matching.length > 1) throw bad("Multiple matching requests need review.", 409);
    if (matching.length === 1) {
      if ((matching[0].source_builder_part_id || "") !== partId
        || (requestedEstimateId && matching[0].estimate_id !== requestedEstimateId)) {
        throw bad("Submission ID is already in use.", 409);
      }
      return { request: matching[0], reused: true };
    }

    let data;
    let readMatches = lookup;
    if (partId) {
      const { part, estimateId } = await partOrigin(entities, partId, requestedEstimateId);
      const meta = part.builder_data?.one_off_part;
      // The linked Part supplies the price and evidence, not the request body.
      const proposed = proposal({
        ...meta, name: part.part_name, unit_type: part.unit, cost_per_unit: part.frozen_unit_cost,
        target_source_key: meta?.categoryKey || part.builder_data?.catalog_category || body.proposed?.target_source_key,
      });
      data = {
        proposed, source_builder_part_id: partId, estimate_id: estimateId,
        price_evidence: Array.isArray(part.price_evidence) ? part.price_evidence : [],
      };
      readMatches = () => list(entity, { source_builder_part_id: partId, status: "pending" }, 2);
    } else {
      data = { proposed: proposal(body.proposed) };
    }
    const { record, status } = await createFoundationRecordWithRecovery({
      entity, readMatches, label: "Inventory part request",
      data: {
        ...data, status: "pending", creation_request_key: key, requested_by_email: actor,
        requested_by_name: String(user.full_name || user.name || actor).slice(0, 120), requested_at: now(),
      },
    });
    if (record.requested_by_email !== actor) throw bad("A request for this Part is already pending.", 409);
    return { request: record, reused: status !== "created" };
  }

  if (action === "reject" || action === "withdraw") {
    if (action === "reject" && !admin) throw bad("Admin access required.", 403);
    const id = text(body.id, 128, "request ID");
    if (!id) throw bad("Request ID is required.");
    const row = await get(entity, id);
    if (action === "withdraw" && emailOf(row.requested_by_email) !== actor) throw bad("Record not found.", 404);
    const status = action === "reject" ? "rejected" : "withdrawn";
    const note = text(body.decision_note, 1000, "decision note");
    if (action === "reject" && !note) throw bad("A rejection reason is required.");
    if (row.status === status && row.reviewer_email === actor && (row.decision_note || "") === note) return { request: row };
    if (row.status !== "pending") throw bad("Only pending requests can be changed.", 409);
    const patch = { status, reviewer_email: actor, reviewed_at: now(), decision_note: note };
    const request = await replaceFoundationFieldsIfUnchanged({
      entity, recordId: id, expectedFields: expectedFoundationFields(row, patch), nextFields: patch,
      validateChange: ({ current }) => {
        if (current.status !== "pending" || current.requested_by_email !== row.requested_by_email) {
          throw bad("The request changed while saving. Reload and try again.", 409);
        }
      },
    });
    return { request };
  }
  throw bad("Unsupported inventory request action.");
}
