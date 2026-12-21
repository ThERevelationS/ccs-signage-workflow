// estimatorPriceEvidenceAction — WS-X X2-07. The only write path for
// EstimatorPriceEvidence rows. Session-authenticated staff may create,
// list, verify, and retire evidence; all entity access is service-role.
// Vendor-page verification is deliberately fail-closed: trusted HTTPS origins
// only, private/reserved network destinations blocked, manual bounded
// redirects, one 6s fetch timeout, a 1MB response cap, html-ish content only,
// no JavaScript execution, and no meta-refresh following at all.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.53";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";
import { withEntityRateLimitRetry } from "../../shared/entityRateLimitRetry.ts";
import { canonicalModuleKey } from "../../shared/estimatorModules.js";
import { shortDetail, verifyVendorPrice } from "../../shared/vendorPriceVerification.ts";
import { parseInventorySearch, searchInventoryPrices } from "../../shared/inventoryPriceEvidence.ts";

const VERIFY_BATCH_MAX = 5;
const VERIFICATION_ROW_INTERVAL_MS = 15 * 60 * 1000;
const QUOTED_TEXT_CAP = 2000;
const LIST_LIMIT_CAP = 200;

const MASTER_INVENTORY_ENTITIES = Object.freeze(["Inventory"]);
const INVENTORY_UNITS = new Map([
  ["per_foot", "ft"], ["per_piece", "ea"], ["per_pound", "lb"], ["per_sqft", "sf"],
]);

const VERIFICATION_STATUSES = new Set(["unverified", "verified", "unreachable", "mismatch", "stale"]);
const SOURCE_TYPES = new Set(["inventory_record", "vendor_page"]);

const clean = (value: unknown, max = 2000) => String(value ?? "").trim().slice(0, max);
const lowerEmail = (value: unknown) => clean(value, 320).toLowerCase();
const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
// ---------------------------------------------------------------------------
// Evidence validation and inventory lookup
// ---------------------------------------------------------------------------
function parseCostCents(raw: unknown) {
  const value = typeof raw === "number" ? raw : (/^\d+$/.test(String(raw ?? "").trim()) ? Number(String(raw).trim()) : NaN);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000) {
    throw bad("unit_cost_cents must be a non-negative integer no greater than 1000000000.");
  }
  return value;
}

function parseCapturedAt(raw: unknown, nowIso: string) {
  const value = clean(raw, 80);
  if (!value) return nowIso;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) throw bad("captured_at must be a valid ISO date-time.");
  if (ms > Date.now() + 5 * 60 * 1000) throw bad("captured_at cannot be in the future.");
  return new Date(ms).toISOString();
}

function validateUrlSyntax(raw: unknown) {
  const value = clean(raw, 2048);
  if (!value) throw bad("vendor_page evidence requires url.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw bad("url must be a valid absolute http/https URL.");
  }
  if (url.protocol !== "https:") throw bad("url must use HTTPS.");
  if (url.username || url.password) throw bad("url cannot contain embedded credentials.");
  return url.toString();
}

function validateCreateInput(body: any, nowIso: string) {
  const input = body?.evidence && typeof body.evidence === "object" && !Array.isArray(body.evidence) ? body.evidence : body;
  const canonical = canonicalModuleKey(input?.module_key);
  if (!canonical) throw bad("module_key must resolve to a canonical estimator module.");

  const itemDescription = clean(input?.item_description, 500);
  if (itemDescription.length < 2) throw bad("item_description is required.");
  const sourceType = clean(input?.source_type, 40);
  if (!SOURCE_TYPES.has(sourceType)) throw bad("source_type must be inventory_record or vendor_page.");
  const unitCostCents = parseCostCents(input?.unit_cost_cents);
  const unitLabel = clean(input?.unit_label, 24).toLowerCase();
  if (!/^[a-z0-9][a-z0-9_./-]{0,23}$/.test(unitLabel)) {
    throw bad("unit_label is required and may use letters, digits, dot, slash, dash, and underscore only (24 chars max).");
  }
  const currency = String(input?.currency ?? "USD").trim().toUpperCase();
  if (currency !== "USD") throw bad("Only USD price evidence is supported.");
  const capturedAt = parseCapturedAt(input?.captured_at, nowIso);
  const vendorName = clean(input?.vendor_name, 200);
  const specText = clean(input?.spec_text, 4000);
  const inventoryEntity = clean(input?.inventory_entity, 100);
  if (inventoryEntity && !MASTER_INVENTORY_ENTITIES.includes(inventoryEntity)) {
    throw bad("inventory_entity is not a recognized Master Inventory entity.");
  }
  const inventoryPartId = clean(input?.inventory_part_id, 128);
  const quotedText = clean(input?.quoted_text, QUOTED_TEXT_CAP);
  const rawUrl = clean(input?.url, 2048);

  if (sourceType === "inventory_record") {
    if (!inventoryPartId) throw bad("inventory_record evidence requires inventory_part_id.");
    if (rawUrl || quotedText) throw bad("url and quoted_text are only valid for vendor_page evidence.");
  } else {
    if (!vendorName) throw bad("vendor_page evidence requires vendor_name.");
    if (!quotedText) throw bad("vendor_page evidence requires quoted_text.");
    if (inventoryPartId || inventoryEntity) throw bad("inventory links are only valid for inventory_record evidence.");
  }

  return {
    module_key: canonical,
    item_description: itemDescription,
    spec_text: specText,
    vendor_name: vendorName,
    source_type: sourceType,
    inventory_entity: inventoryEntity,
    inventory_part_id: inventoryPartId,
    unit_cost_cents: unitCostCents,
    unit_label: unitLabel,
    currency,
    url: sourceType === "vendor_page" ? validateUrlSyntax(rawUrl) : "",
    quoted_text: quotedText,
    captured_at: capturedAt,
  };
}

const notFoundError = (error: any) => {
  const status = Number(error?.status ?? error?.statusCode ?? error?.response?.status);
  return status === 404 || /not found/i.test(String(error?.message || ""));
};

function inventoryRowActive(row: any) {
  return row?.deleted !== true && row?.is_active !== false && row?.active !== false && row?.legacy_compatibility !== true;
}

function inventoryVendorName(row: any) {
  return clean(row?.vendor_name || row?.supplier || row?.manufacturer || row?.vendor || "", 200);
}

function inventoryCostMatches(row: any, evidence: any) {
  return typeof row?.cost_per_unit === "number"
    && Number.isFinite(row.cost_per_unit)
    && row.cost_per_unit > 0
    && Math.round(row.cost_per_unit * 100) === evidence.unit_cost_cents
    && INVENTORY_UNITS.get(row.unit_type) === evidence.unit_label
    && evidence.currency === "USD";
}

async function findInventoryPart(base44: any, entityName: string, partId: string) {
  const names = entityName ? [entityName] : MASTER_INVENTORY_ENTITIES;
  for (const name of names) {
    const entity = (base44.asServiceRole.entities as any)[name];
    if (!entity?.get) continue;
    let row: any = null;
    try {
      row = await entity.get(partId);
    } catch (error: any) {
      if (notFoundError(error)) row = null;
      else throw error;
    }
    if (row?.id) return { entityName: name, row };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Verification and CAS persistence
// ---------------------------------------------------------------------------
async function verifyEvidenceRow(base44: any, row: any) {
  if (row?.source_type === "inventory_record") {
    const found = await findInventoryPart(base44, clean(row?.inventory_entity, 100), clean(row?.inventory_part_id, 128));
    if (found && inventoryRowActive(found.row) && inventoryCostMatches(found.row, row)) {
      return {
        status: "verified",
        detail: `inventory_record_validated:${found.entityName}`,
        httpStatus: null,
      };
    }
    return { status: "stale", detail: "inventory_record_missing_inactive_or_price_changed", httpStatus: null };
  }

  const url = clean(row?.url, 2048);
  if (!url) return { status: "unreachable", detail: "missing_vendor_page_url", httpStatus: null };
  return verifyVendorPrice(url, row?.quoted_text, Number(row?.unit_cost_cents));
}

async function saveVerificationResult(Evidence: any, row: any, verification: any, actorEmail: string) {
  const at = new Date().toISOString();
  const patch = {
    verification_status: verification.status,
    verification_detail: shortDetail(verification.detail),
    last_verified_http_status: verification.httpStatus ?? null,
    verified_at: at,
    updated_at: at,
    updated_by_email: actorEmail,
  };
  const result = await Evidence.updateMany(
    { id: row.id, updated_date: row.updated_date },
    { $set: patch },
  );
  if (result?.updated !== 1) {
    throw bad("This evidence row changed while verification was being saved. Retry verification.", 409);
  }
  return await Evidence.get(row.id).catch(() => ({ ...row, ...patch }));
}

function verificationRetryAfterSeconds(row: any, nowMs = Date.now()) {
  const last = Date.parse(String(row?.verified_at || ""));
  if (!Number.isFinite(last)) return 0;
  const remaining = VERIFICATION_ROW_INTERVAL_MS - (nowMs - last);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

async function resolveEvidenceRow(Evidence: any, ref: unknown) {
  const key = clean(ref, 128);
  if (!key) return null;
  let row: any = null;
  if (!key.startsWith("epe_")) {
    try {
      row = await Evidence.get(key);
    } catch (error: any) {
      if (!notFoundError(error)) throw error;
    }
  }
  if (!row?.id) {
    const rows = await Evidence.filter({ evidence_id: key }, "-updated_date", 2, 0);
    if (Array.isArray(rows) && rows.length > 1) throw bad("evidence_id is ambiguous.", 409);
    row = Array.isArray(rows) ? rows[0] : null;
  }
  return row?.id ? row : null;
}

// ---------------------------------------------------------------------------
// Action handlers
// ---------------------------------------------------------------------------
async function handleCreate(base44: any, body: any, user: any) {
  const nowIso = new Date().toISOString();
  const input = validateCreateInput(body, nowIso);
  const actorEmail = lowerEmail(user?.email);
  const Evidence = base44.asServiceRole.entities.EstimatorPriceEvidence;
  let verification = {
    status: "unverified",
    detail: "awaiting_inline_verification",
    httpStatus: null as number | null,
  };
  let inventoryEntity = "";
  let vendorName = input.vendor_name;
  let itemDescription = input.item_description;
  let specText = input.spec_text;

  if (input.source_type === "inventory_record") {
    const found = await findInventoryPart(base44, input.inventory_entity, input.inventory_part_id);
    if (!found) throw bad("The linked Master Inventory part was not found.", 404);
    if (!inventoryRowActive(found.row)) throw bad("The linked Master Inventory part is inactive or archived.", 409);
    inventoryEntity = found.entityName;
    if (!inventoryCostMatches(found.row, input)) throw bad("The submitted price and unit must match the current Inventory record.", 409);
    vendorName = inventoryVendorName(found.row);
    itemDescription = [clean(found.row.material_type, 120), clean(found.row.product_type, 120)].filter(Boolean).join(" ");
    if (!itemDescription) throw bad("The linked Inventory record has no material or product type.", 409);
    specText = [clean(found.row.size, 200), clean(found.row.thickness_gauge, 200)].filter(Boolean).join(" / ");
    verification = {
      status: "verified",
      detail: `inventory_record_validated:${found.entityName}`,
      httpStatus: null,
    };
  }

  const verifiedAt = nowIso;
  const row = {
    evidence_id: `epe_${crypto.randomUUID()}`,
    module_key: input.module_key,
    item_description: itemDescription,
    spec_text: specText,
    vendor_name: vendorName,
    source_type: input.source_type,
    inventory_entity: inventoryEntity || null,
    inventory_part_id: input.source_type === "inventory_record" ? input.inventory_part_id : null,
    unit_cost_cents: input.unit_cost_cents,
    unit_label: input.unit_label,
    currency: input.currency,
    url: input.source_type === "vendor_page" ? input.url : null,
    quoted_text: input.source_type === "vendor_page" ? input.quoted_text : null,
    captured_at: input.captured_at,
    verified_at: verifiedAt,
    verification_status: verification.status,
    verification_detail: verification.detail,
    last_verified_http_status: verification.httpStatus,
    is_active: true,
    retired_at: null,
    retired_by_email: "",
    created_by_email: actorEmail,
    updated_by_email: actorEmail,
    created_at: nowIso,
    updated_at: nowIso,
  };
  const created = await Evidence.create(row);

  if (input.source_type === "inventory_record") {
    return Response.json({ success: true, action: "create", record: created }, { status: 201 });
  }

  const inlineVerification = await verifyEvidenceRow(base44, created);
  let finalRecord = created;
  let verificationWriteError = "";
  try {
    finalRecord = await saveVerificationResult(Evidence, created, inlineVerification, actorEmail);
  } catch (error: any) {
    verificationWriteError = clean(error?.message || error, 240);
  }
  return Response.json({
    success: true,
    action: "create",
    record: finalRecord,
    verification: {
      status: inlineVerification.status,
      detail: inlineVerification.detail,
      http_status: inlineVerification.httpStatus,
    },
    ...(verificationWriteError ? { verification_write_error: verificationWriteError } : {}),
  }, { status: 201 });
}

async function handleList(base44: any, body: any) {
  const Evidence = base44.asServiceRole.entities.EstimatorPriceEvidence;
  const query: Record<string, unknown> = {};
  if (body?.module_key !== undefined && clean(body.module_key, 80)) {
    const canonical = canonicalModuleKey(body.module_key);
    if (!canonical) throw bad("module_key filter does not resolve to a canonical estimator module.");
    query.module_key = canonical;
  }
  const vendor = clean(body?.vendor ?? body?.vendor_name, 120);
  if (vendor) {
    query.vendor_name = {
      $regex: vendor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }
  const status = clean(body?.status ?? body?.verification_status, 40);
  if (status) {
    if (!VERIFICATION_STATUSES.has(status)) throw bad("Unknown verification_status filter.");
    query.verification_status = status;
  }
  const sourceType = clean(body?.source_type, 40);
  if (sourceType) {
    if (!SOURCE_TYPES.has(sourceType)) throw bad("Unknown source_type filter.");
    query.source_type = sourceType;
  }
  const updatedSince = clean(body?.updated_since, 80);
  if (updatedSince) {
    const ms = Date.parse(updatedSince);
    if (!Number.isFinite(ms)) throw bad("updated_since must be a valid ISO date-time.");
    query.updated_date = { $gte: new Date(ms).toISOString() };
  }
  if (body?.include_retired !== true) query.is_active = true;

  const requestedLimit = body?.limit === undefined ? 50 : Number(body.limit);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) throw bad("limit must be a positive integer.");
  const limit = Math.min(LIST_LIMIT_CAP, requestedLimit);
  const skip = body?.skip === undefined ? 0 : Number(body.skip);
  if (!Number.isInteger(skip) || skip < 0 || skip > 100000) throw bad("skip must be an integer between 0 and 100000.");

  const rows = await Evidence.filter(query, "-updated_date", limit + 1, skip);
  const items = (Array.isArray(rows) ? rows : []).slice(0, limit);
  const hasMore = Array.isArray(rows) && rows.length > limit;
  return Response.json({
    success: true,
    action: "list",
    items,
    returned: items.length,
    limit,
    skip,
    has_more: hasMore,
    next_skip: hasMore ? skip + limit : null,
  });
}

async function handleVerify(base44: any, body: any, user: any) {
  const Evidence = base44.asServiceRole.entities.EstimatorPriceEvidence;
  const rawList = Array.isArray(body?.ids) ? body.ids : Array.isArray(body?.evidence_ids) ? body.evidence_ids : [body?.id ?? body?.evidence_id];
  const refs = [...new Set(rawList.map((v: unknown) => clean(v, 128)).filter(Boolean))];
  if (!refs.length) throw bad("verify requires id, evidence_id, ids, or evidence_ids.");
  if (refs.length > VERIFY_BATCH_MAX) throw bad(`verify accepts at most ${VERIFY_BATCH_MAX} evidence rows per call.`, 413);

  const rows: any[] = [];
  for (const ref of refs) {
    const row = await resolveEvidenceRow(Evidence, ref);
    if (!row) throw bad(`Evidence row not found: ${ref}`, 404);
    if (!rows.some((existing) => existing.id === row.id)) rows.push(row);
  }

  const actorEmail = lowerEmail(user?.email);
  const results: any[] = [];
  for (const row of rows) {
    const base = { id: row.id, evidence_id: row.evidence_id };
    if (row.is_active === false) {
      results.push({ ...base, ok: false, error: "evidence_retired" });
      continue;
    }
    const retryAfter = verificationRetryAfterSeconds(row);
    if (retryAfter > 0) {
      results.push({ ...base, ok: false, error: "verification_rate_limited", retry_after_seconds: retryAfter });
      continue;
    }
    try {
      const attemptAt = new Date().toISOString();
      const claim = await Evidence.updateMany(
        { id: row.id, updated_date: row.updated_date, is_active: true, verified_at: row.verified_at },
        { $set: { verified_at: attemptAt, verification_status: "unverified", verification_detail: "verification_in_progress" } },
      );
      if (claim?.updated !== 1) throw bad("Evidence changed before verification started.", 409);
      const claimed = await Evidence.get(row.id);
      if (claimed?.verified_at !== attemptAt || claimed?.is_active !== true) throw bad("Evidence changed before verification started.", 409);
      const verification = await verifyEvidenceRow(base44, claimed);
      const saved = await saveVerificationResult(Evidence, claimed, verification, actorEmail);
      results.push({
        ...base,
        ok: true,
        verification_status: verification.status,
        verification_detail: verification.detail,
        http_status: verification.httpStatus,
        verified_at: saved?.verified_at || null,
        record: saved,
      });
    } catch (error: any) {
      results.push({ ...base, ok: false, error: clean(error?.message || error, 240) || "verification_failed" });
    }
  }

  return Response.json({
    success: true,
    action: "verify",
    results,
    returned: results.length,
    verified_count: results.filter((r) => r.ok && r.verification_status === "verified").length,
    rate_limited_count: results.filter((r) => r.error === "verification_rate_limited").length,
    batch_max: VERIFY_BATCH_MAX,
    row_interval_seconds: VERIFICATION_ROW_INTERVAL_MS / 1000,
  });
}

async function handleRetire(base44: any, body: any, user: any) {
  const Evidence = base44.asServiceRole.entities.EstimatorPriceEvidence;
  const row = await resolveEvidenceRow(Evidence, body?.id ?? body?.evidence_id);
  if (!row) throw bad("Evidence row not found.", 404);
  if (row.is_active === false) {
    return Response.json({ success: true, action: "retire", already_retired: true, record: row });
  }
  const at = new Date().toISOString();
  const actorEmail = lowerEmail(user?.email);
  const patch = {
    is_active: false,
    retired_at: at,
    retired_by_email: actorEmail,
    verification_status: "stale",
    verification_detail: "retired_by_staff",
    updated_at: at,
    updated_by_email: actorEmail,
  };
  const result = await Evidence.updateMany(
    { id: row.id, updated_date: row.updated_date },
    { $set: patch },
  );
  if (result?.updated !== 1) throw bad("This evidence row changed in another session. Reload before retiring it.", 409);
  const saved = await Evidence.get(row.id).catch(() => ({ ...row, ...patch }));
  return Response.json({ success: true, action: "retire", record: saved });
}

// Deployed artifact revision — bump to force redeploys when shared modules change.
const ARTIFACT_REVISION = "2026-12-21.vendor-origins-env.3";
void ARTIFACT_REVISION;

Deno.serve(async (req: Request) => {
  const rawBase44 = createClientFromRequest(req);
  const base44 = withEntityRateLimitRetry(rawBase44, { maxRetries: 1 });
  const body = await req.json().catch(() => ({}));
  const user = await authenticateSignShopSession(base44, (body as any)?.session_token).catch(() => null);
  if (!user?.email) return Response.json({ success: false, error: "unauthenticated" }, { status: 401 });

  try {
    const action = clean((body as any)?.action, 40);
    if (action === "create") return await handleCreate(base44, body, user);
    if (action === "list") return await handleList(base44, body);
    if (action === "search_inventory") {
      // The scan paginates every catalog sequentially — a dozen-plus reads in
      // one invocation — so the shared service-role read budget is far more
      // likely to bite mid-scan than on single-read actions. One thin retry
      // leaves catalogs falsely "incomplete" whenever a burst outlasts 1.5s;
      // this path earns a deeper (still bounded, still interactive-scale)
      // retry budget. Cost when uncongested is identical: retries only fire
      // on 429s that would otherwise have truncated the scan.
      const scanEntities = withEntityRateLimitRetry(rawBase44, { maxRetries: 3 }).asServiceRole.entities;
      const result = await searchInventoryPrices(scanEntities, parseInventorySearch(body));
      return Response.json({ success: true, action, ...result });
    }
    if (action === "verify") return await handleVerify(base44, body, user);
    if (action === "retire") return await handleRetire(base44, body, user);
    throw bad("Unsupported action. Use create, list, search_inventory, verify, or retire.");
  } catch (error: any) {
    const status = Number(error?.status ?? error?.statusCode ?? 500);
    if ([400, 401, 403, 404, 409, 413, 429].includes(status)) {
      return Response.json({ success: false, error: clean(error?.message || error, 300) || "Request failed." }, { status });
    }
    console.error("estimatorPriceEvidenceAction error:", error);
    return Response.json({ success: false, error: "Price evidence request failed." }, { status: 500 });
  }
});
