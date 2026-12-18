// v4 — intake_draft lifecycle: deterministic interruption → Resume Product Add →
// apply banner present (the pre-fix failure) → zero-write apply → save →
// intake_draft consumed server-side. Run from the repo root.
const fs = require('node:fs'), path = require('node:path');
const lib = require(path.join(__dirname, '..', 'lib.cjs'));

const DESC = fs.readFileSync(path.join(__dirname, '..', 'desc-maintenance.txt'), 'utf8').trim();
const out = { steps: [] };

(async () => {
  // ---- Phase A: intake + approve with the deterministic interruption armed ----
  {
    const { browser, page, log } = await lib.open({ allowAI: true });
    let armed = false, aborted = 0, markerPassed = false;
    await page.route(/functions\/(staffEntityWrite|estimatorProjectWrite)/, async (r) => {
      let body = {}; try { body = r.request().postDataJSON() || {}; } catch {}
      const raw = r.request().postData() || '';
      if (!armed && raw.includes('builder_blank_product_insert')) {
        armed = true; markerPassed = true;
        return r.fallback(); // the recovery marker lands — then everything after it dies
      }
      if (armed) { aborted++; return r.abort(); }
      return r.fallback();
    });
    try {
      await page.getByRole('button', { name: /Describe the job/ }).first().click();
      await page.waitForTimeout(1500);
      const dlg = page.getByRole('dialog').last();
      await dlg.locator('textarea').first().fill(DESC);
      await dlg.getByRole('button', { name: 'Analyze job' }).click();
      await dlg.getByRole('button', { name: 'Draft product plan' }).waitFor({ timeout: 150000 });
      await dlg.getByRole('button', { name: 'Draft product plan' }).click();
      await dlg.getByText('Proposed products').waitFor({ timeout: 150000 });
      await page.waitForTimeout(2000);
      const approve = dlg.getByRole('button', { name: 'Approve and open builder' });
      out.steps.push('plan ready, approve count ' + (await approve.count()));
      await approve.first().click();
      // wait until the marker write has passed and at least one write has died
      for (let i = 0; i < 60 && !(markerPassed && aborted > 0); i++) await page.waitForTimeout(500);
      out.steps.push(`interruption: markerPassed=${markerPassed} abortedWrites=${aborted}`);
      out.markerPassed = markerPassed; out.abortedWrites = aborted;
    } finally { await browser.close(); }
  }
  if (!out.markerPassed || !out.abortedWrites) {
    out.fail = 'interruption never engaged — the mutation may have completed or never started';
    return finish(out);
  }

  // ---- Phase B: fresh browser, resume, verify the draft survived ----
  {
    const { browser, page, log } = await lib.open();
    const dialogs = [];
    page.on('dialog', async (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 120)); await d.accept(); });
    try {
      const t0 = log.length;
      const resumeBtn = page.getByRole('button', { name: 'Resume Product Add' }).first();
      out.resumeVisible = (await resumeBtn.count()) > 0;
      if (!out.resumeVisible) { out.fail = 'Resume Product Add not visible after interruption'; return finish(out); }
      await resumeBtn.click();
      await page.getByRole('button', { name: 'Resume Product Add' }).waitFor({ state: 'detached', timeout: 120000 }).catch(() => { out.resumeStuck = true; });
      await page.waitForTimeout(6000);
      out.resumeWrites = lib.writes(log.slice(t0)).filter((c) => c.fn !== 'notificationAction').map((c) => c.fn + ':' + (c.op || '') + ':' + (c.entity || ''));

      // server-side: the completed line must carry intake_draft (write-pathway survival)
      const { get } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'readEst.mjs')).href);
      const est = await get('AllInOneEstimate', lib.EST);
      const line = (est.line_items || []).find((l) => l.intake_draft);
      out.intakeDraftOnLine = !!line;
      if (!line) { out.fail = 'no line carries intake_draft after resume — persistence pathway broken'; return finish(out); }
      out.draftKeys = Object.keys(line.intake_draft || {});
      out.productName = line.product_name || line.project_name;
      out.steps.push('line carries intake_draft, product ' + out.productName);

      // open the product builder by its server-known name
      const rows = await page.locator('tr,div').filter({ hasText: out.productName }).all();
      let opened = false;
      for (const r of rows) {
        const eb = r.getByRole('button', { name: 'Edit Product' });
        if (await eb.count()) { await eb.first().click(); opened = true; break; }
      }
      out.opened = opened;
      if (!opened) { out.fail = 'could not open the resumed product builder'; return finish(out); }
      await page.waitForTimeout(12000);
      const body = await page.locator('body').innerText();
      out.reviewVisible = body.includes('Apply as unsaved edits');
      if (!out.reviewVisible) {
        out.fail = 'REGRESSION: apply banner absent after resume — the exact pre-fix failure';
        return finish(out);
      }

      // apply — must be zero writes
      const t2 = log.length;
      await page.getByRole('button', { name: 'Apply as unsaved edits' }).click();
      await page.waitForTimeout(5000);
      out.applyWrites = lib.writes(log.slice(t2)).filter((c) => c.fn !== 'notificationAction').map((c) => c.fn + ':' + (c.op || '') + ':' + (c.entity || ''));

      // save the builder — the first successful save must consume intake_draft
      const frame = page.getByRole('button', { name: /Done .*back to estimate/ }).locator('xpath=..');
      const save = frame.getByRole('button', { name: 'Save', exact: true });
      out.saveEnabled = await save.isEnabled().catch(() => false);
      if (out.saveEnabled) {
        await save.click();
        await page.waitForTimeout(8000);
        const est2 = await get('AllInOneEstimate', lib.EST);
        const line2 = (est2.line_items || []).find((l) => l.line_id === line.line_id);
        out.intakeDraftAfterSave = line2 ? 'intake_draft' in line2 : 'line-missing';
        out.consumed = line2 && !('intake_draft' in line2);
      } else out.saveNote = 'save disabled — consumption unchecked';
      out.dialogs = dialogs;
      out.pass = out.reviewVisible && out.applyWrites.length === 0 && out.consumed === true;
    } finally { await browser.close(); }
  }
  finish(out);
})().catch((e) => { out.error = e.message; finish(out); process.exitCode = 1; });

function finish(out) {
  fs.writeFileSync(path.join(__dirname, 'pq-v4.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    pass: !!out.pass, fail: out.fail, markerPassed: out.markerPassed,
    resumeVisible: out.resumeVisible, intakeDraftOnLine: out.intakeDraftOnLine,
    reviewVisible: out.reviewVisible, applyWrites: (out.applyWrites || []).length,
    consumed: out.consumed,
  }));
  if (!out.pass) process.exitCode = 1;
}
