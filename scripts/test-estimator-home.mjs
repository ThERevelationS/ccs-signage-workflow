import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const bundle = async (rel, tmp) => {
  const out = resolve(here, tmp);
  buildSync({ entryPoints: [resolve(here, '..', rel)], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
  return import(pathToFileURL(out).href);
};

// ---- X1-08 nav restructure: every pre-change destination must survive ----
const { ESTIMATOR_TABS, ESTIMATOR_RIGHT_TABS } = await bundle('src/components/estimator/navConfig.js', '.tmp-home-nav.mjs');

const MODULE_KEYS = ['foundation', 'channel_letters', 'vinyl', 'cnc', 'laser', 'metal', 'brick_stone', 'maintenance', 'painting', 'custom_items'];
// Literal capture of every `to` the nav had before the X1-08 regroup.
const PRE_CHANGE_DESTINATIONS = [
  '/SalesHome', '/EstimatorQueues', '/NewAllInOneEstimate',
  '/EstimatorQueues?status=draft', '/EstimatorQueues?status=sent', '/EstimatorQueues?status=approved',
  '/EstimatorQueues?status=archived', '/EstimatorQueues?status=cancelled', '/EstimatorQueues?status=sync_issues',
  '/ProductQueues?queue=design', '/ProductQueues?queue=production', '/ProductQueues?queue=fulfillment',
  '/JobWorkspace', '/OpsReports', '/Reconciliation', '/Imports', '/CbMigration',
  '/EstimatorCustomers', '/CrmEvents', '/CustomerStatements', '/CommsFollowups',
  '/EstimatorCustomers?status=active', '/EstimatorCustomers?status=prospect', '/EstimatorCustomers?status=inactive',
  '/QuickPrice', '/Estimator', '/EstimatorProducts', '/EstimatorProducts?view=quick', '/EstimatorParts',
  ...MODULE_KEYS.map((k) => `/QuickPrice?module=${k}`),
  ...MODULE_KEYS.map((k) => `/EstimatorProducts?module=${k}`),
  '/EstimatorSettings', '/FoundationCatalog', '/FoundationSettings', '/PaintingSettings',
  '/CNCSettings', '/LaserSettings', '/MetalSettings', '/MaintenanceSettings', '/InstallationSettings',
  '/QuoteSettings', '/PricingAdmin', '/VinylInventory', '/VinylSettings', '/AdminSettings', '/UserSettings',
  '/EstimatorTools', '/WalkIn', '/MainWorkflow', '/SalesPipeline', '/FeatureReports',
];

const navDestinations = new Set();
for (const tab of [...ESTIMATOR_TABS, ...ESTIMATOR_RIGHT_TABS]) {
  if (tab?.to) navDestinations.add(tab.to);
  for (const item of tab?.items || []) if (item?.to) navDestinations.add(item.to);
}
const lost = PRE_CHANGE_DESTINATIONS.filter((to) => !navDestinations.has(to));
assert.deepEqual(lost, [], `nav destinations lost in X1-08 restructure: ${lost.join(', ')}`);

// ---- myWorkBuckets ----
const { myWorkBuckets, isMine, MY_WORK_CAP } = await bundle('src/components/estimator/home/myWorkModel.js', '.tmp-home-model.mjs');

const me = { email: 'Pat@Shop.com', name: 'Pat Smith' };
const today = '2026-02-10';
const row = (over = {}) => ({
  id: `e${Math.random().toString(36).slice(2, 8)}`,
  status: 'draft',
  salesperson_email: 'pat@shop.com',
  created_date: '2026-02-01',
  updated_date: '2026-02-02',
  ...over,
});

// isMine: email, entered-by, or display-name match — case-insensitive.
assert.equal(isMine(row({ salesperson_email: 'PAT@SHOP.COM' }), me), true);
assert.equal(isMine(row({ salesperson_email: 'x@y.z', entered_by_display: 'Pat Smith' }), me), true);
assert.equal(isMine(row({ salesperson_email: 'x@y.z', salesperson: 'pat smith' }), me), true);
assert.equal(isMine(row({ salesperson_email: 'x@y.z', salesperson: 'Sam', entered_by_display: 'Sam' }), me), false);

const rows = [
  row({ id: 'd1', status: '' }),                                    // draft (empty status)
  row({ id: 'd2', status: 'draft' }),                               // draft
  row({ id: 's1', status: 'sent', quote_issue_date: '2026-02-08', quote_valid_days: 5 }),  // awaiting + expiring (exp 02-13)
  row({ id: 's2', status: 'sent', quote_issue_date: '2026-01-01', quote_valid_days: 10 }), // awaiting + already expired
  row({ id: 's3', status: 'sent', quote_issue_date: '2026-02-10', quote_valid_days: 30 }), // awaiting only (exp 03-12)
  row({ id: 'f1', status: 'sent', follow_up_date: '2026-02-09' }),  // followup due
  row({ id: 'f2', status: 'draft', follow_up_date: '2026-02-10' }), // followup today
  row({ id: 'f3', status: 'sent', follow_up_date: '2026-03-01' }),  // future follow-up — excluded
  row({ id: 'f4', status: 'approved', follow_up_date: '2026-02-01' }), // terminal — excluded
  row({ id: 'a1', status: 'approved' }),                            // ready_to_convert
  row({ id: 'a2', status: 'approved', work_order_id: 'wo1' }),      // already converted — excluded
  row({ id: 'x1', status: 'sent', pipeline_sync_pending: true }),   // sync issue
  row({ id: 'del', status: 'draft', deleted: true }),               // deleted — excluded everywhere
  row({ id: 'oth', status: 'draft', salesperson_email: 'sam@shop.com', created_by: 'sam@shop.com', salesperson: 'Sam' }), // not mine
];

const mine = myWorkBuckets(rows, { me, today, mineOnly: true });
assert.equal(mine.drafts.count, 3, 'drafts count (incl. empty status, excl. deleted/other-owner)');
assert.equal(mine.awaiting.count, 6, 'awaiting = sent (s1,s2,s3,f1,f3,x1)');
assert.equal(mine.expiring.count, 2, 'expiring = sent expiring within 7d or already expired');
assert.deepEqual(mine.expiring.rows.map((r) => r.id), ['s2', 's1'], 'expiring sorted soonest-first');
assert.equal(mine.followups.count, 2, 'followups due <= today, non-terminal');
assert.deepEqual(mine.followups.rows.map((r) => r.id), ['f1', 'f2'], 'followups sorted by date asc');
assert.equal(mine.ready_to_convert.count, 2, 'approved w/o work_order_id (a1,f4)');
assert.equal(mine.sync_issues.count, 1);
assert.ok(!mine.drafts.rows.some((r) => r.id === 'del'), 'deleted excluded');
assert.ok(!mine.drafts.rows.some((r) => r.id === 'oth'), 'mineOnly filters other owners');

const everyone = myWorkBuckets(rows, { me, today, mineOnly: false });
assert.equal(everyone.drafts.count, 4, 'everyone includes other owners');

// Missing follow_up_date (pre-publish rows) tolerated.
const legacy = myWorkBuckets([row({ id: 'l1', status: 'sent' })], { me, today, mineOnly: true });
assert.equal(legacy.followups.count, 0);

// Cap at MY_WORK_CAP rows while count stays true.
const many = Array.from({ length: 12 }, (_, i) => row({ id: `m${i}`, status: 'draft' }));
const capped = myWorkBuckets(many, { me, today, mineOnly: true });
assert.equal(capped.drafts.count, 12);
assert.equal(capped.drafts.rows.length, MY_WORK_CAP);

console.log('PASS estimator home (nav superset + myWorkBuckets)');