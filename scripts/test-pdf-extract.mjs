import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  PDF_MAX_BYTES,
  fetchPdfBytes,
  pdfPages,
  pdfTextBatch,
  pdfTextInProcess,
} from './lib/pdf-extract.mjs';

const FIXTURES = [
  {
    path: 'docs/official-evidence/cincinnati-2026-10-05/sign-handout.pdf',
    pages: 3,
    chars: 4980,
    sha256: '174f905615562b9491de775dd08b05eba261b348c17174a4e000259f27dbaa44',
  },
  {
    path: 'docs/official-evidence/ohio-electrical-discovery-2026-10-06/currentness-review/building-permit-application-fillable-form.pdf',
    pages: 2,
    chars: 4780,
    sha256: '9676d3717c6e01e1b1d72935be44d9fa7da5fadc826a51cba7c9a0b37152c5ea',
  },
];

const sha = (s) => createHash('sha256').update(s).digest('hex');

async function serveFixtures(t, extra = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://fixture.test');
    if (extra[url.pathname]) return extra[url.pathname](req, res);
    const index = Number(url.pathname.match(/^\/pdf\/(\d+)/)?.[1]);
    const fixture = FIXTURES[index];
    if (!fixture) { res.writeHead(404); res.end(); return; }
    const bytes = readFileSync(fixture.path);
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': bytes.length });
    res.end(bytes);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('in-process pdf extraction keeps the exact fixture text and page counts', async () => {
  const warnings = [];
  const originalLog = console.log;
  console.log = (...args) => warnings.push(args.join(' '));
  try {
    for (const fixture of FIXTURES) {
      const got = await pdfTextInProcess(readFileSync(fixture.path));
      assert.ok(got, fixture.path);
      assert.equal(got.pages, fixture.pages);
      assert.equal(got.text.length, fixture.chars);
      assert.equal(sha(got.text), fixture.sha256);
    }
  } finally { console.log = originalLog; }
  assert.deepEqual(warnings.filter((line) => line.startsWith('Warning: fetchStandardFontData')), []);
});

test('child-isolated batch extraction returns byte-identical text to direct extraction', async (t) => {
  const base = await serveFixtures(t);
  const urls = FIXTURES.map((_, i) => `${base}/pdf/${i}`);
  const direct = [];
  for (const fixture of FIXTURES) direct.push(await pdfTextInProcess(readFileSync(fixture.path)));
  const isolated = await pdfTextBatch(urls, { sleepMs: 0 });
  assert.equal(isolated.length, urls.length);
  for (let i = 0; i < urls.length; i++) {
    assert.ok(isolated[i], urls[i]);
    assert.equal(isolated[i].text, direct[i].text);
    assert.equal(isolated[i].pages, direct[i].pages);
    assert.equal(sha(isolated[i].text), FIXTURES[i].sha256);
  }
  const pages = await pdfPages(urls.map((url) => ({ url })), { sleepMs: 0 });
  assert.deepEqual(pages.map((p) => p.text), isolated.filter(Boolean).map((p) => p.text));
});

test('oversize PDF responses are rejected before accumulating the full body', async (t) => {
  let readRequests = 0;
  const base = await serveFixtures(t, {
    '/huge.pdf': (req, res) => {
      readRequests++;
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF_MAX_BYTES + 1 });
      // The client must reject from the declared length. If it does continue,
      // this trickle would otherwise keep the test alive; close immediately.
      res.end();
    },
  });
  assert.equal(await fetchPdfBytes(`${base}/huge.pdf`), null);
  assert.equal(readRequests, 1);
  assert.equal(await pdfTextInProcess(new Uint8Array(99)), null);
});
