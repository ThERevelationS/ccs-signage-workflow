// src/shared/smartsheetSalesImportEligibility.mjs
var clean = (value) => String(value ?? "").trim();
function isSmartsheetSalesImportShell(record = {}) {
  const rowId = clean(record?.smartsheet_row_id);
  if (!/^\d+$/.test(rowId)) return false;
  return clean(record?.client_name).toLowerCase() === "unknown" && clean(record?.title) === `Smartsheet row ${rowId}`;
}

// src/components/sales/salesOpportunityIdentity.mjs
function salesOpportunityDisplayName(workOrder, fallback = "Unnamed opportunity") {
  const clientName = String(workOrder?.client_name || "").trim();
  if (isSmartsheetSalesImportShell(workOrder)) {
    const rowId = String(workOrder?.smartsheet_row_id || "").trim();
    return rowId ? `Smartsheet row ${rowId} \xB7 customer missing` : "Smartsheet row \xB7 customer missing";
  }
  return clientName || fallback;
}

// base44/shared/smartsheetSalesImportEligibility.mjs
var clean2 = (value) => String(value ?? "").trim();
function isSmartsheetSalesImportShell2(record = {}) {
  const rowId = clean2(record?.smartsheet_row_id);
  if (!/^\d+$/.test(rowId)) return false;
  return clean2(record?.client_name).toLowerCase() === "unknown" && clean2(record?.title) === `Smartsheet row ${rowId}`;
}

// base44/shared/historicalSalesOutcomeReconciliation.mjs
var clean3 = (value) => String(value ?? "").trim();
var HISTORICAL_SALES_RECONCILIATION = Object.freeze({
  DETERMINISTIC_WON: "deterministic_won",
  MANUAL_REVIEW: "manual_review",
  NOT_CONFLICT: "not_conflict"
});
function historicalTerminalTaskFamily(value) {
  const task = clean3(value);
  if (/^completed sales?(?:$|\s*-)/i.test(task)) return "completed_sale";
  if (/^lost(?:$|\s*-)/i.test(task)) return "lost";
  if (/^closed(?:$|\s*-)/i.test(task)) return "closed";
  return "";
}
function isHistoricalSalesStatusConflict(workOrder = {}) {
  const family = historicalTerminalTaskFamily(workOrder?.current_task_description);
  const status = clean3(workOrder?.sales_status).toLowerCase();
  return workOrder?.in_pipeline === true && !["won", "lost"].includes(status) && Boolean(family);
}
function hasModernSalesWorkflowEvidence(workOrder = {}) {
  const modernTextFields = [
    "opportunity_id",
    "sales_stage_changed_at",
    "sales_last_activity_at",
    "sales_last_follow_up_completed_at",
    "sales_last_follow_up_outcome",
    "close_date",
    "lost_reason",
    "follow_up_date",
    "expected_close_date"
  ];
  if (modernTextFields.some((field) => clean3(workOrder?.[field]))) return true;
  const probability = workOrder?.probability;
  return probability !== void 0 && probability !== null && clean3(probability) !== "";
}
function isLegacyTerminalSmartsheetSalesRecord(workOrder = {}) {
  if (!isHistoricalSalesStatusConflict(workOrder)) return false;
  const sheetId = clean3(workOrder?.smartsheet_sheet_id);
  const rowId = clean3(workOrder?.smartsheet_row_id);
  if (!/^\d+$/.test(sheetId) || !/^\d+$/.test(rowId)) return false;
  return !hasModernSalesWorkflowEvidence(workOrder);
}

// src/components/sales/salesRecordScopes.js
var isModernSalesRecord = (workOrder) => workOrder?.in_pipeline === true;
var isOpenSalesStatus = (workOrder) => !["won", "lost"].includes(workOrder?.sales_status);
var isCurrentPipelineOpportunity = (workOrder) => isModernSalesRecord(workOrder) && isOpenSalesStatus(workOrder) && !isSmartsheetSalesImportShell2(workOrder) && !isLegacyTerminalSmartsheetSalesRecord(workOrder);
export {
  isCurrentPipelineOpportunity,
  salesOpportunityDisplayName
};
