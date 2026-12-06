import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crawlSite, discoverSite, sourcePageIdentityVerdict } from './lib/office-research.mjs';

const troy = { name: 'Troy', type: 'village', county: 'Geauga County', state: 'OH' };
const wrong = '<title>City of Troy | Official Website</title><p>Serving customers from Miami County and Geauga County.</p>';
const right = '<title>Village of Troy | Official Website</title><p>Geauga County.</p>';
const branding = { brandingOnly: true };
assert.equal(sourcePageIdentityVerdict(wrong, troy), 'mismatch', 'explicit branding beats an incidental mention of our county');
assert.equal(sourcePageIdentityVerdict(wrong, { ...troy, type: 'township' }, branding), 'mismatch');
assert.notEqual(sourcePageIdentityVerdict(wrong, { ...troy, type: 'city', county: 'Miami County' }, branding), 'mismatch');
assert.notEqual(sourcePageIdentityVerdict(`${right}<p>Contact the City of Troy for permits.</p>`, troy, branding), 'mismatch');
assert.equal(sourcePageIdentityVerdict('<title>Permit forms</title><p>Contact the County Building Department.</p>', troy, branding), 'unclear');

const savedCwd = process.cwd();
const tmp = mkdtempSync(join(tmpdir(), 'permit-source-identity-'));
const fetch = globalThis.fetch;
const requested = [];
const html = (url, body) => ({ url, ok: true, headers: new Headers({ 'content-type': 'text/html' }), text: async () => body });
try {
  process.chdir(tmp);
  globalThis.fetch = async (url) => {
    requested.push(url);
    if (url === 'https://cached.example.org/') return html('https://wrong.example.gov/', wrong);
    if (url === 'https://intended.example.org/') return html(url, `${right}<a href="/building">Building permits</a>`);
    if (url === 'https://intended.example.org/building') return html('https://other.example.gov/building', '<title>Building Department</title>');
    if (url === 'https://hosted.example.org/') return html(url, `${right}<a href="/building">Building permits</a>`);
    if (url === 'https://hosted.example.org/building') return html(url, wrong);
    if (url === 'https://stored.example.org/') return html('https://wrong.example.gov/', wrong);
    return { ok: false };
  };
  assert.equal(await crawlSite('https://cached.example.org/', { identity: { ...troy, manual: true } }), null);
  assert.equal(requested.length, 1, 'wrong-brand redirect is rejected before sitemap or page discovery');
  const good = await crawlSite('https://intended.example.org/', { identity: troy, pageSleep: 0 });
  assert.deepEqual(good.pages.map((p) => p.url), ['https://intended.example.org/']);
  const hosted = await crawlSite('https://hosted.example.org/', { identity: troy, pageSleep: 0 });
  assert.deepEqual(hosted.pages.map((p) => p.url), ['https://hosted.example.org/']);
  const fallback = await discoverSite({
    ...troy,
    profile: { _manual_website_url: 'https://stored.example.org/' },
    findCountyProfile: () => ({ website_url: 'https://county.example.org/' }),
  });
  assert.equal(fallback.site, 'https://county.example.org/', 'contradicted stored URL cannot suppress the county fallback');
} finally {
  globalThis.fetch = fetch;
  process.chdir(savedCwd);
  rmSync(tmp, { recursive: true, force: true });
}
console.log('PASS research source identity');
