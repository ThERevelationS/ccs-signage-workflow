// Vendor landscape probe — tests fetchability under the exact verifier contract
// (UA, 6s timeout, 1MB cap, html-only, manual redirects) against candidate
// sign-industry vendor pages. Read-only research; no production impact.
import { writeFileSync } from 'node:fs';

const UA = 'CCS-Signage-Estimator/1.0 price-verification';
const candidates = [
  // name, url — representative product/catalog pages with visible pricing
  ['tubelite', 'https://tubelite.com/product-category/sign-supplies/'],
  ['grimco', 'https://www.grimco.com/'],
  ['signwarehouse', 'https://www.signwarehouse.com/'],
  ['beacon-graphics', 'https://www.beacon-graphics.com/'],
  ['homedepot', 'https://www.homedepot.com/p/Quikrete-50-lb-Fast-Setting-Concrete-Mix-100450/100318521'],
  ['grainger', 'https://www.grainger.com/'],
  ['menards', 'https://www.menards.com/'],
  ['fastenal', 'https://www.fastenal.com/'],
  ['lowes', 'https://www.lowes.com/'],
  ['amazon-signsupply', 'https://www.amazon.com/'],
  ['uscutter', 'https://www.uscutter.com/'],
  ['heatpressnation', 'https://www.heatpressnation.com/'],
  ['signsupplyusa', 'https://www.signsupplyusa.com/'],
  ['dtsignsupply', 'https://www.dtsignsupply.com/'],
];

async function probe(name, url) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml;q=0.9', 'Accept-Language': 'en-US,en;q=0.8' },
      signal: AbortSignal.timeout(6000),
      redirect: 'manual',
    });
    const ct = (res.headers.get('content-type') || '').split(';')[0];
    const html = /html/.test(ct) ? (await res.text()).slice(0, 200000) : '';
    const priceCount = (html.match(/\$\s?\d+\.\d{2}/g) || []).length;
    const verdict = res.status !== 200 ? `http_${res.status}`
      : !/html/.test(ct) ? `non_html:${ct || 'missing'}`
      : priceCount === 0 ? 'html_no_visible_prices'
      : priceCount < 3 ? 'html_thin_pricing'
      : 'FETCHABLE';
    return { name, url, status: res.status, contentType: ct, priceTokens: priceCount, ms: Date.now() - started, verdict, htmlBytes: html.length };
  } catch (e) {
    return { name, url, verdict: /abort|timeout/i.test(String(e)) ? 'timeout' : `error:${String(e).slice(0, 60)}`, ms: Date.now() - started };
  }
}

const results = [];
for (const [name, url] of candidates) {
  const r = await probe(name, url);
  results.push(r);
  console.log(`${r.verdict.padEnd(24)} ${name.padEnd(18)} ${r.status || '-'} ${r.priceTokens ?? '-'} prices ${r.ms}ms`);
  await new Promise(r2 => setTimeout(r2, 500));
}
writeFileSync('.audit-work/vendor-landscape.json', JSON.stringify(results, null, 1));
