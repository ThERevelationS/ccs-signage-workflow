import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { computePricing } from "@/components/estimator/aioPricing";
import { acceptedInternalEstimateCost } from "@/components/estimator/customerPricing";
import { refreshSectionSnapshots } from "@/components/estimator/useSectionSync";
import { createSingleFlight, mergeProductRefreshScopes } from "@/components/estimator/singleFlight";
import { ensureEstimateBuilderProducts } from "@/components/estimator/builder/builderService";
import { refreshManualProductPricing } from "@/components/estimator/parts/customProductService";
import { removeProductFromEstimate } from "@/components/estimator/products/productRemovalService";
import { estimateCustomerChangedKeys, syncEstimateEverywhere } from "@/components/estimator/customerSync";
import { isEstimateProtected, requiresEstimateLifecycleReason } from "@/components/estimator/estimateLifecycle";
import { isEstimateStatusTransitionAllowed } from "@/components/estimator/estimateStatusTransitions";
import { completeEstimateRevision, ensureEstimateLifecycleRevision, getOpenEstimateRevision } from "@/components/estimator/estimateRevisionService";
import { localDateStamp, resolveQuoteIssueMetadata } from "@/components/estimator/quoteLifecycle";
import { hasEstimateVersionConflict } from "@/components/estimator/estimateConcurrency";
import { estimateServerMatchesIntendedSave, intendedQuoteIssueMetadata } from "@/components/estimator/estimateSaveRecovery";
import { assertEstimateProductMutationAllowed, getPendingEstimatePriceAcceptance } from "@/components/estimator/estimateMutationGuard";
import { expectedEstimateFields, replaceEstimateFieldsIfUnchanged } from "@/components/estimator/estimatePersistence";
import { staffEntities } from "@/components/staff/staffEntities";

function assertNoPendingPriceAcceptance(record, action = "continuing") {
  const entry = getPendingEstimatePriceAcceptance(record);
  if (!entry) return;
  const name = entry.line?.client_product_name || entry.line?.project_name || "Product";
  const resumeLabel = entry.pending?.kind === "builder_initial_freeze"
    ? "Resume Initial Price"
    : entry.pending?.kind === "builder_detach_override"
      ? "Resume Part Detach"
      : entry.pending?.kind === "builder_detached_override_update"
        ? "Resume Part Change"
        : entry.pending?.kind === "builder_reattach_parts"
          ? "Resume Reattach"
          : entry.pending?.kind === "builder_manual_part_add"
            ? "Resume Part Add"
            : entry.pending?.kind === "builder_manual_part_edit"
              ? "Resume Part Edit"
              : entry.pending?.kind === "builder_manual_part_switch"
                ? "Resume Part Switch"
                : entry.pending?.kind === "builder_manual_part_remove"
                  ? "Resume Part Remove"
                  : entry.pending?.kind === "builder_part_package_add"
                    ? "Resume Part Insert"
                    : entry.pending?.kind === "builder_manual_product_price"
                      ? "Resume Product Price"
                      : entry.pending?.kind === "builder_part_group_clone"
                        ? "Resume Group Clone"
                        : entry.pending?.kind === "builder_part_group_move"
                          ? "Resume Group Move"
                          : entry.pending?.kind === "builder_part_group_create"
                            ? "Resume Group Create"
                            : entry.pending?.kind === "builder_part_group_dissolve"
                              ? "Resume Group Dissolve"
                              : entry.pending?.kind === "builder_blank_product_insert"
                                ? "Resume Product Add"
                                : entry.pending?.kind === "builder_product_remove"
                                  ? "Resume Product Remove"
                                  : entry.pending?.kind === "builder_quick_product_insert"
                        ? ["product_clone", "estimate_section_copy"].includes(entry.pending?.source_type) ? "Resume Product Clone" : "Resume Quick Product"
                        : "Resume Price Update";
  throw new Error(`"${name}" has a Builder mutation recovery pending. Use ${resumeLabel} before ${action}.`);
}
export { assertNoPendingPriceAcceptance };

export function useEstimateWorkspace({ openProductEditor, handleEditProtected, setStep }) {
  const { sessionToken, isRegistered, currentUser } = useAuth();
  const _params = new URLSearchParams(window.location.search);
  const id = _params.get("id") || _params.get("estimate");
  const [estimate, setEstimate] = useState(null);
  const [persistedEstimate, setPersistedEstimate] = useState(null);
  const [openRevision, setOpenRevision] = useState(null);
  const [revisionRefreshKey, setRevisionRefreshKey] = useState(0);
  const [deliveryRefreshKey, setDeliveryRefreshKey] = useState(0);
  const [repairingConversionTracking, setRepairingConversionTracking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const numberAttemptsRef = useRef(new Map());
  const [statusMap, setStatusMap] = useState(null);
  const [reconciliationWarnings, setReconciliationWarnings] = useState([]);
  const latestEstimateRef = useRef(estimate);
  latestEstimateRef.current = estimate;
  const runRefreshProductsRef = useRef(null);
  const refreshProductsRef = useRef(null);
  if (!refreshProductsRef.current) {
    refreshProductsRef.current = createSingleFlight((scope) => runRefreshProductsRef.current(scope), mergeProductRefreshScopes);
  }
  const editorLineIdsRef = useRef(new Set());
  const editorFullRefreshRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const copyingRef = useRef(false);
  // Tracks the exact server version this browser session last read or wrote.
  // Keep it separate from persistedEstimate because Product operations may save
  // immediately while the lifecycle baseline intentionally remains older.
  const serverUpdatedAtRef = useRef("");
  // Same-page recovery anchor for a lifecycle transition whose estimate write
  // succeeds but audit/pipeline work fails afterward. This preserves the true
  // pre-transition snapshot and a stable idempotency key across retries.
  const pendingLifecycleBaselineRef = useRef(null);

  // The moved save handlers use the same derived inputs the page formerly
  // computed after its early returns. They are null-safe here only because a
  // hook cannot return early; once an estimate is loaded the formulas match
  // the page exactly.
  const pricing = estimate ? computePricing(estimate) : null;
  const persistedStatus = estimate ? (persistedEstimate?.status || estimate.status || "draft") : "draft";
  const readOnly = isEstimateProtected(persistedStatus) && !openRevision;
  const canEditWithRevision = readOnly && persistedStatus !== "cancelled";

  const loadEstimate = async () => {
    try {
      await staffEntities.AllInOneEstimate.get(id).then(async (res) => {
        const warnings = [];
        const withBuilders = await ensureEstimateBuilderProducts(res, {
          strictReconciliation: true,
          onWarning: (warning) => warnings.push(warning),
        });
        for (const line of withBuilders.line_items || []) {
          if (line.module_key === "custom" && line.builder_product_id && line.price_acceptance_pending?.kind !== "builder_product_remove") {
            try {
              await refreshManualProductPricing(line.builder_product_id);
            } catch (error) {
              warnings.push({
                builder_product_id: line.builder_product_id,
                product_name: line.client_product_name || line.project_name || "Custom Product",
                message: error?.message || "Custom Product live pricing could not be verified. The saved Product snapshot was retained.",
              });
            }
          }
        }
        const current = await staffEntities.AllInOneEstimate.get(id);
        const line_items = await refreshSectionSnapshots(current.line_items);
        const loaded = { ...current, line_items };
        const revision = await getOpenEstimateRevision(id);
        serverUpdatedAtRef.current = current.updated_date || "";
        setEstimate(loaded);
        setPersistedEstimate(loaded);
        setOpenRevision(revision);
        setReconciliationWarnings(warnings);
        setLoadError("");
        const wantOpen = _params.get("open");
        if (wantOpen) {
          const match = (loaded?.line_items || []).find((l) => l.project_id === wantOpen || l.id === wantOpen);
          if (match) openProductEditor({ ...match, estimate_id: loaded.id });
        }
        setLoading(false);
      });
    } catch (error) {
      // A failed read anywhere in this chain must never strand the user on the
      // loading skeleton — rate limiting, a network flake, or a data-dependent
      // failure all land here. With nothing loaded the page renders the error
      // state with a retry; a failed refresh of an already-loaded estimate
      // alerts instead and keeps the workspace visible.
      const message = error?.message || "The estimate could not be loaded.";
      if (latestEstimateRef.current) window.alert(`${message}\n\nReload the page to retry.`);
      else setLoadError(message);
      setLoading(false);
    }
  };

  const patch = (changes) => setEstimate((prev) => ({ ...prev, ...changes }));

  const patchLine = (index, changes) =>
    setEstimate((prev) => ({
      ...prev,
      line_items: prev.line_items.map((l, i) => (i === index ? { ...l, ...changes } : l)),
    }));

  const rememberServerVersion = async (record = null) => {
    let current = record;
    if (!current?.updated_date) current = await staffEntities.AllInOneEstimate.get(estimate.id);
    if (current?.updated_date) serverUpdatedAtRef.current = current.updated_date;
    return current;
  };

  const hasServerConflict = (current) => hasEstimateVersionConflict(
    serverUpdatedAtRef.current,
    current?.updated_date
  );

  const saveEstimateFieldsSafely = ({ baseline, nextFields, label, guardWholeVersion = false }) =>
    replaceEstimateFieldsIfUnchanged({
      entity: staffEntities.AllInOneEstimate,
      estimateId: estimate.id,
      expectedFields: expectedEstimateFields(baseline, nextFields),
      guardFields: guardWholeVersion ? { updated_date: baseline?.updated_date } : {},
      nextFields,
      label,
    });

  const loadCurrentProductMutationEstimate = async () => {
    const current = await staffEntities.AllInOneEstimate.get(estimate.id);
    if (!current) throw new Error("This estimate no longer exists.");
    await assertEstimateProductMutationAllowed(current, { expectedUpdatedAt: serverUpdatedAtRef.current });
    return current;
  };

  const runRefreshProducts = async (scope) => {
    const estimate = latestEstimateRef.current;
    const current = await staffEntities.AllInOneEstimate.get(estimate.id);
    const warnings = [];
    const onlyLineIds = Array.isArray(scope?.lineIds) ? scope.lineIds : null;
    const scopedLineIds = onlyLineIds === null ? null : new Set(onlyLineIds);
    const withBuilders = await ensureEstimateBuilderProducts(current, {
      strictReconciliation: true,
      onlyLineIds,
      onWarning: (warning) => warnings.push(warning),
    });
    for (const line of withBuilders.line_items || []) {
      if ((!scopedLineIds || scopedLineIds.has(line.line_id)) && line.module_key === "custom" && line.builder_product_id && line.price_acceptance_pending?.kind !== "builder_product_remove") {
        try {
          await refreshManualProductPricing(line.builder_product_id);
        } catch (error) {
          warnings.push({
            builder_product_id: line.builder_product_id,
            product_name: line.client_product_name || line.project_name || "Custom Product",
            message: error?.message || "Custom Product live pricing could not be verified. The saved Product snapshot was retained.",
          });
        }
      }
    }
    const refreshed = await staffEntities.AllInOneEstimate.get(estimate.id);
    const line_items = await refreshSectionSnapshots(refreshed.line_items);
    serverUpdatedAtRef.current = refreshed.updated_date || serverUpdatedAtRef.current;
    setEstimate((prev) => ({ ...prev, ...refreshed, line_items }));
    if (!scopedLineIds) {
      setReconciliationWarnings(warnings);
    } else {
      const currentLines = refreshed.line_items || [];
      const currentIds = new Set(currentLines.map((line) => line.line_id));
      const currentBuilderIds = new Set(currentLines.map((line) => line.builder_product_id).filter(Boolean));
      const scopedBuilderIds = new Set(currentLines.filter((line) => scopedLineIds.has(line.line_id)).map((line) => line.builder_product_id).filter(Boolean));
      setReconciliationWarnings((prev) => [
        ...(prev || []).filter((warning) =>
          (!warning.line_id || (currentIds.has(warning.line_id) && !scopedLineIds.has(warning.line_id))) &&
          (!warning.builder_product_id || (currentBuilderIds.has(warning.builder_product_id) && !scopedBuilderIds.has(warning.builder_product_id)))
        ),
        ...warnings,
      ]);
    }
  };
  runRefreshProductsRef.current = runRefreshProducts;
  const refreshProducts = refreshProductsRef.current;

  const repriceAllProducts = async () => {
    if (readOnly || saving || trashing || duplicating || copyingRef.current || refreshing) return;
    setRefreshing(true);
    try {
      await refreshProducts();
    } catch (error) {
      window.alert(error?.message || "Products could not be repriced. Reload the estimate before trying again.");
    } finally {
      setRefreshing(false);
    }
  };

  const removeLine = async (index) => {
    if (readOnly) return;
    const loadedLine = estimate.line_items[index];
    if (!loadedLine) return;
    try {
      await removeProductFromEstimate({
        estimateId: estimate.id,
        line: loadedLine,
        expectedEstimateUpdatedAt: serverUpdatedAtRef.current,
      });
      await refreshProducts({ lineIds: [] });
    } catch (error) {
      await refreshProducts({ lineIds: [] }).catch(() => null);
      window.alert(`${error?.message || "Product could not be removed."}\n\nThe estimate was refreshed. If removal had already started, use Resume Product Remove to safely continue it.`);
    }
  };

  const handleSave = async () => {
    if (readOnly) {
      if (canEditWithRevision) {
        await handleEditProtected();
        return;
      }
      setStep(3);
      window.alert("This estimate is protected. Open Finalize Estimate and start a revision before making changes.");
      return;
    }

    const lifecycleReasonRequired = !openRevision && requiresEstimateLifecycleReason(persistedStatus, estimate.status);
    const lifecycleReason = String(estimate.edit_reason || "").trim();
    if (lifecycleReasonRequired && !lifecycleReason) {
      setStep(3);
      window.alert("A reason is required before saving this estimate status change. Enter it in Estimate Revision History on Finalize Estimate.");
      return;
    }

    setSaving(true);
    try {
      const before = await staffEntities.AllInOneEstimate.get(estimate.id);
      assertNoPendingPriceAcceptance(before, "saving the estimate");
      if (!isEstimateStatusTransitionAllowed(before.status, estimate.status, statusMap)) {
        window.alert(`An estimate cannot go from ${before.status || "draft"} to ${estimate.status || "draft"} directly. Send it first — approval is only allowed after the quote has been sent.`);
        return;
      }
      const { id: _id, created_date: _created_date, updated_date: _updated_date, created_by_id: _created_by_id, created_by: _created_by, estimate_number: _estimate_number, ...data } = estimate;
      // A save recomputes pricing — clear the tier-change stale flag (#145).
      data.pricing_stale = false;
      data.pricing_stale_reason = "";
      const internalCost = acceptedInternalEstimateCost(estimate.line_items || []);
      const pendingTransition = pendingLifecycleBaselineRef.current;
      const matchingPendingTransition = lifecycleReasonRequired &&
        pendingTransition?.nextStatus === estimate.status &&
        pendingTransition?.reason === lifecycleReason
        ? pendingTransition
        : null;
      const quoteIssueMetadata = intendedQuoteIssueMetadata({
        resolveQuoteIssueMetadata,
        serverRecord: before,
        localEstimate: estimate,
        openRevision,
        pendingTransition: matchingPendingTransition,
        today: localDateStamp(),
      });
      const persistedData = {
        ...data,
        ...quoteIssueMetadata,
        edit_reason: lifecycleReasonRequired ? lifecycleReason : "",
        total_cost: internalCost,
        quote_total: pricing.quoteTotal,
      };
      const intendedSavedState = { ...estimate, ...persistedData, id: estimate.id };
      const serverConflict = hasServerConflict(before);
      const priorEstimateWriteAlreadyApplied = serverConflict && estimateServerMatchesIntendedSave(before, intendedSavedState);
      if (serverConflict && !priorEstimateWriteAlreadyApplied) {
        window.alert("This estimate changed in another session after this page last read or saved it. Your local changes were not written. Reload the estimate and reconcile the newer server changes before saving.");
        return;
      }
      if (lifecycleReasonRequired && !matchingPendingTransition) {
        pendingLifecycleBaselineRef.current = {
          estimateBefore: before,
          nextStatus: estimate.status,
          reason: lifecycleReason,
          quoteIssueMetadata: { ...quoteIssueMetadata },
          key: `status_transition:${estimate.id}:${before.updated_date || "unknown"}:${before.status || "draft"}:${estimate.status}:${Number(quoteIssueMetadata.quote_version ?? before.quote_version ?? 0)}`,
        };
      }

      let saved;
      if (priorEstimateWriteAlreadyApplied) {
        saved = before;
      } else {
        const refreshed = await saveEstimateFieldsSafely({
          baseline: before,
          nextFields: persistedData,
          label: "Estimate save",
          guardWholeVersion: true,
        });
        saved = { ...estimate, ...persistedData, ...(refreshed || {}), id: estimate.id };
      }
      await rememberServerVersion(saved);

      let syncPreviousStatus = before.status || "";
      let transitionBefore = null;
      let transitionIdempotencyKey = "";
      if (openRevision) {
        syncPreviousStatus = openRevision.estimate_snapshot_before?.status || syncPreviousStatus;
      } else if (lifecycleReasonRequired) {
        const pending = pendingLifecycleBaselineRef.current;
        transitionBefore = pending?.estimateBefore || before;
        syncPreviousStatus = transitionBefore.status || syncPreviousStatus;
        transitionIdempotencyKey = pending?.key || `status_transition:${estimate.id}:${transitionBefore.updated_date || "unknown"}:${transitionBefore.status || "draft"}:${saved.status || "draft"}:${Number(saved.quote_version || 0)}`;
      }

      // First make the estimate/lifecycle audit authoritative. Quote issuance is
      // anchored to the original revision version and lifecycle rows are retry-safe,
      // so a later downstream retry cannot issue another customer quote version.
      if (openRevision) {
        await completeEstimateRevision({
          revision: openRevision,
          estimate: saved,
          sessionToken,
          quoteTotal: pricing.quoteTotal,
          internalCost,
          workOrderId: saved.work_order_id || "",
        });
      } else if (lifecycleReasonRequired) {
        await ensureEstimateLifecycleRevision({
          idempotencyKey: transitionIdempotencyKey,
          sessionToken,
          estimateBefore: transitionBefore || before,
          estimateAfter: saved,
          reason: lifecycleReason,
          revisionType: "status_transition",
          quoteTotalBefore: (transitionBefore || before).quote_total,
          quoteTotalAfter: pricing.quoteTotal,
          internalCostBefore: (transitionBefore || before).total_cost,
          internalCostAfter: internalCost,
          workOrderId: saved.work_order_id || "",
        });
      }

      try {
        // Customer/WorkOrder sync resolves existing records and is safe to retry.
        const customerSyncBaseline = priorEstimateWriteAlreadyApplied ? (persistedEstimate || before) : before;
        const customerChangedKeys = estimateCustomerChangedKeys(customerSyncBaseline, saved);
        await syncEstimateEverywhere(saved, {
          previousEstimateStatus: syncPreviousStatus,
          syncCustomer: customerChangedKeys.length > 0,
          customerChangedKeys,
          sessionToken,
        });
        const cleanup = {};
        if (lifecycleReasonRequired && saved.edit_reason) cleanup.edit_reason = "";
        if (saved.pipeline_sync_pending) cleanup.pipeline_sync_pending = false;
        if (saved.pipeline_sync_error) cleanup.pipeline_sync_error = "";
        if (Object.keys(cleanup).length) {
          const cleared = await saveEstimateFieldsSafely({
            baseline: saved,
            nextFields: cleanup,
            label: "Estimate pipeline synchronization cleanup",
          });
          saved = { ...saved, ...(cleared || {}), ...cleanup };
          await rememberServerVersion(saved);
        }
      } catch (syncError) {
        const message = String(syncError?.message || "Customer/Sales Pipeline synchronization failed.");
        const recoveryPatch = {
          pipeline_sync_pending: true,
          pipeline_sync_error: message,
          ...(lifecycleReasonRequired ? { edit_reason: "" } : {}),
        };
        try {
          const recovered = await saveEstimateFieldsSafely({
            baseline: saved,
            nextFields: recoveryPatch,
            label: "Estimate pipeline synchronization recovery marker",
          });
          saved = { ...saved, ...(recovered || {}), ...recoveryPatch };
          await rememberServerVersion(saved);
        } catch (markerError) {
          saved = { ...saved, ...recoveryPatch };
          window.alert(`Estimate saved and lifecycle history recorded, but Sales Pipeline sync failed and the durable retry marker could not be saved.\n\nPipeline error: ${message}\nMarker error: ${markerError?.message || "unknown error"}`);
        }
        pendingLifecycleBaselineRef.current = null;
        if (openRevision) setOpenRevision(null);
        if (openRevision || lifecycleReasonRequired) setRevisionRefreshKey((value) => value + 1);
        setEstimate(saved);
        setPersistedEstimate(saved);
        window.alert(`Estimate saved successfully, but Sales Pipeline synchronization is pending.\n\n${message}\n\nOpen Finalize Estimate and use Retry Pipeline Sync.`);
        return;
      }

      pendingLifecycleBaselineRef.current = null;
      if (openRevision) setOpenRevision(null);
      if (openRevision || lifecycleReasonRequired) setRevisionRefreshKey((value) => value + 1);

      setEstimate(saved);
      setPersistedEstimate(saved);
    } catch (error) {
      window.alert(error?.message || "The estimate could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return {
    id,
    sessionToken,
    isRegistered,
    currentUser,
    estimate,
    setEstimate,
    persistedEstimate,
    setPersistedEstimate,
    openRevision,
    setOpenRevision,
    revisionRefreshKey,
    setRevisionRefreshKey,
    deliveryRefreshKey,
    setDeliveryRefreshKey,
    repairingConversionTracking,
    setRepairingConversionTracking,
    loading,
    setLoading,
    loadError,
    setLoadError,
    saving,
    setSaving,
    numberAttemptsRef,
    reconciliationWarnings,
    setReconciliationWarnings,
    latestEstimateRef,
    editorLineIdsRef,
    editorFullRefreshRef,
    serverUpdatedAtRef,
    pendingLifecycleBaselineRef,
    statusMap,
    setStatusMap,
    refreshing,
    trashing,
    setTrashing,
    duplicating,
    setDuplicating,
    copyingRef,
    pricing,
    persistedStatus,
    readOnly,
    canEditWithRevision,
    loadEstimate,
    patch,
    patchLine,
    rememberServerVersion,
    hasServerConflict,
    saveEstimateFieldsSafely,
    loadCurrentProductMutationEstimate,
    runRefreshProducts,
    refreshProducts,
    repriceAllProducts,
    removeLine,
    handleSave,
  };
}
