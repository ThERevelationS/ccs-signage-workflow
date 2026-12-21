// Incidental, non-security backend imports that vm-harness suites may satisfy
// with faithful passthroughs. The vm harness strips every import line from the
// entry source and injects a hand-built context, so any import the entry gains
// becomes a ReferenceError unless the context provides it. Security-critical
// validators (sales guards, closeout guards, audit writers) must NEVER be
// added here — suites inject the real implementations so the behavioral
// assertions exercise production logic. Entries here are orthogonal plumbing:
// rate-limit pacing, sync tracing, smartsheet telemetry, runtime secrets.
// When a suite fails with `<name> is not defined`, classify the import first:
// real logic the suite's behavior depends on -> inject the real module in
// that suite; orthogonal plumbing -> add a faithful passthrough here.
export const incidentalVmStubs = () => ({
  // Passthroughs that must preserve call-through semantics.
  withEntityRateLimitRetry: (client) => client,
  tracedSyncRequest: async (_req, _name, handler) => handler(_req),
  measureSyncEntities: (x) => x,
  observeSmartsheetBody: () => {},
  beginSyncTraceStorage: async () => {},
  // Platform runtime secrets — concatenated into smartsheet auth headers on
  // the remote-history path only; the save paths never read it.
  secrets: { get: () => 'test-secret' },
  // Smartsheet telemetry/remote reads are unavailable inside the vm. Suites
  // exercising those paths inject their own fakes; the throw surfaces misuse.
  measuredSmartsheetFetch: async () => { throw new Error('smartsheet network unavailable in vm harness'); },
  readRemoteFieldHistory: async () => [],
  filterSalesColumnBindings: (bindings) => bindings,
  // Sales-history read-path plumbing — only the history actions touch these.
  // Suites covering those actions must inject the real shared modules.
  SALES_OPPORTUNITY_HISTORY_FIELDS: [],
  mergeSalesOpportunityHistory: (auditItems, legacyItems) => [...(auditItems || []), ...(legacyItems || [])],
  validateSalesHistoryPageVersion: () => 'vm-test-version',
  verifySalesHistoryPageVersionAfterRead: async () => {},
  classifySalesHistoryPendingAudits: () => 'vm-test-status',
  projectPendingSalesAuditForAdmin: (items) => ({ items }),
  verifyPendingSalesAuditReviewSnapshot: () => {},
});
