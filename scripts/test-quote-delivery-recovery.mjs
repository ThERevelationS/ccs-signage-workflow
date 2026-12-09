import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  estimateMatchesQuoteDeliveryBaseline,
  findUntrackedInitialDelivery,
  isSuccessfulQuoteDelivery,
  quoteDeliveryRecoveryPayload,
  quoteDeliveryServerTimeMs,
  quoteIssuanceRevisionMatchesDelivery,
} from '../src/components/estimator/quoteDeliveryRecovery.js';
import { estimateServerMatchesIntendedSave } from '../src/components/estimator/estimateSaveRecovery.js';

const here = dirname(fileURLToPath(import.meta.url));
const delivery = {
  id: 'delivery-1',
  estimate_id: 'estimate-1',
  quote_version: 1,
  quote_issue_key: 'estimate:estimate-1:quote:v1',
  quote_issue_date: '2026-12-08',
  recipient_email: 'buyer@example.com',
  quote_total: 27.825,
  gmail_message_id: 'gmail-1',
  sent_at: '2026-12-08T19:18:01.962Z',
  delivery_status: 'sent',
  attachment_file_url: 'https://files.example.com/quote.pdf',
  attachment_sha256: 'a'.repeat(64),
  attachment_size_bytes: 132216,
};

assert.equal(isSuccessfulQuoteDelivery(delivery), true, 'sent delivery is successful');
assert.equal(isSuccessfulQuoteDelivery({ ...delivery, delivery_status: 'failed' }), false, 'failed send attempt is not recovery-eligible');
assert.equal(isSuccessfulQuoteDelivery({ ...delivery, sent_at: '' }), false, 'row without a sent timestamp is not recovery-eligible');

const found = findUntrackedInitialDelivery({
  deliveryRows: [delivery],
  revisionRows: [],
  quoteVersion: 0,
  issuingNewQuote: true,
});
assert.equal(found?.id, delivery.id, 'untracked next-version delivery is recovery-eligible');

for (const [label, revision] of [
  ['delivery-id idempotency key', { revision_status: 'completed', revision_type: 'status_transition', quote_version: 1, idempotency_key: 'quote_issuance:delivery-1' }],
  ['gmail idempotency key', { revision_status: 'completed', revision_type: 'status_transition', quote_version: 1, idempotency_key: 'quote_issuance:gmail-1' }],
  ['delivery evidence id', { revision_status: 'completed', revision_type: 'status_transition', quote_version: 1, delivery_evidence: { delivery_id: 'delivery-1' } }],
  ['delivery evidence gmail', { revision_status: 'completed', revision_type: 'status_transition', quote_version: 1, delivery_evidence: { gmail_message_id: 'gmail-1' } }],
]) {
  assert.equal(quoteIssuanceRevisionMatchesDelivery(revision, delivery), true, label);
  assert.equal(findUntrackedInitialDelivery({
    deliveryRows: [delivery],
    revisionRows: [revision],
    quoteVersion: 0,
    issuingNewQuote: true,
  }), null, `${label}: matching issuance suppresses recovery after an intentional later state`);
}

assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [{ ...delivery, delivery_status: 'failed' }],
  revisionRows: [],
  quoteVersion: 0,
  issuingNewQuote: true,
}), null, 'failed delivery rows never trigger recovery');
assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [{ ...delivery, quote_version: 2 }],
  revisionRows: [],
  quoteVersion: 0,
  issuingNewQuote: true,
}), null, 'only the pending next quote version is recoverable');
assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [delivery],
  revisionRows: [],
  quoteVersion: 0,
  issuingNewQuote: false,
}), null, 'resend states do not use initial-issuance recovery');
assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [delivery],
  revisionRows: [],
  quoteVersion: 1,
  issuingNewQuote: false,
  alreadyIssued: true,
})?.id, delivery.id, 'a partially finalized sent estimate can finish missing audit/pipeline tracking');
assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [delivery],
  revisionRows: [{ revision_status: 'completed', revision_type: 'status_transition', quote_version: 1, idempotency_key: 'quote_issuance:delivery-1' }],
  quoteVersion: 1,
  issuingNewQuote: false,
  alreadyIssued: true,
}), null, 'partial recovery is suppressed once the issuance revision exists');

const older = { ...delivery, id: 'delivery-old', sent_at: '2026-12-08T19:00:00.000Z' };
const newer = { ...delivery, id: 'delivery-new', sent_at: '2026-12-08T19:20:00.000Z' };
assert.equal(findUntrackedInitialDelivery({
  deliveryRows: [older, newer],
  revisionRows: [],
  quoteVersion: 0,
  issuingNewQuote: true,
})?.id, 'delivery-new', 'latest accepted delivery is the recovery candidate');

const payload = quoteDeliveryRecoveryPayload(delivery);
assert.equal(payload.recipientEmail, 'buyer@example.com');
assert.equal(payload.quoteVersion, 1);
assert.equal(payload.issueMetadata.quote_issue_date, '2026-12-08');
assert.equal(payload.deliveryId, 'delivery-1');
assert.equal(payload.deliveryQuoteTotal, 27.825);
assert.equal(payload.gmailMessageId, 'gmail-1');
assert.deepEqual(payload.archive, {
  fileUrl: 'https://files.example.com/quote.pdf',
  sha256: 'a'.repeat(64),
  sizeBytes: 132216,
});
assert.throws(() => quoteDeliveryRecoveryPayload({ ...delivery, delivery_status: 'failed' }), /successful quote delivery/);

const serverBefore = { id: 'e1', updated_date: 'server-after-save', status: 'draft', quote_version: 0, customer_id: 'c1', quote_total: 27.825, line_items: [{ line_id: 'l1', total: 25 }] };
const staleBrowser = { ...serverBefore, updated_date: 'older-browser-version' };
const concurrentEdit = { ...serverBefore, customer_id: 'someone-else' };
assert.equal(estimateServerMatchesIntendedSave(serverBefore, staleBrowser), true, 'system-version-only staleness does not look like a business edit');
assert.equal(estimateServerMatchesIntendedSave(serverBefore, concurrentEdit), false, 'real concurrent business edits still fail closed');
assert.equal(new Date(quoteDeliveryServerTimeMs('2026-12-08T19:12:02.108000')).toISOString(), '2026-12-08T19:12:02.108Z', 'zone-less Base44 timestamps parse as UTC');
assert.equal(new Date(quoteDeliveryServerTimeMs('2026-12-08T19:18:01.962Z')).toISOString(), '2026-12-08T19:18:01.962Z', 'zoned delivery timestamps keep their zone');
const browserRefreshedBaseline = {
  ...serverBefore,
  line_items: [{ line_id: 'l1', total: 25, project_name: 'Refreshed name', live_total_snapshot: 26.25, live_customer_price_snapshot: 27.825, price_state: 'current', last_price_check_at: '2026-12-08T19:17:00Z', updated_date_snapshot: 'project-version' }],
};
assert.equal(estimateMatchesQuoteDeliveryBaseline(serverBefore, browserRefreshedBaseline), true, 'price-sync display fields do not look like a concurrent estimate edit');
assert.equal(estimateMatchesQuoteDeliveryBaseline(serverBefore, { ...browserRefreshedBaseline, customer_id: 'changed-on-server' }), false, 'business differences still block quote sending');

const panel = readFileSync(resolve(here, '../src/components/estimator/CustomerQuotePanel.jsx'), 'utf8');
assert.match(panel, /findUntrackedInitialDelivery/, 'panel detects orphaned initial deliveries');
assert.match(panel, /Finalize tracking without resending/, 'dialog recovery action is explicit');
assert.match(panel, /Finalize without resending/, 'banner recovery action is explicit');
assert.match(panel, /Gmail already accepted Quote Version/, 'pre-send guard blocks a duplicate email');
assert.match(panel, /preDeliveryEstimate,/, 'initial send passes its server baseline into finalization');
assert.match(panel, /estimateMatchesQuoteDeliveryBaseline\(preDeliveryEstimate, persistedEstimate\)/, 'send blocks when the visible quote is based on stale server content');
assert.match(panel, /freshCandidate\?\.id !== row\.id/, 'recovery re-verifies durable delivery evidence before finalizing');
const sendQuoteStart = panel.indexOf('  const sendQuote = async');
assert.ok(sendQuoteStart > 0, 'sendQuote located');
assert.ok(panel.indexOf('alreadyAcceptedDelivery', sendQuoteStart) < panel.indexOf('await generateCustomerQuotePdf({', sendQuoteStart), 'orphan audit check runs before PDF generation and Gmail send');
const recoveryStart = panel.indexOf('const recoverTrackedDelivery');
const recoveryEnd = panel.indexOf('  const set =', recoveryStart);
assert.ok(recoveryStart > 0 && recoveryEnd > recoveryStart, 'recovery function located');
const recoveryBody = panel.slice(recoveryStart, recoveryEnd);
assert.equal(recoveryBody.includes('deliverEstimateQuote'), false, 'recovery never invokes the email transport');
assert.equal(recoveryBody.includes('sendGmail'), false, 'recovery never invokes Gmail directly');

const detail = readFileSync(resolve(here, '../src/pages/EstimateDetail.jsx'), 'utf8');
assert.match(detail, /preDeliveryEstimate = null/, 'quote finalization accepts the pre-send server baseline');
assert.match(detail, /estimateServerMatchesIntendedSave\(before, deliveryBaseline\)/, 'finalization compares business state instead of trusting a stale browser version');
assert.match(detail, /hasServerConflict\(before\) && !serverMatchesDeliveryBaseline/, 'real version conflicts still fail closed');
assert.match(detail, /persistedEstimate && !estimateServerMatchesIntendedSave\(estimate, persistedEstimate\)/, 'recovery blocks unsaved browser edits');
assert.match(detail, /deliveryQuoteTotal/, 'recovery verifies the delivered quote total');
assert.match(detail, /quoteDeliveryServerTimeMs\(before\.updated_date\)/, 'recovery blocks post-delivery server edits');
assert.match(detail, /alreadyFinalizedRecovery/, 'partially finalized sent estimates can complete missing tracking without another write');

console.log('PASS quote delivery recovery');
process.exit(0);
