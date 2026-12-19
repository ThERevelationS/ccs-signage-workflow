// SCHEMA PERSISTENCE PROOF: post-publish verification that the entity schema
// now accepts total_sign_cost / total_support_cost server-side. Repeats the
// proven authoring flow (pole + sign @ $250) and intercepts the wire:
// 1. every estimatorProjectWrite response (what the server stored/returned)
// 2. the fresh staffDataRead of FoundationProject on reopen — if the fields
//    appear in the server-side record, the strip is gone.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const SIGN_COST = 250;
const out = { signCost: SIGN_COST, writeEvidence: [], readEvidence: [] };
const finish = (browser, o) => {
  fs.writeFileSync('.audit-work/live-x5-full/lvschema-out.json', JSON.stringify(o, null, 2));
  return browser.close();
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch);
const grabRow = (text, label) => {
  const re = new RegExp('\\n' + escapeRe(label) + '\\s*\\n\\s*(\\$[0-9,.]+)', 'i');
  const m = text.match(re);
  return m ? m[1] : null;
};
const openEditor = async (page) => {
  await page.getByPlaceholder('Search products...').fill('Concrete');
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Edit Product' }).first().click();
  await page.waitForTimeout(12000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
};
// dig any objects that look like FoundationProject records out of a response body
const digProjects = (body, sink, tag) => {
  const seen = new Set();
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 7) return;
    if (Array.isArray(node)) { for (const v of node) walk(v, depth + 1); return; }
    const looks = Array.isArray(node.items) || Array.isArray(node.poles) || Array.isArray(node.walls);
    if (looks && typeof node.id === 'string' && !seen.has(node.id)) {
      seen.add(node.id);
      sink.push({
        tag,
        id: node.id.slice(0, 10),
        has_sign_field: Object.prototype.hasOwnProperty.call(node, 'total_sign_cost'),
        total_sign_cost: node.total_sign_cost,
        has_support_field: Object.prototype.hasOwnProperty.call(node, 'total_support_cost'),
        total_support_cost: node.total_support_cost,
        grand_total: node.grand_total,
      });
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, depth + 1);
  };
  walk(body, 0);
};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  page.on('response', async (res) => {
    const url = res.url();
    const isWrite = url.includes('estimatorProjectWrite');
    const isRead = url.includes('staffDataRead');
    if (!isWrite && !isRead) return;
    try {
      const body = await res.json().catch(() => null);
      if (!body) return;
      digProjects(body, isWrite ? out.writeEvidence : out.readEvidence, isWrite ? 'write' : 'read');
    } catch {}
  });
  try {
    await openEditor(page);
    await page.getByRole('tab', { name: /Walls & Poles/ }).first().click();
    await page.waitForTimeout(1500);
    out.preexistingPoles = await page.locator('button[aria-label*="Remove pole" i]').count();
    if (out.preexistingPoles === 0) {
      await page.locator('button:has-text("Pole"):not([role="tab"])').first().click();
      await page.waitForTimeout(1500);
    }
    const addSign = page.locator('button:has-text("+ Sign")').first();
    const costInput = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    if ((await costInput.count()) === 0 && (await addSign.count()) > 0) {
      await addSign.click();
      await page.waitForTimeout(1200);
    }
    const ci = page.locator('input[aria-label*="sign 1 unit cost" i]').first();
    if (!(await ci.count())) { out.fail = 'no cost input'; return finish(browser, out); }
    const cur = await ci.inputValue().catch(() => '');
    if (Number(cur) !== SIGN_COST) {
      await ci.fill(String(SIGN_COST));
      await ci.blur();
      await page.waitForTimeout(1000);
    } else {
      // same value won't dirty — nudge through a different value first
      await ci.fill('249');
      await ci.blur();
      await page.waitForTimeout(600);
      await ci.fill(String(SIGN_COST));
      await ci.blur();
      await page.waitForTimeout(800);
    }
    const saveBtn = page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::button[normalize-space(text())="Save"]').first();
    out.moduleSaveEnabled = (await saveBtn.count()) ? await saveBtn.isEnabled().catch(() => null) : null;
    if (!out.moduleSaveEnabled) { out.fail = 'module save not enabled'; await lib.shot(page, 'lvs-nosave'); return finish(browser, out); }
    await saveBtn.click();
    let savedOk = false;
    for (let i = 0; i < 25; i++) {
      const t = await page.locator('xpath=//span[normalize-space(text())="Auto-save"]/following-sibling::span[1]').innerText().catch(() => '');
      if (/All changes saved/i.test(t)) { savedOk = true; break; }
      await page.waitForTimeout(800);
    }
    out.savedIndicator = savedOk;
    await page.waitForTimeout(2000);
    // reopen fresh — the server read on load is the persistence evidence
    await page.getByRole('button', { name: /Done — back to estimate|Done - back to estimate/ }).first().click().catch(() => {});
    await page.waitForTimeout(4000);
    if ((await page.getByRole('button', { name: 'Edit Product' }).count()) === 0) {
      const back = page.locator('button:has-text("Back")').first();
      if (await back.count()) { await back.click(); await page.waitForTimeout(4000); }
    }
    await openEditor(page);
    await page.getByRole('tab', { name: /Cost Summary/ }).first().click();
    await page.waitForTimeout(2000);
    const reopened = await page.locator('body').innerText();
    out.reopened = {
      signs: grabRow(reopened, 'Signs'),
      poles: grabRow(reopened, 'Poles'),
      total: grabRow(reopened, 'Total'),
    };
    // verdicts
    const readWithField = out.readEvidence.filter(e => e.has_sign_field);
    const writeWithField = out.writeEvidence.filter(e => e.has_sign_field);
    out.verdict = {
      saveAcknowledged: savedOk,
      schemaAcceptsField_onWrite: writeWithField.length > 0,
      schemaAcceptsField_onRead: readWithField.length > 0,
      signValueExact: readWithField.some(e => Number(e.total_sign_cost) === SIGN_COST) || writeWithField.some(e => Number(e.total_sign_cost) === SIGN_COST),
      evidenceCounts: { writes: out.writeEvidence.length, reads: out.readEvidence.length, readWithField: readWithField.length },
    };
    out.errors = errors.slice(0, 5);
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvs-fatal').catch(() => {});
  }
  await finish(browser, out);
})();
