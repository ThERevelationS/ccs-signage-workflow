import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderFormSyncStatusRelevant } from '../src/components/orders/orderSyncWidgetRelevance.mjs';

assert.equal(orderFormSyncStatusRelevant(null), false);
assert.equal(orderFormSyncStatusRelevant({ status: 'running', progress_dataset: 'sales', current_step_label: 'Sales Pipeline → Smartsheet', results: [] }), false);
assert.equal(orderFormSyncStatusRelevant({ status: 'running', progress_dataset: 'orders', current_step_label: 'Order Form → Smartsheet', results: [] }), true);
assert.equal(orderFormSyncStatusRelevant({ status: 'running', current_step_label: 'Order Form → Smartsheet', results: [] }), true);
assert.equal(orderFormSyncStatusRelevant({ status: 'running', progress_dataset: 'sales', current_step_label: 'Sales Pipeline → Smartsheet', results: [{ dataset: 'orders', direction: 'pull' }] }), false);
assert.equal(orderFormSyncStatusRelevant({ status: 'needs_review', results: [{ dataset: 'orders', skipped: true }] }), true);
assert.equal(orderFormSyncStatusRelevant({ status: 'completed', results: [{ dataset: 'sales' }] }), false);
assert.equal(orderFormSyncStatusRelevant({ status: 'completed', results: [{ dataset: 'sales' }, { dataset: 'orders' }] }), true);
console.log('PASS Order Form sync widget ignores unrelated running Sales stages and shows Order results/stages only');

const widget = readFileSync('src/components/admin/SmartsheetSyncWidget.jsx', 'utf8').replace(/\r\n/g,"\n");
const details = readFileSync('src/components/admin/SmartsheetSyncResultDetails.jsx', 'utf8').replace(/\r\n/g,"\n");
assert.match(widget, /orderFormSyncStatusRelevant/);
assert.match(widget, /if \(compactOrderForm && !orderFormSyncStatusRelevant\(status\)\) return null/);
assert.match(widget, /staleSales/);
assert.match(widget, /recover_stale_sales_run/);
console.log('PASS Order-only relevance filter preserves concurrent shared Sales recovery logic');

assert.match(widget, /hasMissingOrderPermanentRows/);
assert.match(widget, /Order link needs review/);
assert.match(widget, />Link review<\/span>/);
// The display architecture decomposed: missing-link relevance now derives
// standalone via hasMissingOrderPermanentRows (driving the alert title/region)
// rather than a monolithic row-exclusion filter. Pin the same invariant in the
// new shape: the detection must not be gated on created/updated/errors counts,
// so a no-activity run with missing links still surfaces.
assert.match(widget, /hasMissingOrderPermanentRows = results\.some\(r =>\s*r\?\.dataset === 'orders' && Number\(r\?\.missing_permanent_row_links\) > 0\)/,
  'missing permanent row links must count as relevant on their own');
assert.match(widget, /Retry Sync cannot choose a replacement row/);
assert.match(widget, /Order Form diagnostics → Review links/);
assert.match(widget, /orderScheduledPullEnabled/);
assert.match(widget, /Order pull hourly · background push off · Save & Sync sends changes/);
assert.match(widget, /Automatic Order pull off · background push off · Save & Sync sends changes/);
// The legacy "Auto-syncs every N min" badge is gone — cadence honesty is now
// carried by the explicit per-dataset lines pinned above.
assert.match(details, /result\?\.dataset === 'orders'/);
assert.match(details, /missing_permanent_row_links/);
assert.match(details, /Base44 kept the Order data and original row link unchanged/);
assert.match(details, /Retry Sync will not relink to a lookalike replacement row/);
assert.match(details, /Ask an admin to open Order Form diagnostics → Review links/);
assert.match(details, /break-words font-mono/);
console.log('PASS Order widget explains missing permanent row links without suggesting automatic relink or duplicate creation');
