import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Mail, Printer, RefreshCw, Settings2, ShieldCheck } from "lucide-react";
import { ExportQuoteHtmlButton } from "@/components/importer/ImportExportButtons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildCustomerQuoteRows } from "./customerQuote";
import QuoteScopeWriter from "./experience/ai/QuoteScopeWriter";
import { hasPermitFeeQuoteNotice, PERMIT_FEE_QUOTE_NOTICE } from "../../../base44/shared/permitFeeModel.mjs";
import { computeEstimateProfitability, DEFAULT_MARGIN_FLOOR_PERCENT } from "./profitability";
import { estimateQuoteExpiration, formatQuoteIssueDate, localDateStamp, resolveQuoteIssueMetadata } from "./quoteLifecycle";
import { generateCustomerQuotePdf } from "./quotePdf";
import { approveEstimateQuote, defaultQuoteEmailMessage, defaultQuoteEmailSubject, deliverEstimateQuote } from "./quoteDeliveryService";
import { estimateMatchesQuoteDeliveryBaseline, findUntrackedInitialDelivery, quoteDeliveryRecoveryPayload } from "./quoteDeliveryRecovery";
import { listEstimateRevisions } from "./estimateRevisionService";
import { quoteSendEventCompletion, quoteSendEventNotes } from "./quoteCrmLoop";
import { createCrmEvent } from "@/components/crm/crmActivityPersistence";
import { fbCall } from "@/components/files/fileBridgeClient";
import { loadQuoteDefaults, quoteDefaultsPayload } from "./quoteDefaults";
import { loadAllEntityRows } from "./loadAllEntityRows";
import { staffEntities } from "@/components/staff/staffEntities";
import { loadSingleGlobalSetting } from "@/components/shared/globalSettingsPersistence";
import { getSessionUser } from "@/components/auth/EmailGate";
import { CcsDateField } from "@/components/ui/ccs-date-field";

const fmt = (value, round = false) => {
  const amount = Number(value || 0);
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: round ? 0 : 2,
    maximumFractionDigits: round ? 0 : 2,
  });
};

const lines = (value) => String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

const TOGGLES = [
  ["hide_section_prices", "Bundle Product pricing", false],
  ["show_company_block", "Show company block", true],
  ["show_logo", "Show logo", false],
  ["show_contact_block", "Show customer contact", true],
  ["show_estimate_number", "Show estimate number", true],
  ["show_po_number", "Show PO number", true],
  ["show_site_address", "Show site address", true],
  ["show_dates", "Show quote date", true],
  ["show_category_column", "Show category", true],
  ["show_section_descriptions", "Show Product descriptions", true],
  ["show_quantity_column", "Show quantity", false],
  ["show_scope_lists", "Show inclusions / exclusions", true],
  ["show_subtotal_line", "Show subtotal", true],
  ["show_discount_line", "Show discount", true],
  ["show_fees_line", "Show fees", true],
  ["show_tax_line", "Show tax", true],
  ["show_deposit_lines", "Show deposit / balance", true],
  ["show_notes_on_quote", "Show estimate notes", false],
  ["show_terms_block", "Show terms & conditions", true],
  ["show_warranty_block", "Show warranty", true],
  ["show_lead_time_block", "Show lead time", true],
  ["show_signature_block", "Show signature block", true],
  ["show_validity_footer", "Show validity footer", true],
  ["round_prices_to_dollar", "Round displayed prices", false],
];

const defaultBool = (estimate, key, fallback = true) => estimate[key] === undefined || estimate[key] === null ? fallback : estimate[key] !== false;

const DEFAULT_QUOTE_APPROVAL_THRESHOLD = 5000;
const QUOTE_APPROVAL_THRESHOLD_KEY = "quote_approval_threshold";
const MARGIN_FLOOR_KEY = "margin_floor_percent";
const MIN_QUOTE_FLOOR_KEY = "minimum_quote_total";

const minQuoteFromSetting = (record) => {
  const raw = record?.setting_value;
  const parsed = Number(raw?.minimum ?? raw?.value ?? raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const marginFloorFromSetting = (record) => {
  const raw = record?.setting_value;
  const parsed = Number(raw?.floor ?? raw?.percent ?? raw?.value ?? raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_MARGIN_FLOOR_PERCENT;
};

const thresholdFromSetting = (record) => {
  const raw = record?.setting_value;
  const parsed = Number(raw?.threshold ?? raw?.value ?? raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_QUOTE_APPROVAL_THRESHOLD;
};

const recordedApproval = (estimate) => {
  const approval = estimate?.internal_approval;
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) return null;
  if (!approval.approved_at && !approval.approved_by_email && !approval.approved_by_user_id) return null;
  return approval;
};

// An approval recorded at a lower total does not cover a quote whose total has
// since grown past the approved amount; it must be approved again.
const approvalCoversQuote = (estimate, total) => {
  const approval = recordedApproval(estimate);
  if (!approval) return false;
  const approvedTotal = Number(approval?.quote_total_at_approval);
  if (Number.isFinite(approvedTotal) && approvedTotal > 0 && total > approvedTotal + 0.005) return false;
  return true;
};

export default function CustomerQuotePanel({
  estimate,
  pricing,
  onChange,
  readOnly = false,
  revisionInProgress = false,
  persistedStatus = "draft",
  persistedEstimate = null,
  sessionToken = "",
  onQuoteDelivered,
  onDeliveryLogged,
  onDeliveryEvidenceReady,
}) {
  const round = estimate.round_prices_to_dollar === true;
  const quoteRows = buildCustomerQuoteRows(estimate, pricing);
  const quoteDate = formatQuoteIssueDate(estimate.quote_issue_date);
  const quoteVersion = Math.max(0, Math.floor(Number(estimate.quote_version || 0)));
  const quoteExpiration = estimateQuoteExpiration(estimate);
  const quoteExpirationLabel = quoteExpiration ? formatQuoteIssueDate(quoteExpiration) : "";
  const issuingNewQuote = ["draft", "calculated"].includes(String(persistedStatus || "draft"));
  const alreadyIssuedQuote = !issuingNewQuote && String(persistedStatus || "") === "sent" && quoteVersion > 0;
  const canEmailQuote = !revisionInProgress && persistedStatus !== "cancelled" && (issuingNewQuote || quoteVersion > 0);
  const [sendOpen, setSendOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [ccEmails, setCcEmails] = useState("");
  const [bccEmails, setBccEmails] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [currentVersionDelivered, setCurrentVersionDelivered] = useState(false);
  const [deliveryRows, setDeliveryRows] = useState([]);
  const [revisionRows, setRevisionRows] = useState([]);
  const [deliveryAuditReloadKey, setDeliveryAuditReloadKey] = useState(0);
  const [recoveringDeliveryId, setRecoveringDeliveryId] = useState("");
  const [trackingRecoveryError, setTrackingRecoveryError] = useState("");
  const [applyingDefaults, setApplyingDefaults] = useState(false);
  const [quoteApprovalThreshold, setQuoteApprovalThreshold] = useState(DEFAULT_QUOTE_APPROVAL_THRESHOLD);
  const [marginFloorPct, setMarginFloorPct] = useState(DEFAULT_MARGIN_FLOOR_PERCENT);
  const [minQuoteFloor, setMinQuoteFloor] = useState(0);
  const [sessionCanApproveQuotes, setSessionCanApproveQuotes] = useState(false);
  const [approvingQuote, setApprovingQuote] = useState(false);

  useEffect(() => {
    let active = true;
    if (!estimate?.id) {
      setCurrentVersionDelivered(false);
      setDeliveryRows([]);
      setRevisionRows([]);
      return () => { active = false; };
    }
    Promise.all([
      loadAllEntityRows({
        entity: staffEntities.EstimateQuoteDelivery,
        query: { estimate_id: estimate.id },
        sort: "sent_at",
        label: "Estimate quote deliveries",
      }),
      listEstimateRevisions(estimate.id, { strict: true }),
    ])
      .then(([deliveries, revisions]) => {
        if (!active) return;
        const rows = (deliveries || []).slice().sort((a, b) => (Date.parse(b?.sent_at || b?.created_date || "") || 0) - (Date.parse(a?.sent_at || a?.created_date || "") || 0));
        setDeliveryRows(rows);
        setRevisionRows(revisions || []);
        setCurrentVersionDelivered(rows.some((row) => Number(row.quote_version || 0) === quoteVersion));
      })
      .catch(() => {
        if (!active) return;
        // Fail closed: without complete delivery and lifecycle evidence, an
        // already-accepted initial send cannot be distinguished from a fresh quote.
        setDeliveryRows([]);
        setRevisionRows([]);
        setCurrentVersionDelivered(false);
      });
    return () => { active = false; };
  }, [estimate?.id, quoteVersion, issuingNewQuote, persistedStatus, deliveryAuditReloadKey]);

  const untrackedInitialDelivery = findUntrackedInitialDelivery({
    deliveryRows,
    revisionRows,
    quoteVersion,
    issuingNewQuote,
    alreadyIssued: alreadyIssuedQuote,
  });
  const sendRecoveryBusy = !!untrackedInitialDelivery && recoveringDeliveryId === untrackedInitialDelivery.id;

  // Load the internal quote-approval threshold and whether the signed-in user
  // may approve over-threshold quotes. The gate is enforced server-side; these
  // reads only drive the send button state and the Approve control.
  useEffect(() => {
    let active = true;
    const sessionEmail = String(getSessionUser()?.email || "").trim().toLowerCase();
    Promise.all([
      loadSingleGlobalSetting({ entity: staffEntities.GlobalSettings, settingKey: QUOTE_APPROVAL_THRESHOLD_KEY, label: "Quote approval threshold" }).catch(() => null),
      loadSingleGlobalSetting({ entity: staffEntities.GlobalSettings, settingKey: MARGIN_FLOOR_KEY, label: "Margin floor percent" }).catch(() => null),
      loadSingleGlobalSetting({ entity: staffEntities.GlobalSettings, settingKey: MIN_QUOTE_FLOOR_KEY, label: "Minimum quote total" }).catch(() => null),
      sessionEmail ? staffEntities.AuthorizedEmail.filter({ email: sessionEmail }).catch(() => []) : Promise.resolve([]),
    ]).then(([setting, marginSetting, minQuoteSetting, users]) => {
      if (!active) return;
      setQuoteApprovalThreshold(thresholdFromSetting(setting));
      setMarginFloorPct(marginFloorFromSetting(marginSetting));
      setMinQuoteFloor(minQuoteFromSetting(minQuoteSetting));
      setSessionCanApproveQuotes((users || []).some((row) => row?.can_approve_quotes === true));
    });
    return () => { active = false; };
  }, []);

  const emailActionLabel = issuingNewQuote || !currentVersionDelivered ? "Send Quote" : "Resend Quote";
  const quoteTotalNow = Number(pricing?.quoteTotal ?? estimate.quote_total ?? 0);
  const profitability = computeEstimateProfitability(estimate, pricing || {});
  const belowMarginFloor = profitability.internalCost > 0 && profitability.grossMarginPercent < marginFloorPct;
  const belowMinQuote = minQuoteFloor > 0 && quoteTotalNow > 0 && quoteTotalNow < minQuoteFloor;
  const overApprovalThreshold = quoteTotalNow > quoteApprovalThreshold;
  const quoteApproval = recordedApproval(estimate);
  const quoteApprovalSatisfied = approvalCoversQuote(estimate, quoteTotalNow);
  const sendNeedsApproval = overApprovalThreshold && !quoteApprovalSatisfied;
  const approvalThresholdLabel = fmt(quoteApprovalThreshold, true);
  const approvalWhenLabel = quoteApproval?.approved_at && Number.isFinite(Date.parse(quoteApproval.approved_at))
    ? new Date(quoteApproval.approved_at).toLocaleString()
    : "";

  const printQuote = () => {
    window.print();
  };

  // #494 — preview the exact PDF artifact before it is emailed or saved:
  // generate it, open it in a new tab (falls back to a download when the
  // popup is blocked), and let the browser's own viewer be the preview.
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewPdf = async () => {
    if (previewBusy) return;
    setPreviewBusy(true);
    try {
      const pdf = await generateCustomerQuotePdf({
        estimateNumber: estimate.estimate_number,
        projectName: estimate.project_name,
        quoteIssueDate: estimate.quote_issue_date || localDateStamp(),
        quoteVersion: estimate.quote_version || 0,
        quoteValidDays: estimate.quote_valid_days ?? 30,
      });
      const bytes = Uint8Array.from(atob(pdf.base64 || ""), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: pdf.mimeType || "application/pdf" }));
      const win = window.open(url, "_blank", "noopener");
      if (!win) {
        const a = document.createElement("a");
        a.href = url;
        a.download = pdf.filename || "quote.pdf";
        a.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      window.alert(error?.message || "The quote PDF could not be generated for preview.");
    } finally {
      setPreviewBusy(false);
    }
  };

  const applyCompanyDefaults = async () => {
    if (readOnly || applyingDefaults) return;
    const confirmed = window.confirm("Replace this estimate's current customer quote settings with the current company Quote Defaults? Product pricing, internal cost, Quote Version, issue date, and lifecycle status will not change. Save the estimate or revision afterward to persist these settings.");
    if (!confirmed) return;

    setApplyingDefaults(true);
    try {
      const defaults = await loadQuoteDefaults();
      if (!defaults?.id) {
        throw new Error("No company Quote Defaults have been saved yet. Open Estimator Settings → Quote Defaults and save them first.");
      }
      onChange?.(quoteDefaultsPayload(defaults));
      window.alert("Company Quote Defaults applied to this estimate. Save the estimate or revision to persist the changes.");
    } catch (error) {
      window.alert(error?.message || "Company Quote Defaults could not be applied.");
    } finally {
      setApplyingDefaults(false);
    }
  };

  const approveQuote = async () => {
    if (approvingQuote || !sessionCanApproveQuotes || !sendNeedsApproval) return;
    setApprovingQuote(true);
    try {
      if (!String(sessionToken || "").trim()) {
        throw new Error("Your sign-shop session is no longer available. Sign in again before approving a quote.");
      }
      const result = await approveEstimateQuote({ estimateId: estimate.id, quoteTotal: quoteTotalNow, sessionToken });
      const approval = result?.internal_approval;
      if (!approval?.approved_at) throw new Error("Quote approval could not be verified.");
      onChange?.({ internal_approval: approval });
    } catch (error) {
      window.alert(error?.message || "Quote approval could not be recorded.");
    } finally {
      setApprovingQuote(false);
    }
  };

  const recoverTrackedDelivery = async (row = untrackedInitialDelivery) => {
    if (!row?.id || recoveringDeliveryId) return;
    setRecoveringDeliveryId(row.id);
    setTrackingRecoveryError("");
    try {
      if (!String(sessionToken || "").trim()) {
        throw new Error("Your sign-shop session is no longer available. Sign in again before finalizing quote tracking.");
      }
      if (typeof onQuoteDelivered !== "function") throw new Error("Quote tracking recovery is unavailable on this estimate.");
      const [freshDeliveries, freshRevisions] = await Promise.all([
        loadAllEntityRows({
          entity: staffEntities.EstimateQuoteDelivery,
          query: { estimate_id: estimate.id },
          sort: "sent_at",
          label: "Estimate quote deliveries",
        }),
        listEstimateRevisions(estimate.id, { strict: true }),
      ]);
      const sortedFreshDeliveries = (freshDeliveries || []).slice().sort((a, b) => (Date.parse(b?.sent_at || b?.created_date || "") || 0) - (Date.parse(a?.sent_at || a?.created_date || "") || 0));
      const freshCandidate = findUntrackedInitialDelivery({
        deliveryRows: sortedFreshDeliveries,
        revisionRows: freshRevisions || [],
        quoteVersion,
        issuingNewQuote,
        alreadyIssued: alreadyIssuedQuote,
      });
      if (freshCandidate?.id !== row.id) {
        throw new Error("Quote delivery tracking changed while recovery was being verified. Reload the estimate before finalizing it.");
      }
      setDeliveryRows(sortedFreshDeliveries);
      setRevisionRows(freshRevisions || []);
      const trackingResult = await onQuoteDelivered({
        ...quoteDeliveryRecoveryPayload(freshCandidate),
        recoveredDelivery: true,
      });
      setSendOpen(false);
      setSendError("");
      setDeliveryAuditReloadKey((value) => value + 1);
      window.alert(trackingResult?.warning
        ? `Quote tracking recovered without resending the email.

${trackingResult.warning}`
        : "Quote tracking recovered without resending the email.");
    } catch (error) {
      const message = error?.message || "Quote tracking could not be finalized.";
      setTrackingRecoveryError(message);
      setSendError(message);
      setDeliveryAuditReloadKey((value) => value + 1);
    } finally {
      setRecoveringDeliveryId("");
    }
  };

  const set = (key, value) => onChange?.({ [key]: value });

  const openSendDialog = async () => {
    if (!canEmailQuote) return;
    let recipient = estimate.contact_email || "";
    if (!recipient && estimate.customer_id) {
      try {
        const customer = await staffEntities.Customer.get(estimate.customer_id).catch(() => null);
        recipient = customer?.email || customer?.contact_email || customer?.billing_email || customer?.billing_contact_email || "";
      } catch {}
    }
    setRecipientEmail(recipient);
    const emailEstimate = { ...estimate, quote_total: quoteTotalNow };
    setEmailSubject(defaultQuoteEmailSubject(emailEstimate));
    setEmailMessage(defaultQuoteEmailMessage(emailEstimate));
    setSendError("");
    if (belowMinQuote) {
      window.alert(`This quote total (${fmt(quoteTotalNow)}) is below the configured minimum of ${fmt(minQuoteFloor, true)}. Raise the pricing before sending a customer quote.`);
      return;
    }
    if (belowMarginFloor && !window.confirm(`This quote's gross margin is ${profitability.grossMarginPercent.toFixed(1)}% — below the ${marginFloorPct}% internal floor. Send it anyway?`)) return;
    setSendOpen(true);
  };

  const sendQuote = async () => {
    if (sendingRef.current) return;
    const recipient = String(recipientEmail || "").trim();
    const subject = String(emailSubject || "").trim();
    const message = String(emailMessage || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setSendError("Enter a valid customer email address.");
      return;
    }
    if (!subject || !message) {
      setSendError("Subject and message are required.");
      return;
    }

    sendingRef.current = true;
    setSending(true);
    setSendError("");
    let emailWasSent = false;
    try {
      if (!String(sessionToken || "").trim()) {
        throw new Error("Your sign-shop session is no longer available. Sign in again before emailing a customer quote.");
      }
      let preDeliveryEstimate = null;
      if (issuingNewQuote) {
        preDeliveryEstimate = await staffEntities.AllInOneEstimate.get(estimate.id).catch(() => null);
        if (preDeliveryEstimate?.id !== estimate.id) {
          throw new Error("This estimate could not be re-read before sending. No email was sent.");
        }
        if (!["draft", "calculated"].includes(String(preDeliveryEstimate.status || "draft"))) {
          throw new Error("This estimate changed lifecycle status before sending. Reload it before emailing the customer quote. No email was sent.");
        }
        const serverQuoteVersion = Math.max(0, Math.floor(Number(preDeliveryEstimate.quote_version || 0)));
        if (serverQuoteVersion !== quoteVersion) {
          throw new Error("This estimate changed quote version before sending. Reload it before emailing the customer quote. No email was sent.");
        }
        if (persistedEstimate?.id === estimate.id && !estimateMatchesQuoteDeliveryBaseline(preDeliveryEstimate, persistedEstimate)) {
          throw new Error("This estimate changed on the server before sending. Reload it before emailing the customer quote. No email was sent.");
        }
        const [existingDeliveries, existingRevisions] = await Promise.all([
          loadAllEntityRows({
            entity: staffEntities.EstimateQuoteDelivery,
            query: { estimate_id: estimate.id },
            sort: "sent_at",
            label: "Estimate quote deliveries",
          }),
          listEstimateRevisions(estimate.id, { strict: true }),
        ]);
        const alreadyAcceptedDelivery = findUntrackedInitialDelivery({
          deliveryRows: existingDeliveries || [],
          revisionRows: existingRevisions || [],
          quoteVersion: serverQuoteVersion,
          issuingNewQuote: true,
        });
        setDeliveryRows((existingDeliveries || []).slice().sort((a, b) => (Date.parse(b?.sent_at || b?.created_date || "") || 0) - (Date.parse(a?.sent_at || a?.created_date || "") || 0)));
        setRevisionRows(existingRevisions || []);
        if (alreadyAcceptedDelivery) {
          throw new Error(`Gmail already accepted Quote Version ${alreadyAcceptedDelivery.quote_version} for this estimate, but tracking was not finalized. Use Finalize tracking instead — no customer email will be resent.`);
        }
      }
      const issueMetadata = issuingNewQuote
        ? resolveQuoteIssueMetadata({
            previousStatus: persistedStatus,
            nextStatus: "sent",
            currentVersion: estimate.quote_version || 0,
            today: localDateStamp(),
          })
        : {};
      const deliveryVersion = Math.max(0, Math.floor(Number(issueMetadata.quote_version ?? estimate.quote_version ?? 0)));
      const deliveryIssueDate = issueMetadata.quote_issue_date || estimate.quote_issue_date || localDateStamp();
      let isResend = false;
      if (!issuingNewQuote && deliveryVersion > 0) {
        // Audit semantics must be version-specific. Fail before Gmail sends if
        // we cannot determine whether this exact quote version was delivered.
        const previousDeliveries = await loadAllEntityRows({
          entity: staffEntities.EstimateQuoteDelivery,
          query: { estimate_id: estimate.id },
          sort: "sent_at",
          label: "Estimate quote deliveries",
        });
        isResend = (previousDeliveries || []).some((row) => Number(row.quote_version || 0) === deliveryVersion);
      }
      const attachment = await generateCustomerQuotePdf({
        estimateNumber: estimate.estimate_number,
        projectName: estimate.project_name,
        quoteIssueDate: deliveryIssueDate,
        quoteVersion: deliveryVersion,
        quoteValidDays: estimate.quote_valid_days ?? 30,
      });
      const deliveryResult = await deliverEstimateQuote({
        estimate,
        recipientEmail: recipient,
        ccEmails: String(ccEmails || "").trim(),
        bccEmails: String(bccEmails || "").trim(),
        subject,
        message,
        emailSignature: estimate.email_signature || "",
        attachment,
        quoteVersion: deliveryVersion,
        quoteIssueDate: deliveryIssueDate,
        quoteValidDays: estimate.quote_valid_days ?? 30,
        quoteTotal: pricing.quoteTotal,
        sourceStatus: persistedStatus,
        isResend,
        sessionToken,
      });
      emailWasSent = true;
      // X4-02 CRM loop: every successful send — initial or resend — logs a
      // completed "E-Mail: Estimate" contact event on the pipeline. Best-effort:
      // a failure here never walks back the delivery, it surfaces as a warning.
      let crmEventWarning = "";
      try {
        const actor = String(getSessionUser()?.email || getSessionUser()?.name || "").trim();
        await createCrmEvent({
          eventType: "E-Mail: Estimate",
          subject: `Estimate #${estimate.estimate_number || "—"} emailed`,
          contactName: estimate.order_contact || estimate.contact_name || "",
          companyName: estimate.client_name || "",
          customerId: estimate.customer_id || "",
          opportunityId: estimate.opportunity_id || "",
          workOrderId: estimate.work_order_id || "",
          assignedTo: estimate.salesperson || actor,
          notes: quoteSendEventNotes({
            estimateNumber: estimate.estimate_number,
            recipientEmail: recipient,
            projectName: estimate.project_name,
          }),
          source: "quote_send",
          actor,
          ...quoteSendEventCompletion({ sentAt: deliveryResult.sentAt }),
        });
      } catch (crmError) {
        crmEventWarning = `Email sent, but the CRM event could not be logged: ${crmError?.message || "unknown error"}`;
      }
      // X4-03: file the exact quote PDF in the customer's server folder.
      // The delivery archive already uploaded the bytes and hashed them, so
      // this is a queue_upload against that same file_url — no second upload.
      // Best-effort: customers without a linked folder skip quietly, real
      // failures surface as a warning and never walk back the send.
      let fileSaveWarning = "";
      if (estimate.customer_id && deliveryResult.archive?.fileUrl) {
        try {
          const linksResult = await fbCall("get_customer_files", { customer_id: estimate.customer_id, limit: 1 });
          const links = (linksResult?.data ?? linksResult)?.links || [];
          const folder = links[0]?.link;
          if (folder?.root_key && folder?.folder_path) {
            const uploadResult = await fbCall("queue_upload", {
              root_key: folder.root_key,
              dest_dir: folder.folder_path,
              name: attachment.filename,
              file_url: deliveryResult.archive.fileUrl,
              size: Number(deliveryResult.archive.sizeBytes || 0),
              sha256: deliveryResult.archive.sha256,
              customer_id: estimate.customer_id,
              mode: "new",
            });
            const uploadPayload = uploadResult?.data ?? uploadResult;
            if (uploadPayload?.error) throw new Error(uploadPayload.error);
          }
        } catch (fileError) {
          fileSaveWarning = `Email sent, but the quote PDF could not be filed to the customer folder: ${fileError?.message || "unknown error"}`;
        }
      }
      if (!deliveryResult.deliveryLogWarning) setCurrentVersionDelivered(true);
      onDeliveryLogged?.(deliveryResult);
      const trackingResult = issuingNewQuote
        ? await onQuoteDelivered?.({
            recipientEmail: recipient,
            issueMetadata,
            quoteVersion: deliveryVersion,
            quoteIssueDate: deliveryIssueDate,
            gmailMessageId: deliveryResult.messageId,
            sentAt: deliveryResult.sentAt,
            deliveryId: deliveryResult.deliveryId,
            archive: deliveryResult.archive,
            preDeliveryEstimate,
          })
        : {};
      const evidenceResult = !issuingNewQuote
        ? await onDeliveryEvidenceReady?.({
            quoteVersion: deliveryVersion,
            deliveryId: deliveryResult.deliveryId,
            gmailMessageId: deliveryResult.messageId,
            recipientEmail: recipient,
            sentAt: deliveryResult.sentAt,
            archive: deliveryResult.archive,
          })
        : {};
      setSendOpen(false);
      const warnings = [deliveryResult.deliveryLogWarning, crmEventWarning, fileSaveWarning, trackingResult?.warning, evidenceResult?.warning].filter(Boolean);
      window.alert(warnings.length ? `Quote emailed successfully.\n\n${warnings.join("\n")}` : "Quote emailed successfully.");
    } catch (error) {
      const detail = error?.message || "Quote could not be emailed.";
      if (emailWasSent) setDeliveryAuditReloadKey((value) => value + 1);
      setSendError(emailWasSent ? `The email was sent, but estimate tracking could not be finalized: ${detail} Use Finalize tracking; do not press Send Quote again.` : detail);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <section className="bg-white border border-gray-200 rounded-md overflow-hidden">
      <div className="no-print px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3 bg-gray-50">
        <div>
          <div className="text-[13px] font-bold text-gray-900 flex items-center gap-2"><Settings2 className="w-4 h-4 text-red-600" aria-hidden="true" /> Customer Quote</div>
          <div className="text-[10px] text-gray-500 mt-0.5">Live preview uses the same frozen Product pricing waterfall as the estimate. Quote settings are stored on this estimate.</div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={applyCompanyDefaults}
            disabled={readOnly || applyingDefaults}
            title={readOnly ? "Start a revision before changing quote settings on this protected estimate." : "Replace this estimate's quote settings with the current company defaults. Pricing and lifecycle fields are not changed."}
            className="h-[31px] text-[11px]"
          >
            {applyingDefaults ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />}
            {applyingDefaults ? "Applying…" : "Apply Company Defaults"}
          </Button>
          {sendNeedsApproval && sessionCanApproveQuotes && !readOnly && (
            <Button
              type="button"
              variant="outline"
              onClick={approveQuote}
              disabled={approvingQuote}
              title={`Record your manager approval for this ${fmt(quoteTotalNow)} quote so it can be emailed.`}
              className="h-[31px] text-[11px]"
            >
              {approvingQuote ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" /> : <ShieldCheck className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />}
              {approvingQuote ? "Approving…" : "Approve Quote"}
            </Button>
          )}
          <Button
            type="button"
            onClick={() => untrackedInitialDelivery
              ? recoverTrackedDelivery(untrackedInitialDelivery)
              : openSendDialog().catch((e) => setSendError(e?.message || "Could not open the send dialog."))}
            disabled={untrackedInitialDelivery
              ? (sendRecoveryBusy || revisionInProgress || readOnly)
              : (!canEmailQuote || sending || sendNeedsApproval)}
            title={untrackedInitialDelivery
              ? "Gmail already accepted this quote email. Finalize estimate tracking without sending another email."
              : sendNeedsApproval ? `Over ${approvalThresholdLabel} — manager approval required` : revisionInProgress ? "Save the open revision before emailing the customer quote." : persistedStatus === "cancelled" ? "Cancelled estimates cannot be emailed." : !issuingNewQuote && quoteVersion === 0 ? "This protected estimate has no issued customer quote version to send." : issuingNewQuote ? "Email this quote as the next issued customer version." : currentVersionDelivered ? "Email the currently issued quote version again." : "Email the currently issued quote version for the first time."}
            className="h-[31px] text-[11px] bg-gray-800 hover:bg-gray-900 text-white"
          >
            {untrackedInitialDelivery
              ? <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${sendRecoveryBusy ? "animate-spin" : ""}`} aria-hidden="true" />
              : <Mail className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />}
            {untrackedInitialDelivery
              ? (sendRecoveryBusy ? "Finalizing…" : "Finalize Tracking")
              : revisionInProgress ? "Save Revision Before Sending" : emailActionLabel}
          </Button>
          <Button type="button" variant="outline" onClick={previewPdf} disabled={revisionInProgress || previewBusy} title={revisionInProgress ? "Save the open revision before previewing the customer quote PDF." : "Generate and preview the customer quote PDF in a new tab before downloading or emailing."} className="h-[31px] text-[11px]">{previewBusy ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" /> : <FileText className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />} {previewBusy ? "Generating…" : revisionInProgress ? "Save Revision Before Preview" : "Preview PDF"}</Button>
          <Button type="button" variant="outline" onClick={printQuote} disabled={revisionInProgress} title={revisionInProgress ? "Save the open revision before printing the customer quote." : "Print Quote"} className="h-[31px] text-[11px]"><Printer className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" /> {revisionInProgress ? "Save Revision Before Printing" : "Print Quote"}</Button>
          <ExportQuoteHtmlButton estimate={estimate} pricing={pricing} quoteRows={quoteRows} />
        </div>
      </div>

      {quoteApproval && (
        <div className="no-print px-4 py-2 border-b border-emerald-200 bg-emerald-50 text-[10px] text-emerald-800 flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Manager approval recorded{quoteApproval.approved_by_email ? ` by ${quoteApproval.approved_by_email}` : ""}{approvalWhenLabel ? ` on ${approvalWhenLabel}` : ""}{Number(quoteApproval.threshold_at_approval) > 0 ? ` (threshold ${fmt(quoteApproval.threshold_at_approval, true)})` : ""}.</span>
        </div>
      )}

      {untrackedInitialDelivery && (
        <div className="no-print px-4 py-3 border-b border-amber-200 bg-amber-50 text-[10px] text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold">Quote email accepted — tracking incomplete.</div>
            <div className="mt-0.5">Gmail accepted Quote Version {untrackedInitialDelivery.quote_version} for {untrackedInitialDelivery.recipient_email} at {new Date(untrackedInitialDelivery.sent_at).toLocaleString()}. Finalize the estimate without sending another email.</div>
            {trackingRecoveryError && <div className="mt-1 font-semibold text-red-700">{trackingRecoveryError}</div>}
          </div>
          <Button type="button" variant="outline" onClick={() => recoverTrackedDelivery(untrackedInitialDelivery)} disabled={sendRecoveryBusy || revisionInProgress || readOnly} className="h-[30px] text-[11px] border-amber-300 bg-white">
            {sendRecoveryBusy ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />}
            {sendRecoveryBusy ? "Finalizing…" : "Finalize without resending"}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[390px_minmax(0,1fr)]">
        <div className={`no-print border-r border-gray-200 p-4 space-y-4 bg-white ${readOnly ? "pointer-events-none opacity-60" : ""}`}>
          <div>
            <div className="text-[9px] font-bold tracking-widest text-gray-400 mb-2">QUOTE CONTENT</div>
            <div className="space-y-2">
              <Field label="Quote title" value={estimate.quote_title ?? "Project Estimate"} onChange={(value) => set("quote_title", value)} />
              <Field label="Intro text" value={estimate.quote_intro_text || ""} onChange={(value) => set("quote_intro_text", value)} textarea />
              <Field label="Scope inclusions — one per line" value={estimate.scope_inclusions || ""} onChange={(value) => set("scope_inclusions", value)} textarea />
              <Field label="Scope exclusions — one per line" value={estimate.scope_exclusions || ""} onChange={(value) => set("scope_exclusions", value)} textarea />
              {!readOnly && onChange && <QuoteScopeWriter estimate={estimate} onApply={onChange} />}
              <Field label="Lead time" value={estimate.lead_time_text || ""} onChange={(value) => set("lead_time_text", value)} />
              <Field label="Warranty" value={estimate.warranty_text || ""} onChange={(value) => set("warranty_text", value)} textarea />
              <Field label="Payment terms" value={estimate.payment_terms || estimate.terms || ""} onChange={(value) => set("payment_terms", value)} textarea />
              <Field label="Terms & conditions" value={estimate.quote_terms_conditions || ""} onChange={(value) => set("quote_terms_conditions", value)} textarea />
              <Field label="Footer text" value={estimate.quote_footer_text || ""} onChange={(value) => set("quote_footer_text", value)} textarea />
              <label className="text-[10px] font-bold tracking-wide text-gray-500 block">QUOTE VALID DAYS<input type="number" min="0" value={estimate.quote_valid_days ?? 30} onChange={(event) => set("quote_valid_days", Math.max(0, Number(event.target.value || 0)))} className="mt-1 w-full h-[32px] px-2 border border-gray-300 rounded text-[11px]" /></label>
              <label className="text-[10px] font-bold tracking-wide text-gray-500 block">EXPIRATION OVERRIDE<CcsDateField value={estimate.quote_expiration_date || ""} onChange={(event) => set("quote_expiration_date", event.target.value || "")} className="mt-1 w-full h-[32px] px-2 border border-gray-300 rounded text-[11px]" /></label>
            </div>
          </div>

          <div>
            <div className="text-[9px] font-bold tracking-widest text-gray-400 mb-2">COMPANY BLOCK</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Company" value={estimate.company_name || ""} onChange={(value) => set("company_name", value)} className="col-span-2" />
              <Field label="Logo URL" value={estimate.company_logo_url || ""} onChange={(value) => set("company_logo_url", value)} className="col-span-2" />
              <Field label="Phone" value={estimate.company_phone || ""} onChange={(value) => set("company_phone", value)} />
              <Field label="Email" value={estimate.company_email || ""} onChange={(value) => set("company_email", value)} />
              <Field label="Website" value={estimate.company_website || ""} onChange={(value) => set("company_website", value)} className="col-span-2" />
              <Field label="Address" value={estimate.company_address || ""} onChange={(value) => set("company_address", value)} textarea className="col-span-2" />
              <Field label="License / registration" value={estimate.company_license || ""} onChange={(value) => set("company_license", value)} className="col-span-2" />
            </div>
          </div>

          <div>
            <div className="text-[9px] font-bold tracking-widest text-gray-400 mb-2">DISPLAY</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-1.5">
              {TOGGLES.map(([key, label, fallback]) => (
                <label key={key} className="flex items-center justify-between gap-3 rounded border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] text-gray-700 cursor-pointer">
                  <span>{label}</span>
                  <input type="checkbox" checked={defaultBool(estimate, key, fallback)} onChange={(event) => set(key, event.target.checked)} className="w-3.5 h-3.5 accent-red-600" />
                </label>
              ))}
            </div>
            {defaultBool(estimate, "show_notes_on_quote", false) && estimate.notes && (
              <div className="mt-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[9px] leading-relaxed text-amber-800">
                <strong>Estimate notes will be customer-visible.</strong> Review them for internal pricing, production, vendor, or shop-only information before printing or emailing this quote.
              </div>
            )}
          </div>
        </div>

        <div className="bg-gray-100 p-4 sm:p-6 overflow-auto">
          <article id="customer-quote-print" className="customer-quote-print mx-auto bg-white border border-gray-200 shadow-sm max-w-[850px] min-h-[1000px] px-8 sm:px-12 py-9 text-gray-900">
            <header className="border-b-2 border-gray-900 pb-5 flex justify-between gap-6">
              <div className="min-w-0">
                {defaultBool(estimate, "show_company_block") && (
                  <>
                    {defaultBool(estimate, "show_logo", false) && estimate.company_logo_url && <img src={estimate.company_logo_url} alt="Company logo" className="max-h-12 max-w-[190px] object-contain object-left mb-2" />}
                    <div className="text-[21px] font-extrabold tracking-tight">{estimate.company_name || "Company Name"}</div>
                    {estimate.company_address && <div className="mt-1 text-[10px] whitespace-pre-line text-gray-600">{estimate.company_address}</div>}
                    <div className="mt-1 text-[10px] text-gray-600">{[estimate.company_phone, estimate.company_email, estimate.company_website].filter(Boolean).join(" · ")}</div>
                    {estimate.company_license && <div className="mt-1 text-[9px] text-gray-500">{estimate.company_license}</div>}
                  </>
                )}
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-[22px] font-bold">{estimate.quote_title || "Project Estimate"}</div>
                {defaultBool(estimate, "show_estimate_number") && estimate.estimate_number && <div className="mt-1 text-[10px] text-gray-600">Estimate #{estimate.estimate_number}</div>}
                {defaultBool(estimate, "show_po_number") && estimate.po_number && <div className="text-[10px] text-gray-600">PO #{estimate.po_number}</div>}
                {defaultBool(estimate, "show_dates") && <><div data-quote-issue-date className="text-[10px] text-gray-600">Issued {quoteDate}</div>{quoteExpirationLabel && <div data-quote-expiration-date className="text-[9px] text-gray-500">Valid through {quoteExpirationLabel}</div>}</>}
                <div data-quote-version className={`text-[9px] text-gray-500 ${quoteVersion > 0 ? "" : "hidden"}`}>Quote Version {quoteVersion}</div>
              </div>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 py-5 border-b border-gray-200">
              <div>
                <div className="text-[8px] font-bold tracking-widest text-gray-400">PREPARED FOR</div>
                <div className="mt-1 text-[13px] font-bold">{estimate.client_name || "Customer"}</div>
                {defaultBool(estimate, "show_contact_block") && <div className="mt-1 text-[10px] text-gray-600">{[estimate.order_contact || estimate.contact_name, estimate.contact_email, estimate.office_phone || estimate.contact_phone].filter(Boolean).join(" · ")}</div>}
              </div>
              <div>
                <div className="text-[8px] font-bold tracking-widest text-gray-400">PROJECT</div>
                <div className="mt-1 text-[13px] font-bold">{estimate.project_name || "Project"}</div>
                {defaultBool(estimate, "show_site_address") && estimate.site_address && <div className="mt-1 text-[10px] text-gray-600">{estimate.site_address}</div>}
              </div>
            </div>

            {estimate.quote_intro_text && <p className="py-4 text-[11px] leading-relaxed text-gray-700 whitespace-pre-line">{estimate.quote_intro_text}</p>}

            <div className="mt-4 border border-gray-300 rounded overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-100 border-b border-gray-300">
                  <tr className="text-[9px] text-gray-500 tracking-wide">
                    <th className="px-3 py-2 font-bold">PRODUCT / SCOPE</th>
                    {defaultBool(estimate, "show_category_column") && <th className="px-3 py-2 font-bold">CATEGORY</th>}
                    {defaultBool(estimate, "show_quantity_column", false) && <th className="px-3 py-2 font-bold text-right">QTY</th>}
                    <th className="px-3 py-2 font-bold text-right">PRICE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {quoteRows.map((row) => <QuoteRow key={row.key} estimate={estimate} name={row.name} category={row.category} quantity={row.quantity} description={row.description} amount={row.amount} round={round} />)}
                </tbody>
              </table>
            </div>

            <div className="ml-auto mt-4 w-full sm:w-[330px] text-[10px] space-y-1.5">
              {defaultBool(estimate, "show_subtotal_line") && <TotalRow label="Subtotal" value={pricing.subtotal} round={round} />}
              {defaultBool(estimate, "show_discount_line") && Math.abs(pricing.discount) > 0.005 && <TotalRow label={`Discount (${Number(estimate.discount_percent || 0)}%)`} value={-pricing.discount} round={round} />}
              {Math.abs(pricing.contingency) > 0.005 && <TotalRow label={`Contingency (${Number(estimate.contingency_percent || 0)}%)`} value={pricing.contingency} round={round} />}
              {defaultBool(estimate, "show_fees_line") && Math.abs(pricing.fees) > 0.005 && <TotalRow label="Shipping / permits / fees" value={pricing.fees} round={round} />}
              {defaultBool(estimate, "show_tax_line") && Math.abs(pricing.tax) > 0.005 && <TotalRow label={`Tax (${Number(estimate.tax_percent || 0)}%)`} value={pricing.tax} round={round} />}
              <div className="flex justify-between gap-4 border-t-2 border-gray-900 pt-2 text-[14px] font-extrabold"><span>Total</span><span>{fmt(pricing.quoteTotal, round)}</span></div>
              {defaultBool(estimate, "show_deposit_lines") && <><TotalRow label={`Deposit (${Number(estimate.deposit_percent || 0)}%)`} value={pricing.deposit} round={round} /><TotalRow label="Balance" value={pricing.balance} round={round} /></>}
            </div>

            {defaultBool(estimate, "show_scope_lists") && (lines(estimate.scope_inclusions).length > 0 || lines(estimate.scope_exclusions).length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-7 border-t border-gray-200 pt-5">
                {lines(estimate.scope_inclusions).length > 0 && <ScopeList title="Included" items={lines(estimate.scope_inclusions)} />}
                {lines(estimate.scope_exclusions).length > 0 && <ScopeList title="Excluded" items={lines(estimate.scope_exclusions)} />}
              </div>
            )}

            {defaultBool(estimate, "show_lead_time_block") && estimate.lead_time_text && <TextBlock title="Lead Time" text={estimate.lead_time_text} />}
            {defaultBool(estimate, "show_warranty_block") && estimate.warranty_text && <TextBlock title="Warranty" text={estimate.warranty_text} />}
            {defaultBool(estimate, "show_notes_on_quote", false) && estimate.notes && <TextBlock title="Notes" text={estimate.notes} />}
            {defaultBool(estimate, "show_terms_block") && (estimate.payment_terms || estimate.quote_terms_conditions) && <TextBlock title="Terms & Conditions" text={[estimate.payment_terms, estimate.quote_terms_conditions].filter(Boolean).join("\n\n")} />}

            {hasPermitFeeQuoteNotice(estimate) && (
              <p className="mt-5 text-[10px] font-medium text-gray-700">{PERMIT_FEE_QUOTE_NOTICE}</p>
            )}

            {defaultBool(estimate, "show_signature_block") && (
              <div className="grid grid-cols-2 gap-8 mt-9 pt-6 border-t border-gray-200 text-[9px] text-gray-500">
                <div className="border-t border-gray-500 pt-1">Customer acceptance / signature</div>
                <div className="border-t border-gray-500 pt-1">Date</div>
              </div>
            )}

            <footer className="mt-8 pt-4 border-t border-gray-200 text-[9px] text-gray-500 text-center">
              {estimate.quote_footer_text && <div className="mb-2 whitespace-pre-line">{estimate.quote_footer_text}</div>}
              {defaultBool(estimate, "show_validity_footer") && <div data-quote-validity-footer>{quoteExpirationLabel ? `This estimate is valid through ${quoteExpirationLabel} (${Number(estimate.quote_valid_days ?? 30)} days) unless otherwise stated.` : `This estimate is valid for ${Number(estimate.quote_valid_days ?? 30)} days unless otherwise stated.`}</div>}
            </footer>
          </article>
        </div>
      </div>

      <Dialog open={sendOpen} onOpenChange={(next) => !sending && setSendOpen(next)}>
        <DialogContent className="sm:max-w-[620px] p-0 overflow-hidden border-gray-300 shadow-xl">
          <DialogHeader className="px-5 py-4 bg-[#424242] text-white border-b-4 border-lime-300">
            <DialogTitle className="text-white text-[16px] flex items-center gap-2"><Mail className="w-5 h-5 text-lime-300" aria-hidden="true" /> {currentVersionDelivered && !issuingNewQuote ? "Resend Customer Quote" : "Send Customer Quote"}</DialogTitle>
            <p className="mt-1 text-[10px] text-gray-300">{issuingNewQuote ? "The PDF is generated from the current customer quote preview. The estimate is marked Sent only after Gmail accepts the message." : currentVersionDelivered ? `This resends Quote Version ${quoteVersion} without creating a new quote version.` : `This sends the already-issued Quote Version ${quoteVersion} for the first recorded time.`}</p>
          </DialogHeader>
          <div className="p-5 space-y-3 bg-white">
            <label className="block text-[10px] font-bold tracking-wide text-gray-500">TO<input autoFocus type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} className="mt-1 w-full h-[34px] rounded border border-gray-300 px-2.5 text-[12px] font-normal text-gray-800" placeholder="customer@example.com" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[10px] font-bold tracking-wide text-gray-500">CC<input value={ccEmails} onChange={(event) => setCcEmails(event.target.value)} className="mt-1 w-full h-[30px] rounded border border-gray-300 px-2 text-[12px] font-normal text-gray-800" placeholder="cc@example.com" /></label>
              <label className="block text-[10px] font-bold tracking-wide text-gray-500">BCC<input value={bccEmails} onChange={(event) => setBccEmails(event.target.value)} className="mt-1 w-full h-[30px] rounded border border-gray-300 px-2 text-[12px] font-normal text-gray-800" placeholder="bcc@example.com" /></label>
            </div>
            <label className="block text-[10px] font-bold tracking-wide text-gray-500">SUBJECT<input value={emailSubject} onChange={(event) => setEmailSubject(event.target.value)} className="mt-1 w-full h-[34px] rounded border border-gray-300 px-2.5 text-[12px] font-normal text-gray-800" /></label>
            <label className="block text-[10px] font-bold tracking-wide text-gray-500">MESSAGE<textarea value={emailMessage} onChange={(event) => setEmailMessage(event.target.value)} rows={7} className="mt-1 w-full rounded border border-gray-300 px-2.5 py-2 text-[12px] font-normal text-gray-800 resize-y" /></label>
            <div className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-[10px] text-gray-600">
              <strong>Attachment:</strong> Customer quote PDF · {issuingNewQuote ? `next version ${Math.max(1, quoteVersion + 1)}` : `Version ${quoteVersion}`}
            </div>
            <div className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-[10px] text-gray-600">
              <strong>Internal approval threshold:</strong> {approvalThresholdLabel}{overApprovalThreshold ? (quoteApprovalSatisfied ? ` — approval recorded${quoteApproval?.approved_by_email ? ` by ${quoteApproval.approved_by_email}` : ""}` : " — manager approval required") : ""}
            </div>
            {belowMarginFloor && (
              <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] font-semibold text-amber-800">
                Gross margin {profitability.grossMarginPercent.toFixed(1)}% — below the {marginFloorPct}% internal floor.
              </div>
            )}
            {minQuoteFloor > 0 && (
              <div className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-[10px] text-gray-600">
                <strong>Minimum quote floor:</strong> {fmt(minQuoteFloor, true)}{belowMinQuote ? ` — this quote (${fmt(quoteTotalNow)}) is below the floor` : ""}
              </div>
            )}
            {sendError && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-700">
                <div>{sendError}</div>
                {untrackedInitialDelivery && (
                  <button type="button" onClick={() => recoverTrackedDelivery(untrackedInitialDelivery)} disabled={sendRecoveryBusy} className="mt-2 h-[28px] px-3 rounded border border-amber-300 bg-amber-100 font-bold text-amber-900 disabled:opacity-50">
                    {sendRecoveryBusy ? "Finalizing…" : "Finalize tracking without resending"}
                  </button>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" disabled={sending} onClick={() => setSendOpen(false)} className="h-[32px] px-4 rounded border border-gray-300 bg-white text-[11px] font-semibold text-gray-600 disabled:opacity-50">Cancel</button>
              <button type="button" disabled={sending || !recipientEmail.trim() || !emailSubject.trim() || !emailMessage.trim()} onClick={sendQuote} className="h-[32px] px-4 rounded border border-lime-400 bg-lime-200 text-[11px] font-bold text-gray-900 hover:bg-lime-300 disabled:opacity-50 inline-flex items-center gap-1.5">
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Mail className="w-3.5 h-3.5" aria-hidden="true" />} {sending ? "Generating & Sending…" : emailActionLabel}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Field({ label, value, onChange, textarea = false, className = "" }) {
  return <label className={`text-[10px] font-bold tracking-wide text-gray-500 block ${className}`}>{label.toUpperCase()}{textarea ? <textarea value={value} onChange={(event) => onChange(event.target.value)} rows={3} className="mt-1 w-full px-2 py-1.5 border border-gray-300 rounded text-[11px] resize-y font-normal text-gray-800" /> : <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full h-[32px] px-2 border border-gray-300 rounded text-[11px] font-normal text-gray-800" />}</label>;
}

function QuoteRow({ estimate, name, category, quantity, description, amount, round }) {
  return <tr className="align-top text-[10px]"><td className="px-3 py-2.5"><div className="font-bold text-gray-900">{name}</div>{defaultBool(estimate, "show_section_descriptions") && description && <div className="mt-0.5 text-[9px] text-gray-500 whitespace-pre-line">{description}</div>}</td>{defaultBool(estimate, "show_category_column") && <td className="px-3 py-2.5 text-gray-600">{category || "—"}</td>}{defaultBool(estimate, "show_quantity_column", false) && <td className="px-3 py-2.5 text-right text-gray-600">{quantity || "—"}</td>}<td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">{fmt(amount, round)}</td></tr>;
}

function TotalRow({ label, value, round }) {
  return <div className="flex justify-between gap-4 text-gray-600"><span>{label}</span><span>{fmt(value, round)}</span></div>;
}

function ScopeList({ title, items }) {
  return <div><div className="text-[9px] font-bold tracking-widest text-gray-500 uppercase">{title}</div><ul className="mt-2 space-y-1 text-[10px] text-gray-700 list-disc pl-4">{items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul></div>;
}

function TextBlock({ title, text }) {
  return <div className="mt-6 border-t border-gray-200 pt-4"><div className="text-[9px] font-bold tracking-widest text-gray-500 uppercase">{title}</div><div className="mt-1.5 text-[10px] leading-relaxed text-gray-700 whitespace-pre-line">{text}</div></div>;
}