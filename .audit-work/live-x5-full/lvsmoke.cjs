// POST-PUBLISH PRODUCTION SMOKE: the 2026-12-19 publish activated 43+ commits
// of function-side changes. Read-only navigation pass over the core estimator
// surfaces capturing console/page errors, failed requests and 429/5xx rates.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = { pages: {}, totals: { errors: 0, failedRequests: 0, r429: 0, r5xx: 0 } };
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  const errors = [];
  const failed = [];
  const statusCounts = {};
  page.on('pageerror', e => { errors.push(String(e.message || e).slice(0, 180)); });
  page.on('response', (res) => {
    const s = res.status();
    if (s >= 400) {
      const key = s;
      statusCounts[key] = (statusCounts[key] || 0) + 1;
      if (s === 429) out.totals.r429++;
      if (s >= 500) { out.totals.r5xx++; failed.push(`${s} ${res.url().slice(0, 120)}`); }
    }
  });
  page.on('requestfailed', (req) => {
    const u = req.url();
    if (u.includes('analytics') || u.includes('sentry')) return;
    failed.push(`fail ${u.slice(0, 120)} ${req.failure()?.errorText || ''}`);
  });
  const visit = async (name, nav) => {
    const before = errors.length;
    try {
      await nav();
      out.pages[name] = { ok: true, newErrors: errors.length - before };
    } catch (e) {
      out.pages[name] = { ok: false, fatal: e.message.slice(0, 160), newErrors: errors.length - before };
    }
  };
  // start at the estimate detail the harness already navigated to (lib.open)
  await visit('estimateDetail-foundation', async () => {
    await page.waitForSelector('text=Products & Parts', { timeout: 20000 });
    await page.waitForTimeout(4000);
  });
  await lib.shot(page, 'lvsmoke-detail');
  // estimates list
  await visit('estimates-list', async () => {
    await page.goto('https://ccshub.app/Estimates', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(7000);
  });
  await lib.shot(page, 'lvsmoke-estimates');
  // estimator home/queues
  await visit('estimator-queues', async () => {
    await page.goto('https://ccshub.app/EstimatorQueues', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(7000);
  });
  await lib.shot(page, 'lvsmoke-queues');
  // back to the test estimate — reload exercises the reconciliation path again
  await visit('estimateDetail-reload', async () => {
    await page.goto('https://ccshub.app/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('text=Products & Parts', { timeout: 20000 });
    await page.waitForTimeout(4000);
  });
  out.totals.errors = errors.length;
  out.totals.failedRequests = failed.length;
  out.statusCounts = statusCounts;
  out.errorSample = errors.slice(0, 8);
  out.failedSample = failed.slice(0, 8);
  fs.writeFileSync('.audit-work/live-x5-full/lvsmoke-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
