import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';

// X2-01b legacy-line conversion (Brett 2026-12-22: "I don't want anything labeled
// legacy. I want a full seamless conversion."). Pre-module estimate lines — the
// CoreBridge-import population — carry no module_key and no builder linkage, so
// module-scoped logic (reporting, reconciliation, evidence, parts) can never see
// them. Analysis proved mechanical per-line inference impossible (uniform quote
// shapes, zero builder links, 540 distinct free-text builder_name values), but
// unnecessary: the lines ARE freeform staff-entered customer-quote lines, which
// is exactly what the custom_items module models — and the system already treats
// their money that way (customer price falls back to total_snapshot; internal
// cost uses the same value — zero-margin in-model). Conversion is therefore
// lossless and semantic, not a heuristic guess.
//
// Per legacy line: mint one CustomItemsProject (single item, extended cost ==
// total_snapshot exactly) and stamp the line module_key:"custom_items" +
// project_id. From then on the standard machinery treats the line exactly like
// a native custom-items section: the BuilderProduct is born frozen at the same
// value on first open (no divergence, no noise), and any staff edit saves
// through the auto-accept path.
//
// Batch contract: estimates page oldest-first; each invocation converts at most
// `limit` estimates inside a time budget and returns next_offset. Idempotent —
// stamped lines skip; project creates are keyed by deterministic
// creation_request_key so a mid-estimate crash reuses the orphaned project
// instead of duplicating. Estimates with an in-flight Builder recovery or a
// lost CAS race skip untouched and are retried by the next run.

const BATCH_TIME_BUDGET_MS = 42000;
const PAGE = 25;

const num = (v: unknown, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

Deno.serve(async (request: Request) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(request));
    const body = await request.json().catch(() => ({}));
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (actor.role !== 'admin') {
      return Response.json({ success: false, error: 'Admin access required' }, { status: 403 });
    }
    const action = String(body?.action || 'dry_run');
    if (action !== 'dry_run' && action !== 'migrate') {
      return Response.json({ success: false, error: 'action must be dry_run or migrate' }, { status: 400 });
    }
    const apply = action === 'migrate';
    const offset = Math.max(0, num(body?.offset, 0));
    const limit = Math.min(50, Math.max(1, num(body?.limit, 10)));
    const deadline = Date.now() + BATCH_TIME_BUDGET_MS;
    const entities = base44.asServiceRole.entities;

    const estimates = await entities.AllInOneEstimate.filter({}, 'created_date', Math.min(limit, PAGE), offset);
    const rows = Array.isArray(estimates) ? estimates : [];
    const report = {
      success: true,
      action,
      offset,
      scanned_estimates: rows.length,
      estimates_converted: 0,
      estimates_skipped: 0,
      lines_converted: 0,
      projects_created: 0,
      projects_reused: 0,
      write_failures: 0,
      skipped: [] as any[],
      next_offset: 0, // computed after the loop from actually-processed rows
      done: rows.length < Math.min(limit, PAGE),
      budget_exhausted: false,
    };

    let processed = 0;
    for (const est of rows) {
      if (Date.now() > deadline) { report.budget_exhausted = true; report.done = false; break; }
      processed += 1;
      if (!est?.id) continue;
      if (est.deleted === true) { report.estimates_skipped += 1; continue; }
      const lines = Array.isArray(est.line_items) ? est.line_items : [];
      const legacy = lines.filter((l: any) => l && !l.module_key && !l.builder_product_id);
      if (!legacy.length) continue;
      // Never write an estimate with a Builder recovery in flight — the recovery
      // machinery owns line_items until its marker clears.
      const pending = lines.some((l: any) => {
        const key = String(l?.price_acceptance_pending?.key || '').trim();
        if (!key) return false;
        const started = Date.parse(l?.price_acceptance_pending?.started_at || '');
        return !(Number.isFinite(started) && Date.now() - started > 24 * 60 * 60 * 1000);
      });
      if (pending) {
        report.estimates_skipped += 1;
        report.skipped.push({ estimate: est.estimate_number, reason: 'builder_recovery_in_flight' });
        continue;
      }

      // Lines within one estimate are independent — convert them concurrently.
      // Sequential execution made each estimate cost the SUM of its line creates
      // (~5s/line under shared-budget pressure), which puts the full migration
      // outside any reasonable execution window; parallel creates cost the
      // slowest single op per estimate instead.
      const stamps = new Map();
      let failed = false;
      const convertLine = async (line: any) => {
        const lineId = String(line.line_id || '');
        if (!lineId) throw new Error('line_missing_line_id');
        const key = `legacy-convert:${est.id}:${lineId}`;
        const existing = await entities.CustomItemsProject.filter({ creation_request_key: key }, null, 1);
        const found = Array.isArray(existing) ? existing[0] : null;
        if (found?.id) {
          return { lineId, projectId: found.id as string, reused: true };
        }
        if (!apply) return { lineId, projectId: '(dry-run)', reused: false };
        const total = num(line.total_snapshot);
        const name = String(line.client_product_name || line.builder_name || 'Converted line item').slice(0, 200);
        const created = await entities.CustomItemsProject.create({
          project_name: name,
          customer_id: est.customer_id || '',
          estimate_number: est.estimate_number || '',
          status: 'draft',
          items: [{
            description: name,
            quantity: 1,
            item_total_cost: total,
            item_type: 'other',
            unit: 'item',
          }],
          total_cost: total,
          creation_request_key: key,
        });
        if (!created?.id) throw new Error('project_create_returned_no_id');
        return { lineId, projectId: created.id as string, reused: false };
      };
      const results = await Promise.all(legacy.map((line: any) =>
        convertLine(line).then((r) => ({ ok: true as const, r })).catch((e: any) => ({ ok: false as const, line, error: e }))
      ));
      for (const res of results) {
        if (!res.ok) {
          failed = true;
          report.skipped.push({ estimate: est.estimate_number, line: String((res as any).line?.line_id || ''), reason: 'project_create: ' + ((res as any).error?.message || 'failed') });
          continue;
        }
        if (res.r.reused) report.projects_reused += 1;
        else report.projects_created += 1;
        stamps.set(res.r.lineId, res.r.projectId);
      }
      if (failed || !stamps.size) { report.write_failures += failed ? 1 : 0; continue; }

      if (!apply) {
        report.lines_converted += stamps.size;
        report.estimates_converted += 1;
        continue;
      }

      const nextLines = lines.map((l: any) => {
        const pid = stamps.get(String(l?.line_id || ''));
        return pid ? { ...l, module_key: 'custom_items', project_id: pid } : l;
      });
      try {
        // CAS-pin on updated_date: if a staff session saved the estimate since
        // we read it, skip untouched — the next batch retries from fresh state.
        const res = await entities.AllInOneEstimate.updateMany(
          { id: est.id, updated_date: est.updated_date },
          { $set: { line_items: nextLines } },
        );
        const updated = num(res?.updated, 0);
        if (updated < 1) {
          report.write_failures += 1;
          report.skipped.push({ estimate: est.estimate_number, reason: 'cas_race' });
          continue;
        }
        report.lines_converted += stamps.size;
        report.estimates_converted += 1;
      } catch (e: any) {
        report.write_failures += 1;
        report.skipped.push({ estimate: est.estimate_number, reason: 'write: ' + (e?.message || 'failed') });
      }
    }

    report.next_offset = offset + processed;
    try {
      await entities.AdminAuditLog.create({
        actor_email: actor.email, action: 'legacy_line_' + action, target_email: 'estimate-migration',
        detail: report.lines_converted + ' lines / ' + report.estimates_converted + ' estimates at offset ' + offset + ' (' + report.projects_created + ' created, ' + report.projects_reused + ' reused, ' + report.write_failures + ' failures)',
        at: new Date().toISOString(),
      });
    } catch { /* best-effort */ }
    return Response.json(report);
  } catch (e: any) {
    return Response.json({ success: false, error: e?.message || 'migration failed' }, { status: 500 });
  }
});
