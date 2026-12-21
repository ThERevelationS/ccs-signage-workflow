// Source-only regression checks for manager shift approval/reopen concurrency recovery UI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The review dialog surface decomposed into ShiftReviewDialog.jsx: retry
// orchestration stays in TimeClockAdmin, presentation and field freezing in
// the dialog. Pins below follow that geography.
const source = readFileSync(new URL('../src/components/timeclock/TimeClockAdmin.jsx', import.meta.url), 'utf8');
const dialogSource = readFileSync(new URL('../src/components/timeclock/ShiftReviewDialog.jsx', import.meta.url), 'utf8');

assert.match(source, /approvalRetryStorageKey/);
assert.match(source, /storedApprovalRetry/);
assert.match(source, /persistApprovalRetry\(frozenPayload\)/);
assert.match(source, /expected_updated_date: approvalEntry\.updated_date/);
assert.match(source, /entry_snapshot:/);
assert.match(source, /target_email: frozenPayload\.target_email/);
assert.match(source, /expected_updated_date: frozenPayload\.expected_updated_date/);
assert.match(source, /decision: frozenPayload\.decision/);
assert.match(source, /note: frozenPayload\.note/);
console.log('PASS approval retry persists and reuses the exact original manager-review payload');

assert.match(source, /Interrupted manager shift review needs recovery/);
assert.match(source, /Resume interrupted review/);
assert.match(source, /Resume that exact review before starting another approval or reopen action/);
assert.match(source, /resumeApprovalRecovery/);
assert.match(dialogSource, /Exact retry mode/);
assert.match(dialogSource, /disabled=\{busy \|\| retryMode\}/);
assert.match(source, /retryMode=\{approvalRetryMode\}/);
assert.match(source, /setApprovalRetryMode\(true\)/);
console.log('PASS interrupted approvals remain recoverable after page reload with frozen editable fields');

assert.match(source, /adminActionError\(data, "The approval was not confirmed by the server\."\)/);
assert.match(source, /clearApprovalRetry\(approvalDecision, approvalEntry\.id(?:, [^)]+)?\)/);
assert.match(source, /setPendingApprovalRecovery\(frozenPayload\)/);
console.log('PASS confirmed server rejections clear stale retries while uncertain outcomes retain exact recovery');

assert.match(dialogSource, /formatCompanyDateTime\(entry\.clock_in\)/);
assert.match(dialogSource, /TIME_CLOCK_COMPANY_TIME_LABEL/);
assert.doesNotMatch(
  dialogSource.slice(dialogSource.indexOf('Approve Completed Shift')),
  /format\(parseISO\(entry\.clock_in/,
);
console.log('PASS shift review dialog displays authoritative company timezone instead of manager device timezone');

console.log('PASS 4/4 Time Clock manager shift review UI scenarios');
