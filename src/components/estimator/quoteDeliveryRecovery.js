import { estimateServerMatchesIntendedSave } from "./estimateSaveRecovery.js";

const whole = (value, fallback = 0) => {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) ? parsed : fallback;
};

const timeOf = (row) => Date.parse(row?.sent_at || row?.created_date || "") || 0;

const REFRESHED_LINE_SYNC_FIELDS = new Set([
  "project_name",
  "live_total_snapshot",
  "live_customer_price_snapshot",
  "price_state",
  "last_price_check_at",
  "updated_date_snapshot",
]);

const stripRefreshedLineSyncFields = (estimate) => ({
  ...(estimate || {}),
  line_items: (estimate?.line_items || []).map((line) => {
    if (!line || typeof line !== "object" || Array.isArray(line)) return line;
    const copy = { ...line };
    for (const key of REFRESHED_LINE_SYNC_FIELDS) delete copy[key];
    return copy;
  }),
});

export function estimateMatchesQuoteDeliveryBaseline(serverEstimate, browserBaseline) {
  if (!serverEstimate || !browserBaseline) return false;
  return estimateServerMatchesIntendedSave(
    stripRefreshedLineSyncFields(serverEstimate),
    stripRefreshedLineSyncFields(browserBaseline),
  );
}

export function quoteDeliveryServerTimeMs(value) {
  const text = String(value || "").trim();
  if (!text) return NaN;
  // Base44 entity timestamps are UTC but often omit the trailing zone designator.
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  return Date.parse(hasZone ? text : `${text}Z`);
}

export function isSuccessfulQuoteDelivery(row) {
  return !!row && row.delivery_status !== "failed" && !!row.sent_at;
}

export function quoteIssuanceRevisionMatchesDelivery(revision, delivery) {
  if (!revision || !delivery) return false;
  if (revision.revision_status !== "completed" || revision.revision_type !== "status_transition") return false;
  const revisionVersion = whole(revision.quote_version);
  const deliveryVersion = whole(delivery.quote_version);
  if (revisionVersion > 0 && deliveryVersion > 0 && revisionVersion !== deliveryVersion) return false;

  const keys = new Set();
  if (delivery.id) keys.add(`quote_issuance:${delivery.id}`);
  if (delivery.gmail_message_id) keys.add(`quote_issuance:${delivery.gmail_message_id}`);
  if (delivery.quote_issue_key) keys.add(`quote_issuance:${delivery.quote_issue_key}`);

  if (keys.has(String(revision.idempotency_key || "")) || keys.has(String(revision.notes || ""))) return true;
  const evidence = revision.delivery_evidence && typeof revision.delivery_evidence === "object" ? revision.delivery_evidence : {};
  if (delivery.id && String(evidence.delivery_id || "") === String(delivery.id)) return true;
  if (delivery.gmail_message_id && String(evidence.gmail_message_id || "") === String(delivery.gmail_message_id)) return true;
  return false;
}

/**
 * A successful initial-send audit can exist while the Estimate is still a
 * draft/calculated record when Gmail accepted the email but tracking failed.
 * Such a row is recovery-eligible only until its matching issuance revision is
 * visible. If an issuance revision exists, a later draft state is treated as an
 * intentional revert/repair outcome, never as permission to re-finalize.
 */
export function findUntrackedInitialDelivery({
  deliveryRows = [],
  revisionRows = [],
  quoteVersion = 0,
  issuingNewQuote = false,
  alreadyIssued = false,
} = {}) {
  if (!issuingNewQuote && !alreadyIssued) return null;
  const expectedVersion = whole(quoteVersion) + (issuingNewQuote ? 1 : 0);
  return (deliveryRows || [])
    .filter((row) => isSuccessfulQuoteDelivery(row))
    .filter((row) => whole(row?.quote_version) === expectedVersion)
    .filter((row) => !(revisionRows || []).some((revision) => quoteIssuanceRevisionMatchesDelivery(revision, row)))
    .slice()
    .sort((a, b) => timeOf(b) - timeOf(a) || String(b?.id || "").localeCompare(String(a?.id || "")))[0] || null;
}

export function quoteDeliveryRecoveryPayload(row) {
  if (!isSuccessfulQuoteDelivery(row)) throw new Error("Only a successful quote delivery can be finalized.");
  const quoteVersion = whole(row.quote_version);
  if (!row.id || !quoteVersion || !row.recipient_email) throw new Error("The quote delivery audit is incomplete.");
  return {
    recipientEmail: row.recipient_email,
    issueMetadata: {
      quote_version: quoteVersion,
      quote_issue_date: row.quote_issue_date || "",
    },
    quoteVersion,
    deliveryQuoteTotal: Number.isFinite(Number(row.quote_total)) ? Number(row.quote_total) : null,
    gmailMessageId: row.gmail_message_id || "",
    sentAt: row.sent_at,
    deliveryId: row.id,
    archive: {
      fileUrl: row.attachment_file_url || "",
      sha256: row.attachment_sha256 || "",
      sizeBytes: Number(row.attachment_size_bytes || 0),
    },
  };
}
