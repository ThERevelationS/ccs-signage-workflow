import { createClientFromRequest } from "npm:@base44/sdk@0.8.25";
import { withEntityRateLimitRetry } from "../../shared/entityRateLimitRetry.ts";
import { pricePermitFeeProject } from "../../shared/permitFeeModel.mjs";
import { copyPermitFeeProject } from "../../shared/permitFeeCopy.mjs";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";

const fail = (status: number, error: string) => Response.json({ error }, { status });
const id = (value: unknown) => typeof value === "string" && value.length <= 128 ? value.trim() : "";
const editableStatuses = new Set(["draft", "calculated"]);
const serviceKeys = new Set(["enabled", "mode", "rate", "taxable"]);
const isUnusedPlaceholder = (section: any) => section?.status === "placeholder" &&
  section.actual_amount == null && !section.amount_source && !section.entered_at && !section.entered_by &&
  !section.paid_date && !section.permit_line_item_id && !section.invoiced_invoice_id && section.invoiced_amount == null;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return fail(405, "Method not allowed.");
  try {
    const body = await req.json().catch(() => null);
    const client = createClientFromRequest(req);
    const base44 = withEntityRateLimitRetry(client, { maxRetries: 1 });
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (!actor?.email) return fail(401, "Authentication required.");

    const { action } = body;
    if (!["get_project", "save_service", "save_offices", "provision_project", "check_removal", "accept_price", "link_work_order", "attach_work_order_fee"].includes(action)) return fail(400, "Unknown permit fee action.");
    const estimateId = id(body.estimate_id);
    const projectId = id(body.project_id);
    if (!estimateId || (action !== "provision_project" && !projectId)) return fail(400, "Estimate and project IDs are required.");

    const { AllInOneEstimate, PermitFeeProject, PermitLocality } = base44.asServiceRole.entities;
    const estimate = await AllInOneEstimate.get(estimateId);
    const lines = Array.isArray(estimate?.line_items) ? estimate.line_items : [];
    if (estimate?.id !== estimateId || estimate.deleted === true) return fail(404, "Estimate not found.");
    if (action === "provision_project") {
      const lineId = id(body.line_id);
      const version = id(body.expected_estimate_updated_date);
      if (!lineId || !version) return fail(400, "A pending line ID and estimate version are required.");
      if (version !== estimate.updated_date || !editableStatuses.has(estimate.status ?? "draft") || estimate.work_order_id) {
        return fail(409, "Reload an unconverted draft or calculated estimate before provisioning a permit project.");
      }
      const matches = lines.filter((row: any) => row?.line_id === lineId);
      const line = matches[0];
      const pending = line?.price_acceptance_pending;
      if (matches.length !== 1 || line.module_key !== "permitting" || line.owned !== true ||
          pending?.kind !== "builder_blank_product_insert" || pending.estimate_id !== estimateId ||
          pending.estimate_line_id !== lineId || pending.module_key !== "permitting" ||
          pending.source_entity !== "PermitFeeProject" || pending.is_custom !== false ||
          !id(pending.key) || !id(pending.product_name) || line.project_id !== pending.source_project_id) {
        return fail(409, "No matching pending Permitting product insertion was found.");
      }
      const key = `permit-add:${estimateId}:${lineId}:${pending.key}`;
      const lookup = () => PermitFeeProject.filter({ creation_request_key: key }, "-created_date", 2);
      let rows = await lookup();
      if (!Array.isArray(rows)) return fail(503, "Permit project recovery lookup was unavailable.");
      if (!rows.length && !line.project_id) {
        let setup: Record<string, unknown> = {
          jurisdictions: [], fee_sections: [],
          service_section: { enabled: false, mode: "flat", rate: 0, quantity: 0, total: 0, taxable: false },
          total_cost: 0, actual_fees_total: 0,
        };
        if (pending.permit_copy_source != null) {
          const sourceEstimateId = id(pending.permit_copy_source.estimate_id);
          const sourceLineId = id(pending.permit_copy_source.line_id);
          const sourceProjectId = id(pending.permit_copy_source.project_id);
          if (!sourceEstimateId || !sourceLineId || !sourceProjectId) return fail(400, "Invalid permit copy source.");
          const sourceEstimate = sourceEstimateId === estimateId ? estimate : await AllInOneEstimate.get(sourceEstimateId);
          const sourceLines = (Array.isArray(sourceEstimate?.line_items) ? sourceEstimate.line_items : [])
            .filter((row: any) => row?.line_id === sourceLineId);
          const sourceLine = sourceLines?.[0];
          if (sourceEstimate?.id !== sourceEstimateId || sourceEstimate.deleted === true || sourceLines?.length !== 1 ||
              sourceLine.module_key !== "permitting" || sourceLine.project_id !== sourceProjectId || sourceLine.price_acceptance_pending?.key) {
            return fail(409, "The permit copy source no longer matches a completed Product.");
          }
          const source = await PermitFeeProject.get(sourceProjectId);
          if (source?.id !== sourceProjectId || source.estimate_id !== sourceEstimateId) {
            return fail(409, "The permit copy source is not owned by its estimate.");
          }
          setup = copyPermitFeeProject(source);
        }
        // Issue one create per attempt; verify the recovery key even if the receipt is lost.
        let created;
        let createError;
        try {
          created = await client.asServiceRole.entities.PermitFeeProject.create({
            ...setup, creation_request_key: key, estimate_id: estimateId, project_name: pending.product_name.trim(),
            site_address: estimate.site_address || "",
          });
        } catch (error) {
          createError = error;
        }
        rows = await lookup();
        if (!Array.isArray(rows)) return fail(503, "Reload before retrying permit project creation.");
        if (!rows.length && createError) throw createError;
        if (created?.id && rows.length === 1 && rows[0]?.id !== created.id) {
          return fail(409, "Permit project creation receipt conflicts with the recovery lookup.");
        }
      }
      if (rows.length !== 1 || !rows[0]?.id || rows[0].estimate_id !== estimateId || rows[0].work_order_id ||
          (line.project_id && rows[0].id !== line.project_id)) {
        return fail(409, "The pending permit project could not be uniquely verified. Reload before retrying.");
      }
      return Response.json({ success: true, project: rows[0] });
    }

    if (!lines.some(
      (line: any) => line?.module_key === "permitting" && line.project_id === projectId,
    )) return fail(404, "Linked permit fee project not found.");
    let project = await PermitFeeProject.get(projectId);
    if (project?.id !== projectId || project.estimate_id !== estimateId) {
      return fail(404, "Linked permit fee project not found.");
    }
    if (action === "link_work_order") {
      const workOrderId = id(body.work_order_id);
      const linked = lines.filter((line: any) => line?.project_id === projectId);
      if (!workOrderId || estimate.status !== "approved" || estimate.work_order_id !== workOrderId ||
          linked.length !== 1 || linked[0].owned !== true || lines.some((line: any) => line?.price_acceptance_pending?.key) ||
          (project.work_order_id && project.work_order_id !== workOrderId) || !project.updated_date) {
        return fail(409, "A verified approved estimate and its linked Work Order are required for permit handoff.");
      }
      const { WorkOrder, PermitLineItem } = base44.asServiceRole.entities;
      const workOrder = await WorkOrder.get(workOrderId);
      if (workOrder?.id !== workOrderId || workOrder.deleted === true ||
          (workOrder.estimate_id !== estimateId && !(Array.isArray(workOrder.estimate_ids) && workOrder.estimate_ids.includes(estimateId)))) {
        return fail(409, "The Work Order does not link back to this estimate.");
      }

      // Claim the project before creating any rows. The CAS on updated_date
      // admits exactly one concurrent first-handoff writer; a loser retries
      // and recovers through the project/section lookup below. Sections are
      // frozen once the estimate is approved and converted, so the claim
      // cannot race office setup.
      if (project.work_order_id !== workOrderId) {
        const claim = await PermitFeeProject.updateMany(
          { id: projectId, estimate_id: estimateId, updated_date: project.updated_date },
          { $set: { work_order_id: workOrderId } },
        );
        if (claim?.updated !== 1) {
          return fail(409, "Permit handoff is already in progress or the project changed. Retry to recover its permit lines.");
        }
        const claimed = await PermitFeeProject.get(projectId);
        if (claimed?.id !== projectId || claimed.work_order_id !== workOrderId || !claimed.updated_date) {
          return fail(409, "The permit project claim could not be verified. Retry the handoff.");
        }
        project = claimed;
      }

      let sections = project.fee_sections ?? [];
      if (!Array.isArray(sections)) return fail(409, "Permit sections could not be verified.");
      const active = sections.filter((section: any) => section?.status !== "removed");
      if (active.some((section: any) => !id(section?.id) || !id(section.locality_id) || !id(section.locality_office_id)) ||
          new Set(active.map((section: any) => section.id)).size !== active.length) {
        return fail(409, "Permit sections have missing or duplicate identities.");
      }

      const lookup = async (section: any) => {
        const rows = await PermitLineItem.filter({ permit_fee_project_id: projectId, permit_fee_section_id: section.id }, "-created_date", 2);
        if (!Array.isArray(rows)) throw Object.assign(new Error("Permit line lookup unavailable"), { status: 503 });
        if (rows.length > 1 || (section.permit_line_item_id && rows[0]?.id !== section.permit_line_item_id) ||
            (rows.length === 1 && (!rows[0]?.id || rows[0].work_order_id !== workOrderId || rows[0].estimate_id !== estimateId ||
              rows[0].permit_fee_project_id !== projectId || rows[0].permit_fee_section_id !== section.id))) {
          throw Object.assign(new Error("Conflicting permit line links"), { status: 409 });
        }
        return rows[0];
      };
      // Validate all links before writing. The project/section tuple recovers a
      // created row even if the create receipt or the final project CAS is lost.
      for (const section of active) await lookup(section);
      const links = new Map<string, string>();
      for (const section of active) {
        let row = await lookup(section);
        if (!row) {
          // An existing Work Order link is not a create claim for this section.
          // Claim once, and recover by lookup only if the outcome is unknown.
          if (sections.find((candidate: any) => candidate.id === section.id)?.permit_line_create_claimed === true) {
            return fail(409, "Permit line creation could not be verified and needs reconciliation before another create.");
          }
          const claim = await PermitFeeProject.updateMany(
            { id: projectId, estimate_id: estimateId, updated_date: project.updated_date },
            { $set: { fee_sections: sections.map((candidate: any) => candidate.id === section.id
              ? { ...candidate, permit_line_create_claimed: true } : candidate) } },
          );
          if (claim?.updated !== 1) return fail(409, "The permit project changed during handoff. Retry to recover its permit lines.");
          const claimed = await PermitFeeProject.get(projectId);
          if (claimed?.id !== projectId || claimed.work_order_id !== workOrderId || !claimed.updated_date ||
              claimed.updated_date === project.updated_date || !Array.isArray(claimed.fee_sections) ||
              !claimed.fee_sections.some((candidate: any) => candidate.id === section.id && candidate.permit_line_create_claimed === true)) {
            return fail(409, "Permit line creation could not be verified and needs reconciliation before another create.");
          }
          project = claimed;
          sections = claimed.fee_sections;
          let created;
          try {
            created = await client.asServiceRole.entities.PermitLineItem.create({
              work_order_id: workOrderId, work_order_title: workOrder.title || "",
              row_name: section.office_name || section.locality_name || "Permit office",
              locality_id: section.locality_id, locality_name: section.locality_name || "",
              locality_office_id: section.locality_office_id,
              ...(section.office_type ? { office_types: [section.office_type] } : {}),
              status: "active", estimate_id: estimateId,
              permit_fee_project_id: projectId, permit_fee_section_id: section.id,
            });
          } catch {
            // The write may have succeeded even if its receipt was lost.
          }
          row = await lookup(section);
          if (!row || (created?.id && row.id !== created.id)) return fail(409, "Permit line creation could not be verified and needs reconciliation before another create.");
        }
        links.set(section.id, row.id);
      }
      if (active.some((section: any) => section.permit_line_item_id !== links.get(section.id))) {
        const result = await PermitFeeProject.updateMany(
          { id: projectId, estimate_id: estimateId, updated_date: project.updated_date },
          { $set: {
            fee_sections: sections.map((section: any) => section.status === "removed"
              ? section : { ...section, permit_line_item_id: links.get(section.id) }),
          } },
        );
        if (result?.updated !== 1) return fail(409, "The permit project changed during handoff. Retry to recover its permit lines.");
      }
      return Response.json({ success: true, linked_sections: links.size });
    }
    const editable = editableStatuses.has(estimate.status ?? "draft") && !estimate.work_order_id && !project.work_order_id;
    if (action === "check_removal") {
      const linked = lines.filter((line: any) => line?.project_id === projectId);
      const line = linked[0];
      if (!editable || linked.length !== 1 || line.line_id !== id(body.line_id) || line.owned !== true) {
        return fail(409, "Only an owned, unshared Permit Fee Project on an unconverted draft or calculated estimate can be removed.");
      }
      const marker = line.price_acceptance_pending;
      if (marker?.key && (marker.kind !== "builder_product_remove" || marker.key !== body.removal_key ||
          marker.estimate_id !== estimateId || marker.estimate_line_id !== line.line_id || marker.project_id !== projectId)) {
        return fail(409, "Another Builder change is pending for this Permit Fee Project.");
      }
      if (!project.updated_date || (body.expected_project_updated_date && body.expected_project_updated_date !== project.updated_date)) {
        return fail(409, "The Permit Fee Project changed. Reload before removing it.");
      }
      const sections = project.fee_sections ?? [];
      if (!Array.isArray(sections) || !sections.every(isUnusedPlaceholder) ||
          (project.actual_fees_total != null && project.actual_fees_total !== 0)) {
        return fail(409, "This project has permit fee history. Keep it attached and review it in Permitting.");
      }
      const links = await base44.asServiceRole.entities.PermitLineItem.filter({ permit_fee_project_id: projectId }, "-created_date", 1);
      if (!Array.isArray(links)) return fail(503, "Permit line links could not be checked.");
      if (links.length) return fail(409, "This project has linked permit work. Keep it attached and review it in Permitting.");
      return Response.json({ success: true, project_updated_date: project.updated_date });
    }
    const pending = lines.some((line: any) => line?.price_acceptance_pending?.key);
    const permitLines = lines.filter((line: any) => line?.module_key === "permitting" && line.project_id === projectId);
    if (action === "attach_work_order_fee") {
      const workOrderId = id(estimate.work_order_id);
      const rowId = id(body.permit_line_item_id);
      if (!rowId || estimate.status !== "approved" || !workOrderId || project.work_order_id !== workOrderId ||
          pending || permitLines.length !== 1 || permitLines[0].owned !== true ||
          lines.filter((line: any) => line?.module_key === "permitting").length !== 1) {
        return fail(409, "An approved estimate with one owned Permitting product and a completed Work Order handoff is required.");
      }
      const { WorkOrder, PermitLineItem } = base44.asServiceRole.entities;
      const job = await WorkOrder.get(workOrderId).catch(() => null);
      const combined = Array.isArray(job?.estimate_ids) ? job.estimate_ids : [];
      if (job?.id !== workOrderId || job.deleted === true ||
          (job.estimate_id !== estimateId && !combined.includes(estimateId))) {
        return fail(409, "The Work Order does not link back to this estimate.");
      }
      const combinedJob = combined.some((candidate: string) => candidate !== estimateId) ||
        !!(job.estimate_id && job.estimate_id !== estimateId);
      const sectionId = `work-order-fee:${rowId}`;
      const scope = (row: any) => row?.id === rowId && row.work_order_id === workOrderId && row.deleted !== true &&
        (!row.estimate_id || row.estimate_id === estimateId) && (!combinedJob || row.estimate_id === estimateId);
      const stamped = (row: any) => scope(row) && row.estimate_id === estimateId &&
        row.permit_fee_project_id === projectId && row.permit_fee_section_id === sectionId;
      let row = await PermitLineItem.get(rowId).catch(() => null);
      if (!scope(row) || !id(row.locality_id) || !id(row.locality_office_id) ||
          (!stamped(row) && (row.permit_fee_project_id || row.permit_fee_section_id)) ||
          (row.jurisdiction_fee_status !== "waived" &&
            !(typeof row.jurisdiction_fee_amount === "number" && Number.isFinite(row.jurisdiction_fee_amount) && row.jurisdiction_fee_amount >= 0))) {
        return fail(409, "This permit line does not have a verified office, actual fee, and unambiguous estimate link.");
      }
      const sections = project.fee_sections;
      if (!Array.isArray(sections) || !project.updated_date ||
          sections.some((section: any) => section?.status !== "removed" && !section?.permit_line_item_id)) {
        return fail(409, "Finish the Work Order permit handoff before linking another fee.");
      }
      const matches = sections.filter((section: any) => section?.id === sectionId || section?.permit_line_item_id === rowId);
      if (matches.length) {
        if (matches.length === 1 && matches[0].id === sectionId && matches[0].permit_line_item_id === rowId &&
            matches[0].status !== "removed" && stamped(row)) return Response.json({ success: true });
        return fail(409, "The permit line already has a conflicting section link.");
      }
      if (!stamped(row)) {
        if (!row.updated_date) return fail(409, "The permit line version is missing. Reload before linking.");
        try {
          await PermitLineItem.updateMany(
            { id: rowId, work_order_id: workOrderId, updated_date: row.updated_date },
            { $set: { estimate_id: estimateId, permit_fee_project_id: projectId, permit_fee_section_id: sectionId } },
          );
        } catch {
          // Confirm the link by reading it back, including after a lost receipt.
        }
        row = await PermitLineItem.get(rowId).catch(() => null);
        if (!stamped(row)) return fail(409, "The permit line link could not be verified. Reload and retry.");
      }
      const section = {
        id: sectionId, status: "placeholder", permit_line_item_id: rowId,
        locality_id: row.locality_id, locality_office_id: row.locality_office_id,
        locality_name: typeof row.locality_name === "string" ? row.locality_name : "",
        office_name: typeof row.row_name === "string" ? row.row_name : "",
      };
      const saved = await PermitFeeProject.updateMany(
        { id: projectId, estimate_id: estimateId, work_order_id: workOrderId, updated_date: project.updated_date },
        { $set: { fee_sections: [...sections, section] } },
      );
      if (saved?.updated !== 1) return fail(409, "The project changed. Retry to finish linking this permit line.");
      return Response.json({ success: true });
    }
    if (action === "get_project") {
      const sections = Array.isArray(project.fee_sections) ? project.fee_sections : [];
      const linked = sections.filter((section: any) => section?.status !== "removed" && id(section?.permit_line_item_id));
      const actuals = [];
      for (let offset = 0; offset < linked.length; offset += 5) {
        const batch = await Promise.all(linked.slice(offset, offset + 5).map(async (section: any) => {
          const lineId = id(section.permit_line_item_id);
          const workOrderId = id(project.work_order_id);
          const row = workOrderId && estimate.work_order_id === workOrderId
            ? await base44.asServiceRole.entities.PermitLineItem.get(lineId).catch(() => null)
            : null;
          const section_id = section.id;
          if (row?.id !== lineId || row.work_order_id !== workOrderId || row.estimate_id !== estimateId ||
              row.permit_fee_project_id !== projectId || row.permit_fee_section_id !== section_id) {
            return { section_id, status: "unavailable" };
          }
          if (row.jurisdiction_fee_status === "waived") return { section_id, status: "waived" };
          const amount = row.jurisdiction_fee_amount;
          if (amount == null) return { section_id, status: "placeholder" };
          if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
            return { section_id, status: "unavailable" };
          }
          return { section_id, status: row.jurisdiction_fee_status === "paid" ? "paid" : "amount_entered", amount };
        }));
        actuals.push(...batch);
      }
      const reconciliation = { unmapped: [], incomplete: false };
      const workOrderId = id(estimate.work_order_id);
      if (workOrderId) {
        const { WorkOrder, PermitLineItem } = base44.asServiceRole.entities;
        const job = await WorkOrder.get(workOrderId).catch(() => null);
        const combined = Array.isArray(job?.estimate_ids) ? job.estimate_ids : [];
        if (job?.id !== workOrderId || job.deleted === true ||
            (job.estimate_id !== estimateId && !combined.includes(estimateId))) {
          reconciliation.incomplete = true;
        } else {
          const limit = 100;
          const rows = await PermitLineItem.filter({ work_order_id: workOrderId }, "id", limit).catch(() => null);
          const mapped = new Set(sections.map((section: any) => id(section?.permit_line_item_id)).filter(Boolean));
          const combinedJob = combined.some((candidate: string) => candidate !== estimateId) ||
            !!(job.estimate_id && job.estimate_id !== estimateId);
          reconciliation.incomplete = !Array.isArray(rows) || rows.length >= limit;
          reconciliation.unmapped = (Array.isArray(rows) ? rows.slice(0, limit) : [])
            .filter((row: any) => id(row?.id) && row.work_order_id === workOrderId && row.deleted !== true &&
              !mapped.has(row.id) && (!row.estimate_id || row.estimate_id === estimateId) &&
              (!row.permit_fee_project_id || row.permit_fee_project_id === projectId) &&
              (!combinedJob || row.estimate_id === estimateId) &&
              (row.jurisdiction_fee_status === "waived" ||
                (typeof row.jurisdiction_fee_amount === "number" && Number.isFinite(row.jurisdiction_fee_amount) && row.jurisdiction_fee_amount >= 0)))
            .map((row: any) => ({
              can_attach: estimate.status === "approved" && !pending && permitLines.length === 1 &&
                permitLines[0].owned === true && lines.filter((line: any) => line?.module_key === "permitting").length === 1 &&
                project.work_order_id === workOrderId && sections.every((section: any) => section?.status === "removed" || section?.permit_line_item_id) &&
                !!id(row.locality_id) && !!id(row.locality_office_id) &&
                ((!row.permit_fee_project_id && !row.permit_fee_section_id) ||
                  (row.estimate_id === estimateId && row.permit_fee_project_id === projectId && row.permit_fee_section_id === `work-order-fee:${row.id}`)),
              id: row.id,
              name: typeof row.row_name === "string" ? row.row_name.slice(0, 160) : "",
              amount: row.jurisdiction_fee_status === "waived" ? null : row.jurisdiction_fee_amount,
            }));
        }
      }
      return Response.json({
        success: true, project, actuals, reconciliation, can_edit_service: editable && !pending, estimate_updated_date: estimate.updated_date,
        price_needs_acceptance: editable && permitLines.length === 1 &&
          (permitLines[0].updated_date_snapshot !== project.updated_date ||
            typeof permitLines[0].permit_service_taxable_snapshot !== "boolean" || !permitLines[0].permit_actuals_snapshot),
      });
    }

    if (!editable) {
      return fail(409, "Permit setup edits require an unconverted draft or calculated estimate.");
    }
    if (pending) {
      return fail(409, "Resume the pending Builder change before editing permit setup.");
    }
    const estimateVersion = id(body.expected_estimate_updated_date);
    const projectVersion = id(body.expected_project_updated_date);
    if (!estimateVersion || !projectVersion) return fail(400, "Both record versions are required.");
    if (estimateVersion !== estimate.updated_date || projectVersion !== project.updated_date) {
      return fail(409, "The estimate or project changed. Reload before saving.");
    }

    if (action === "accept_price") {
      const line = permitLines[0];
      if (permitLines.length !== 1 || !line?.line_id || line.owned !== true) {
        return fail(409, "A single owned Permits & Fees product is required to accept pricing.");
      }
      const { quoteCost, serviceTaxable, permitFees } = pricePermitFeeProject(project);
      const snapshot = {
        total_snapshot: quoteCost,
        live_total_snapshot: quoteCost,
        customer_price_snapshot: quoteCost,
        live_customer_price_snapshot: quoteCost,
        permit_service_taxable_snapshot: serviceTaxable,
        permit_actuals_snapshot: permitFees,
        updated_date_snapshot: projectVersion,
        price_state: "current",
      };
      if (Object.entries(snapshot).every(([key, value]) =>
        key === "permit_actuals_snapshot"
          ? Object.entries(permitFees).every(([field, count]) => line[key]?.[field] === count)
          : line[key] === value
      )) return Response.json({ success: true, total_cost: quoteCost });

      const result = await AllInOneEstimate.updateMany(
        { id: estimateId, updated_date: estimateVersion },
        { $set: {
          line_items: lines.map((row: any) => row === line ? { ...row, ...snapshot } : row),
          pricing_stale: true,
          pricing_stale_reason: estimate.pricing_stale_reason || "Permit service pricing changed. Save the estimate before sending.",
        } },
      );
      if (result?.updated !== 1) return fail(409, "The estimate changed before accepting permit pricing. Reload before retrying.");
      return Response.json({ success: true, total_cost: quoteCost });
    }

    const compare = { id: projectId, estimate_id: estimateId, updated_date: projectVersion };
    if (action === "save_offices") {
      const selections = body.offices;
      if (!Array.isArray(selections) || selections.length > 50) return fail(400, "Select up to 50 permit offices.");
      const selectionsByLocality = new Map<string, Set<string>>();
      for (const row of selections) {
        const localityId = id(row?.locality_id);
        const officeId = id(row?.locality_office_id);
        if (!localityId || !officeId) return fail(400, "Locality and office IDs are required.");
        const offices = selectionsByLocality.get(localityId) ?? new Set<string>();
        if (offices.has(officeId)) return fail(400, "An office can only be selected once per locality.");
        offices.add(officeId);
        selectionsByLocality.set(localityId, offices);
      }
      if (selectionsByLocality.size > 10) return fail(400, "Select offices from up to 10 localities.");

      const existing = Array.isArray(project.fee_sections) ? project.fee_sections : [];
      const isDraft = isUnusedPlaceholder;
      // Office setup may replace only unused TBDs. Keep all recorded, linked, and removed sections.
      const feeSections = existing.filter((section: any) => !isDraft(section));
      const jurisdictions = [];
      for (const [localityId, officeIds] of selectionsByLocality) {
        const locality = await PermitLocality.get(localityId);
        if (locality?.id !== localityId || locality.deleted === true) return fail(400, "Select an active permit locality.");
        const localityName = locality.name || "";
        jurisdictions.push({ locality_id: localityId, locality_name: localityName });
        for (const officeId of officeIds) {
          const matches = (Array.isArray(locality.offices) ? locality.offices : []).filter((office: any) => office?.id === officeId);
          if (matches.length !== 1) return fail(400, "A selected office is no longer available in its locality.");
          const previous = existing.filter((section: any) => section.locality_id === localityId && section.locality_office_id === officeId);
          if (previous.some((section: any) => section.status === "removed")) {
            return fail(409, "A removed office needs review in Permitting before it can be selected again.");
          }
          if (previous.some((section: any) => !isDraft(section))) continue;
          const office = matches[0];
          feeSections.push({
            id: previous[0]?.id ?? crypto.randomUUID(),
            locality_id: localityId, locality_name: localityName, locality_office_id: officeId,
            office_name: office.name || "", office_type: office.office_types?.[0] || office.office_type || "",
            status: "placeholder",
            ...(previous[0]?.notes ? { notes: previous[0].notes } : {}),
          });
        }
      }
      const retainedLocalities = new Set(jurisdictions.map((row) => row.locality_id));
      for (const section of feeSections) {
        if (!section.locality_id || retainedLocalities.has(section.locality_id)) continue;
        retainedLocalities.add(section.locality_id);
        jurisdictions.push({ locality_id: section.locality_id, locality_name: section.locality_name || "" });
      }
      const { quoteCost, serviceQuantity } = pricePermitFeeProject({ ...project, fee_sections: feeSections });
      const result = await PermitFeeProject.updateMany(compare, { $set: {
        fee_sections: feeSections, jurisdictions, total_cost: quoteCost,
        ...(project.service_section ? {
          service_section: { ...project.service_section, quantity: serviceQuantity, total: quoteCost },
        } : {}),
      } });
      if (result?.updated !== 1) return fail(409, "The project changed. Reload before saving.");
      return Response.json({ success: true, total_cost: quoteCost });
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
      compare,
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
