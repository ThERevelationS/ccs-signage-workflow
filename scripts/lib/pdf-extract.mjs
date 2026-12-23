// MP-3.1 — PDF text extraction (pdfjs-dist, worker-less Node mode).
// Permit PDFs carry the real answer: office names, fees, form titles,
// submission instructions. A scanned PDF yields no text → callers tag
// `pdf_no_text` instead of treating silence as absence of evidence.
//
// Memory note (2026-12-01): pdfjs text extraction allocates tens of MB of
// short-lived objects even when every document is destroyed. In a long-lived
// researcher those allocations fragment the V8 heap and raise its working set
// permanently. pdfText()/pdfPages() therefore isolate parsing in a short-lived
// child process; the researcher receives only the small extracted strings.
// pdfTextInProcess remains exported for the child itself and parity tests.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PDFJS_ROOT = path.dirname(require.resolve('pdfjs-dist/package.json'));
const factoryPath = (dir) => {
  const normalized = dir.replace(/\\/g, '/');
  return normalized.endsWith('/') ? normalized : normalized + '/';
};
const STANDARD_FONT_DATA_URL = factoryPath(path.join(PDFJS_ROOT, 'standard_fonts'));
const CMAP_URL = factoryPath(path.join(PDFJS_ROOT, 'cmaps'));
const CHILD_SCRIPT = fileURLToPath(new URL('./pdf-extract-child.mjs', import.meta.url));
const RESULT_PREFIX = 'PDFEXTRACT-RESULT ';

export const PDF_MAX_BYTES = 8_000_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fetch with the same hard cap the old implementation applied after download,
// but stop at the cap instead of pulling a 30MB ordinance into memory first.
export async function fetchPdfBytes(url, { timeout = 20000, maxBytes = PDF_MAX_BYTES } = {}) {
  // file: URLs are used by tests and the memory harness; fleet production URLs
  // are HTTP(S). Keeping local reads here means the isolated child owns those
  // bytes too rather than the long-lived parent.
  if (/^file:/i.test(String(url))) {
    const bytes = new Uint8Array(await readFile(fileURLToPath(url)));
    return bytes.length >= 100 && bytes.length <= maxBytes ? bytes : null;
  }
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': 'ccs-signage-office-research/1.0' },
  });
  if (!response.ok) return null;
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) {
    try { await response.body?.cancel(); } catch {}
    return null;
  }
  if (!response.body?.getReader) {
    const buf = new Uint8Array(await response.arrayBuffer());
    return buf.length >= 100 && buf.length <= maxBytes ? buf : null;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value?.byteLength) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch {}
      return null;
    }
    chunks.push(value);
  }
  if (total < 100) return null;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// Consume the text stream incrementally. This produces byte-for-byte the same
// joined string as `(await page.getTextContent()).items.map(i => i.str).join(' ')`
// after the caller's whitespace collapse, without retaining every rich text item.
async function streamedPageText(page, preserveLines) {
  const reader = page.streamTextContent().getReader();
  let firstItem = true;
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const item of value.items) {
      if (!firstItem) text += ' ';
      if (typeof item.str === 'string') text += item.str;
      if (preserveLines && item.hasEOL) text += '\n';
      firstItem = false;
    }
  }
  return text + '\n';
}

// bytes → joined text of the first `maxPages` pages. Returns { text, pages } or
// null on parse failure. The loading task is destroyed on every outcome; page
// cleanup releases page-level object caches as soon as each page is consumed.
export async function pdfTextInProcess(input, { maxPages = 4, preserveLines = false } = {}) {
  const data = typeof Buffer !== 'undefined' && Buffer.isBuffer(input)
    ? new Uint8Array(input) // pdfjs rejects Buffer even though it is a Uint8Array subclass
    : input instanceof Uint8Array ? input : new Uint8Array(input);
  if (data.length < 100 || data.length > PDF_MAX_BYTES) return null;
  // Deliberately dynamic: long-lived researchers import this module for the
  // child-isolated path and must not pay pdfjs's module/heap baseline in the
  // parent process. The short-lived child performs this import and parses.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = getDocument({
    data,
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
    // In Node there is no usable system FontFace path. This flag tells pdfjs not
    // to fetch the standard fonts it would only use for rendering; the bundled
    // paths below still cover Symbol/ZapfDingbats and CMaps. Fixture parity is
    // exact, and this avoids the former warning/allocation churn.
    useSystemFonts: true,
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    cMapUrl: CMAP_URL,
    cMapPacked: true,
    verbosity: 0, // errors only — TT/font warnings otherwise flood worker logs
  });
  try {
    const doc = await loadingTask.promise;
    const pages = doc.numPages;
    const n = Math.min(pages, maxPages);
    let text = '';
    for (let pageNumber = 1; pageNumber <= n; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      text += await streamedPageText(page, preserveLines);
      page.cleanup();
    }
    return { text: text.replace(preserveLines ? /[^\S\n]+/g : /\s+/g, ' ').trim(), pages };
  } catch {
    return null;
  } finally {
    try { await loadingTask.destroy(); } catch {}
  }
}

// Direct in-process url fetch+parse. Exported for the child process and tests;
// long-lived fleet workers should call pdfText/pdfPages instead.
export async function pdfTextInProcessFromUrl(url, { maxPages = 4, timeout = 20000, preserveLines = false } = {}) {
  try {
    const bytes = await fetchPdfBytes(url, { timeout });
    if (!bytes) return null;
    return await pdfTextInProcess(bytes, { maxPages, preserveLines });
  } catch {
    return null;
  }
}

function parseChildResults(stdout, count) {
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith(RESULT_PREFIX));
  if (!line) return null;
  try {
    const parsed = JSON.parse(line.slice(RESULT_PREFIX.length));
    if (!Array.isArray(parsed?.results) || parsed.results.length !== count) return null;
    return parsed.results.map((r) => (r?.text ? { text: r.text, pages: r.pages } : null));
  } catch {
    return null;
  }
}

async function pdfTextBatchChild(urls, { maxPages = 4, timeout = 20000, sleepMs = 0, preserveLines = false } = {}) {
  if (!urls.length) return [];
  return await new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let finished = false;
    let timer = null;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    let child;
    try {
      child = spawn(process.execPath, ['--expose-gc', CHILD_SCRIPT], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch {
      finish(null);
      return;
    }
    child.on('error', () => finish(null));
    child.stdout.on('data', (d) => {
      if (stdout.length < 12_000_000) stdout += d;
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < 256_000) stderr += d;
    });
    child.on('close', (code) => {
      if (code !== 0) { finish(null); return; }
      finish(parseChildResults(stdout, urls.length));
    });
    // Fetch timeouts are per PDF. Add parse headroom plus the inter-PDF pacing;
    // a hung parser is killed rather than taking the researcher down with it.
    const budgetMs = urls.length * (timeout + sleepMs + 10_000) + 15_000;
    timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish(null);
    }, budgetMs);
    try {
      child.stdin.end(JSON.stringify({ jobs: urls.map((url, index) => ({ index, url })), maxPages, timeout, sleepMs, preserveLines }));
    } catch {
      try { child.kill(); } catch {}
      finish(null);
    }
  });
}

// Public batch entry used by researchers. The child owns all pdfjs allocations;
// if it crashes or is killed, the parent survives and the failed PDFs simply
// produce no evidence (the same outward result as an unparseable PDF).
export async function pdfTextBatch(urls, options = {}) {
  if (process.env.PDF_EXTRACT_INPROCESS === '1') {
    const out = [];
    for (const url of urls) out.push(await pdfTextInProcessFromUrl(url, options));
    return out;
  }
  const got = await pdfTextBatchChild(urls, options);
  return got || urls.map(() => null);
}

// url → joined text of the first `maxPages` pages (permit forms are 1-3p).
// Returns { text, pages } or null on fetch/parse failure.
export async function pdfText(url, options = {}) {
  return (await pdfTextBatch([url], options))[0] || null;
}

// Batch: pdfEvidence() entries → pseudo-pages for extract(). Caps work per
// crawl — PDFs are heavy and most value lands in the first few.
export async function pdfPages(pdfs, { max = 3, sleepMs = 400 } = {}) {
  const selected = (pdfs || []).slice(0, max);
  if (!selected.length) return [];
  const parsed = await pdfTextBatch(selected.map((p) => p.url), { sleepMs });
  const out = [];
  for (let i = 0; i < selected.length; i++) {
    const got = parsed[i];
    if (got?.text && got.text.length > 80) {
      out.push({ url: selected[i].url, text: got.text, mailto: [], tel: [] });
    }
  }
  return out;
}
