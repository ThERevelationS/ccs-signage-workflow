import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
async function act(payload) {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const pend = await act({ action: 'list_pending' });
console.log('pending count now:', (pend.body?.requests || []).length);
const mine = await act({ action: 'list_mine' });
const rows = mine.body?.requests || [];
const ui = rows.find(r => (r.proposed?.name || '').includes('ZZ X7 UI Validation'));
console.log('server: ui request found:', !!ui, '| status:', ui?.status, '| note:', (ui?.decision_note || '').slice(0, 60));

// requester-facing render check
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(`${BASE}/EstimatorParts`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
await page.getByRole('button', { name: 'My requests' }).click();
await page.waitForTimeout(4000);
const mineText = await page.locator('[role="dialog"]').textContent().catch(() => '');
console.log('mine: part visible:', mineText.includes('ZZ X7 UI Validation Bracket'));
console.log('mine: Rejected status visible:', /Rejected/.test(mineText));
console.log('mine: rejection reason visible:', mineText.includes('rejected through the real admin review modal'));
await page.screenshot({ path: '.audit-work/x7ui-09-mine-rejected.png' });
writeFileSync('.audit-work/x7-ui-final.json', JSON.stringify({ server: { status: ui?.status, note: ui?.decision_note, id: ui?.id }, render: { rejected: /Rejected/.test(mineText) } }, null, 1));
await browser.close();
