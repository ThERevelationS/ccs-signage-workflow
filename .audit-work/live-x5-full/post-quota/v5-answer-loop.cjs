// v5 — adapter-question answer loop: a height-less maintenance description must
// block the adapter AND surface the blocking question as an answerable input
// (product-label-prefixed). Answering it and revising should converge the draft
// to approvable. Run from the repo root.
const fs = require('node:fs'), path = require('node:path');
const lib = require(path.join(__dirname, '..', 'lib.cjs'));

const DESC = fs.readFileSync(path.join(__dirname, 'desc-maintenance-noheight.txt'), 'utf8').trim();
const out = {};

(async () => {
  const { browser, page, log } = await lib.open({ allowAI: true });
  try {
    await page.getByRole('button', { name: /Describe the job/ }).first().click();
    await page.waitForTimeout(1500);
    const dlg = page.getByRole('dialog').last();
    await dlg.locator('textarea').first().fill(DESC);
    await dlg.getByRole('button', { name: 'Analyze job' }).click();
    await dlg.getByRole('button', { name: 'Draft product plan' }).waitFor({ timeout: 150000 });
    await dlg.getByRole('button', { name: 'Draft product plan' }).click();
    await dlg.getByText('Proposed products').waitFor({ timeout: 150000 });
    await page.waitForTimeout(2500);

    const approve = dlg.getByRole('button', { name: 'Approve and open builder' });
    out.initialApproveCount = await approve.count();
    out.initiallyDisabled = out.initialApproveCount ? await approve.first().isDisabled() : null;

    // The feature: the adapter's blocking question renders as an answerable input.
    const heightLabel = dlg.locator('label', { hasText: /working height/i }).first();
    out.blockingQuestionVisible = (await heightLabel.count()) > 0;
    if (out.blockingQuestionVisible) {
      out.questionText = (await heightLabel.innerText()).split('\n')[0].slice(0, 200);
      out.hasProductPrefix = /^.{3,80}: Service item 1:/.test(out.questionText) || /:.*working height/i.test(out.questionText);
    }
    // sanity: the adapter really is blocking (issues visible)
    const dt = await dlg.innerText();
    out.needsReviewShown = /Needs review before adding/.test(dt);
    fs.writeFileSync(path.join(__dirname, 'pq-v5-plan.txt'), dt);

    if (!out.blockingQuestionVisible) {
      out.fail = 'blocking question not rendered as an input — feature regression (or the model asked its own height question and the adapter never blocked)';
      out.modelAskedHeight = /working height/i.test(dt);
      return finish(out);
    }
    if (!out.initiallyDisabled) out.warnApproveNotBlocked = 'approve was not disabled despite the missing height';

    // Answer and revise.
    await heightLabel.locator('textarea').fill('10 feet');
    const revise = dlg.getByRole('button', { name: 'Revise plan with answers' });
    out.reviseEnabled = await revise.isEnabled().catch(() => false);
    await revise.click();
    // synchronize on the replan round trip itself: wait for a NEW job_plan call
    // in the request log, then for the products UI to settle.
    const plansBefore = log.filter((c) => c.fn === 'estimatorDesignAction' && c.action === 'job_plan').length;
    let replanned = false;
    for (let i = 0; i < 90 && !replanned; i++) {
      await page.waitForTimeout(1000);
      const calls = log.filter((c) => c.fn === 'estimatorDesignAction' && c.action === 'job_plan').length;
      if (calls > plansBefore) replanned = true;
    }
    out.replanCallSeen = replanned;
    await page.waitForTimeout(8000);
    // the dialog rebuilds products — give adapters a moment
    await page.waitForTimeout(4000);
    const approve2 = dlg.getByRole('button', { name: 'Approve and open builder' });
    out.afterApproveCount = await approve2.count();
    out.convergedApprovable = out.afterApproveCount ? !(await approve2.first().isDisabled()) : false;
    const dt2 = await dlg.innerText();
    out.stillBlockedOnHeight = /working height/i.test((dt2.match(/Needs review before adding[\s\S]{0,500}/) || [''])[0]);
    fs.writeFileSync(path.join(__dirname, 'pq-v5-replan.txt'), dt2);
    out.aiCalls = log.filter((c) => c.fn === 'estimatorDesignAction').map((c) => c.action);
    out.pass = out.blockingQuestionVisible && out.convergedApprovable && !out.stillBlockedOnHeight;
    if (!out.convergedApprovable) out.note = 'model did not merge the answer — convergence is model-dependent; the wiring itself is proven by the question rendering';
  } finally { await browser.close(); }
  finish(out);
})().catch((e) => { out.error = e.message; finish(out); process.exitCode = 1; });

function finish(out) {
  fs.writeFileSync(path.join(__dirname, 'pq-v5.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    pass: !!out.pass, fail: out.fail,
    blockingQuestionVisible: out.blockingQuestionVisible,
    hasProductPrefix: out.hasProductPrefix,
    initiallyDisabled: out.initiallyDisabled,
    convergedApprovable: out.convergedApprovable,
    stillBlockedOnHeight: out.stillBlockedOnHeight,
  }));
  if (!out.pass) process.exitCode = 1;
}
