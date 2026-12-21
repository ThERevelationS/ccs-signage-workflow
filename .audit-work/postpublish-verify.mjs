import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
// loadError fix check: nonsense estimate must render error panel not infinite skeleton
await page.goto(`${BASE}/EstimateDetail?id=000000000000000000000000`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(12000);
const body = await page.evaluate(() => document.body.innerText);
const hasRetry = await page.getByRole('button', { name: /retry/i }).count() > 0;
const stuckSkeleton = /Loading estimate/.test(body) && !hasRetry;
console.log('loadError panel present:', /couldn|could not|failed|went wrong|unable/i.test(body) || hasRetry);
console.log('retry button:', hasRetry);
console.log('infinite skeleton regression:', stuckSkeleton);
// happy path still fine
await page.goto(`${BASE}/EstimateDetail?id=6b1915b53b1155b450cda9d0`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(14000);
const happy = await page.evaluate(() => document.body.innerText.slice(0, 300));
console.log('EST-00017 loads:', /ZZ X4-05|Sign Shop/.test(happy));
await browser.close();
