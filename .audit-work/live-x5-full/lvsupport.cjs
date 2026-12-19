// Live smoke v2: deployed support-derivation readout in the production editor.
// Writes ALLOWED on the ZZ probe — the full editor state machine needs the
// real persistence path (blocking saves deadlocks `blocked` and start() no-ops).
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
(async () => {
  const { browser, page, log } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  const dump = async (name) => {
    fs.writeFileSync(`.audit-work/live-x5-full/lvs-${name}.html`, await page.content());
    await lib.shot(page, `lvs-${name}`);
  };
  try {
    await page.getByPlaceholder('Search products...').fill('test — Concrete');
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    // dismiss any conflict toast/dialog that could intercept clicks
    const conflictText = page.getByText(/field conflict/i);
    if (await conflictText.count()) {
      out.conflictSeen = true;
      // click elsewhere-first; look for a dismiss/close on the toast
      const close = page.locator('[role="status"] button, .fixed button:has-text("×")').first();
      if (await close.count()) await close.click().catch(() => {});
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
    }
    const addBtn = page.getByRole('button', { name: /Add Foundation Item/ });
    const startBtn = page.getByRole('button', { name: 'Start Proposal' });
    if (!(await startBtn.count()) && (await addBtn.count())) {
      await addBtn.first().click();
      await page.waitForTimeout(1500);
    }
    out.startButtons = await startBtn.count();
    if (!out.startButtons) { out.fail = 'no Start Proposal'; return finish(out); }
    // fill dims — input inside the same label element
    const fillLabeled = async (label, value) => {
      const lab = page.locator('label', { hasText: new RegExp(label, 'i') }).first();
      if (!(await lab.count())) return false;
      const input = lab.locator('input,textarea').first();
      if (!(await input.count())) return false;
      await input.fill(String(value));
      return true;
    };
    out.fillLength = await fillLabeled('Length', 48);
    out.fillWidth = await fillLabeled('Width', 48);
    out.fillDepth = await fillLabeled('Depth', 24);
    await page.waitForTimeout(700);
    // the derivation model is gated on item.include_rebar — enable it first
    const rebarBox = page.getByRole('checkbox', { name: 'Rebar' }).first();
    out.rebarBoxFound = (await rebarBox.count()) > 0;
    if (out.rebarBoxFound && !(await rebarBox.isChecked().catch(() => false))) {
      await rebarBox.check({ timeout: 5000 }).catch(async () => { await rebarBox.click({ force: true }).catch(() => {}); });
    }
    out.rebarChecked = await rebarBox.isChecked().catch(() => null);
    await page.waitForTimeout(900);
    // start the proposal — trial click reveals intercepts in the error
    // wait for autosave/busy to settle before clicking — the panel's guard
    // silently no-ops clicks while blocked (saving), so race the idle state.
    for (let i = 0; i < 20; i++) {
      const saving = await page.getByText(/Saving/).count();
      if (!saving) break;
      await page.waitForTimeout(700);
    }
    const sb = startBtn.first();
    out.startDisabled = await sb.isDisabled().catch(() => null);
    await dump('pre-start');
    // click-verify-retry: guard can silently swallow clicks during busy windows
    const barLab = page.locator('label', { hasText: /Bar diameter/i }).first();
    out.draftVisible = false;
    for (let attempt = 1; attempt <= 4 && !out.draftVisible; attempt++) {
      try {
        await sb.click({ timeout: 5000 });
      } catch (e) {
        out.startClickError = (out.startClickError || '') + e.message.slice(0, 150);
      }
      await page.waitForTimeout(2200);
      out.draftVisible = (await barLab.count()) > 0;
      out['attempt' + attempt] = out.draftVisible;
      if (!out.draftVisible && attempt < 4) await page.waitForTimeout(1500);
    }
    await dump('post-start');
    if (!out.draftVisible) {
      const bt = await page.locator('body').innerText();
      const ri = bt.indexOf('Reinforcement proposal');
      out.panelText = bt.slice(ri, ri + 500).replace(/\s+/g, ' ');
      out.fail = 'draft editor did not open';
      return finish(out);
    }
    out.fillBar = await fillLabeled('Bar diameter', 0.5);
    out.fillCoverTop = await fillLabeled('Cover top', 3);
    out.fillCoverBottom = await fillLabeled('Cover bottom', 3);
    out.fillCoverSide = await fillLabeled('Cover side', 2);
    await page.waitForTimeout(500);
    const matBtn = page.getByRole('button', { name: /Top mat/ });
    out.matBtnEnabled = await matBtn.isEnabled().catch(() => false);
    if (out.matBtnEnabled) {
      await matBtn.click();
      await page.waitForTimeout(500);
      out.fillMatX = await fillLabeled('Max spacing X', 18);
      out.fillMatZ = await fillLabeled('Max spacing Z', 18);
    }
    const supSel = page.locator('select[aria-label="Supports"]').first();
    out.supportsSelectVisible = (await supSel.count()) > 0;
    if (out.supportsSelectVisible) {
      await supSel.selectOption('auto');
      await page.waitForTimeout(400);
      out.fillSpacing = await fillLabeled('Max support spacing', 36);
      await page.waitForTimeout(900);
    }
    await dump('supports');
    const readout = page.locator('[data-testid="support-derivation-summary"]').first();
    out.readoutVisible = (await readout.count()) > 0;
    if (out.readoutVisible) out.readoutText = (await readout.innerText()).slice(0, 300);
    out.pageErrors = errors.slice(0, 5);
    out.pass = !!(out.readoutVisible && /Derives \d+ support/.test(out.readoutText || '') && !errors.length);
  } finally { await browser.close(); }
  finish(out);
})().catch(e => { out.error = e.message; finish(out); process.exitCode = 1; });
function finish(out) {
  fs.writeFileSync('.audit-work/live-x5-full/lvs.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  if (!out.pass) process.exitCode = 1;
}
