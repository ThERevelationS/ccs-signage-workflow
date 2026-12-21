// X5-03 credit-free live UI validation: custom-items price-evidence round trip on EST-00017.
// Drive: deep-link editor -> edit/add ZZ line -> Check price evidence -> unit bag ->
// Search inventory -> confirm cards -> Use this price -> save -> reopen -> verify persistence.
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const EST = '6b1915b53b1155b450cda9d0';
const PROJECT = '6b1ffe837116ecf5a1a13ca1'; // custom_items on EST-00017
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 1100 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 100)));
const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 240)); };
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(`${BASE}/EstimateDetail?id=${EST}&open=${PROJECT}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('text=Check price evidence', { timeout: 40000 }).catch(() => {});
await page.waitForTimeout(3000);
step('editor', { evidencePanels: await page.locator('text=Check price evidence').count() });
writeFileSync('.audit-work/x503-ui-probe-progress.json', JSON.stringify(out, null, 1));
await page.screenshot({ path: '.audit-work/x503-ui-1-editor.png', fullPage: false });
await browser.close();
