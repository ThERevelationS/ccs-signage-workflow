import { createClientFromRequest } from "npm:@base44/sdk@0.8.25";
import { withEntityRateLimitRetry } from "../../shared/entityRateLimitRetry.ts";
import { pricePermitFeeProject } from "../../shared/permitFeeModel.mjs";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";

const fail = (status: number, error: string) => Response.json({ error }, { status });
const id = (value: unknown) => typeof value === "string" && value.length <= 128 ? value.trim() : "";
const editableStatuses = new Set(["draft", "calculated"]);
const serviceKeys = new Set(["enabled", "mode", "rate", "taxable"]);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return fail(405, "Method not allowed.");
  try {
    const body = await req.json().catch(() => null);
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 1 });
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (!actor?.email) return fail(401, "Authentication required.");

    const { action } = body;
    if (action !== "get_project" && action !== "save_service") return fail(400, "Unknown permit fee action.");
    const estimateId = id(body.estimate_id);
    const projectId = id(body.project_id);
    if (!estimateId || !projectId) return fail(400, "Estimate and project IDs are required.");

    const { AllInOneEstimate, PermitFeeProject } = base44.asServiceRole.entities;
    const estimate = await AllInOneEstimate.get(estimateId);
    const lines = Array.isArray(estimate?.line_items) ? estimate.line_items : [];
    if (estimate?.id !== estimateId || estimate.deleted === true || !lines.some(
      (line: any) => line?.module_key === "permitting" && line.project_id === projectId,
    )) return fail(404, "Linked permit fee project not found.");
    const project = await PermitFeeProject.get(projectId);
    if (project?.id !== projectId || project.estimate_id !== estimateId) {
      return fail(404, "Linked permit fee project not found.");
    }
    const editable = editableStatuses.has(estimate.status ?? "draft") && !estimate.work_order_id && !project.work_order_id;
    const pending = lines.some((line: any) => line?.price_acceptance_pending?.key);
    if (action === "get_project") return Response.json({
      success: true, project, can_edit_service: editable && !pending, estimate_updated_date: estimate.updated_date,
    });

    if (!editable) {
      return fail(409, "Permit service edits require an unconverted draft or calculated estimate.");
    }
    if (pending) {
      return fail(409, "Resume the pending Builder change before editing permit service.");
    }
    const estimateVersion = id(body.expected_estimate_updated_date);
    const projectVersion = id(body.expected_project_updated_date);
    if (!estimateVersion || !projectVersion) return fail(400, "Both record versions are required.");
    if (estimateVersion !== estimate.updated_date || projectVersion !== project.updated_date) {
      return fail(409, "The estimate or project changed. Reload before saving.");
    }

    const service = body.service_section;
    if (!service || typeof service !== "object" || Array.isArray(service) ||
        Object.keys(service).some((key) => !serviceKeys.has(key)) ||
        typeof service.enabled !== "boolean" || typeof service.taxable !== "boolean" ||
        (service.mode !== "flat" && service.mode !== "per_office") ||
        typeof service.rate !== "number" || !Number.isFinite(service.rate) ||
        service.rate < 0 || !Number.isSafeInteger(Math.round(service.rate * 100))) {
      return fail(400, "Provide valid permit service settings only.");
    }
    const { enabled, mode, rate, taxable } = service;
    const serviceSection = { enabled, mode, rate, taxable };
    const { serviceQuantity, quoteCost } = pricePermitFeeProject({ ...project, service_section: serviceSection });
    const result = await PermitFeeProject.updateMany(
      { id: projectId, estimate_id: estimateId, updated_date: projectVersion },
      { $set: { service_section: { ...serviceSection, quantity: serviceQuantity, total: quoteCost }, total_cost: quoteCost } },
    );
    if (result?.updated !== 1) return fail(409, "The project changed. Reload before saving.");
    return Response.json({ success: true, total_cost: quoteCost });
  } catch (error: any) {
    const status = Number(error?.status ?? error?.response?.status);
    if (status === 401) return fail(401, "Authentication required.");
    if (status === 404) return fail(404, "Linked permit fee project not found.");
    if (status === 409 || status === 429 || status === 503) {
      return fail(status, "Permit fee project is temporarily unavailable. Reload and try again.");
    }
    console.error("permitFeeAction error:", error?.name ?? "unknown");
    return fail(500, "Permit fee project could not be processed.");
  }
});
