#!/usr/bin/env node
// Short-lived PDF extraction worker. The parent sends a small JSON job bundle
// on stdin; this process owns every pdfjs allocation and exits, returning only
// extracted text. Keeping that heap fragmentation out of long-lived research
// workers is the point of this file.
import { pdfTextInProcessFromUrl } from './pdf-extract.mjs';

const RESULT_PREFIX = 'PDFEXTRACT-RESULT ';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;

let payload = null;
try { payload = JSON.parse(input || '{}'); } catch {}
const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
const maxPages = Number.isInteger(payload?.maxPages) ? payload.maxPages : 4;
const timeout = Number.isFinite(payload?.timeout) ? payload.timeout : 20000;
const sleepMs = Number.isFinite(payload?.sleepMs) ? payload.sleepMs : 0;

const results = [];
for (const job of jobs) {
  let got = null;
  try {
    got = await pdfTextInProcessFromUrl(job.url, { maxPages, timeout, preserveLines: payload.preserveLines === true });
  } catch {
    got = null;
  }
  results[job.index ?? results.length] = got ? { text: got.text, pages: got.pages } : null;
  if (typeof globalThis.gc === 'function') {
    globalThis.gc();
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (sleepMs > 0) await sleep(sleepMs);
}

process.stdout.write(`${RESULT_PREFIX}${JSON.stringify({ results })}\n`);
