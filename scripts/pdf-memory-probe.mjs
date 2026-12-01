#!/usr/bin/env node
// pdf-memory-probe.mjs — measure pdfjs text-extraction memory behavior without
// touching live government sites. The parent mode spawns a child parser and
// externally samples its Windows working set/private bytes while the child
// reports process.memoryUsage() after every parse.
//
// Examples:
//   node scripts/pdf-memory-probe.mjs --mode current --out .audit-work/perf/pdfmem-current.json
//   node scripts/pdf-memory-probe.mjs --mode system-fonts --pdfjs node_modules/pdfjs-dist/legacy/build/pdf.mjs
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const option = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
};
const hasFlag = (name) => args.includes(name);
const num = (name, fallback) => {
  const value = Number(option(name, fallback));
  if (!Number.isFinite(value)) throw new Error(`${name} must be numeric`);
  return value;
};

const DEFAULT_FIXTURES = [
  'docs/official-evidence/ohio-electrical-discovery-2026-10-06/provider/plan-review-routing-2020.pdf',
  'docs/official-evidence/ohio-miami-crosby-2026-10-07/crosby-zoning-application.pdf',
  'docs/official-evidence/ohio-electrical-discovery-2026-10-06/currentness-review/building-permit-application-fillable-form.pdf',
  'docs/official-evidence/cincinnati-2026-10-05/sign-handout.pdf',
  'docs/official-evidence/ohio-reading-2026-10-08/minutes-07-21-26.pdf',
  'docs/official-evidence/ohio-harrison-symmes-townships-2026-10-07/symmes-zoning-code.pdf',
  'docs/official-evidence/ohio-northbend-whitewater-2026-10-07/northbend-linked-zoning-code.pdf',
];

// Named configurations. `current` intentionally mirrors scripts/lib/pdf-extract.mjs
// as it existed before the memory work: no bundled font/cmap paths, no page
// cleanup, and document destruction only on the successful path.
const MODES = {
  current: { fontUrls: false, useSystemFonts: false, pageCleanup: false, docCleanup: false, destroy: true },
  'no-destroy': { fontUrls: false, useSystemFonts: false, pageCleanup: false, docCleanup: false, destroy: false },
  'page-cleanup': { fontUrls: false, useSystemFonts: false, pageCleanup: true, docCleanup: false, destroy: true },
  'doc-cleanup': { fontUrls: false, useSystemFonts: false, pageCleanup: false, docCleanup: true, destroy: true },
  fonts: { fontUrls: true, useSystemFonts: false, pageCleanup: true, docCleanup: false, destroy: true },
  'fonts-doc-cleanup': { fontUrls: true, useSystemFonts: false, pageCleanup: true, docCleanup: true, destroy: true },
  'system-fonts': { fontUrls: true, useSystemFonts: true, pageCleanup: true, docCleanup: false, destroy: true },
  'system-fonts-doc-cleanup': { fontUrls: true, useSystemFonts: true, pageCleanup: true, docCleanup: true, destroy: true },
  stream: { fontUrls: false, useSystemFonts: false, pageCleanup: true, docCleanup: false, destroy: true, streamText: true },
  'stream-system-fonts': { fontUrls: true, useSystemFonts: true, pageCleanup: true, docCleanup: false, destroy: true, streamText: true },
  'open-only': { fontUrls: true, useSystemFonts: true, pageCleanup: false, docCleanup: false, destroy: true, openOnly: true },
  'alloc-only': { fontUrls: true, useSystemFonts: true, pageCleanup: false, docCleanup: false, destroy: true, allocOnly: true },
  isolated: { isolated: true },
};

const MB = 1048576;
const memory = () => {
  const m = process.memoryUsage();
  return {
    rss_mb: m.rss / MB,
    heap_total_mb: m.heapTotal / MB,
    heap_used_mb: m.heapUsed / MB,
    external_mb: m.external / MB,
    array_buffers_mb: m.arrayBuffers / MB,
  };
};
const roundMemory = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v.toFixed(3))]));
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const gc = async () => {
  if (typeof globalThis.gc !== 'function') return;
  globalThis.gc();
  await new Promise((resolve) => setImmediate(resolve));
  globalThis.gc();
};

function fixtureList() {
  const explicit = option('--fixture');
  const files = explicit ? [explicit] : DEFAULT_FIXTURES;
  for (const file of files) {
    if (!existsSync(file)) throw new Error(`Missing PDF fixture: ${file}`);
  }
  return files;
}

function trailingSeparator(file) {
  // pdfjs validates factory URLs with a forward slash (even in Node on
  // Windows), while Node fs accepts forward-slash Windows paths just fine.
  const normalized = file.replace(/\\/g, '/');
  return normalized.endsWith('/') ? normalized : normalized + '/';
}

const require = createRequire(import.meta.url);
function resolvePdfModule(specifier) {
  if ((specifier.endsWith('.mjs') || specifier.endsWith('.js')) && existsSync(specifier)) return path.resolve(specifier);
  return require.resolve(specifier);
}

function resourcePathsSafe(pdfModulePath) {
  const pdfModuleUrl = pathToFileURL(pdfModulePath).href;
  const fontDir = path.dirname(fileURLToPath(new URL('../../standard_fonts/x', pdfModuleUrl)));
  const cmapDir = path.dirname(fileURLToPath(new URL('../../cmaps/x', pdfModuleUrl)));
  return {
    standardFontDataUrl: trailingSeparator(fontDir),
    cMapUrl: trailingSeparator(cmapDir),
  };
}

async function runChild() {
  const modeName = option('--mode', 'current');
  const mode = MODES[modeName];
  if (!mode) throw new Error(`Unknown --mode ${modeName}; expected one of ${Object.keys(MODES).join(', ')}`);
  const pdfModule = option('--pdfjs', 'pdfjs-dist/legacy/build/pdf.mjs');
  const pdfModulePath = resolvePdfModule(pdfModule);
  const pdfModuleUrl = pathToFileURL(pdfModulePath).href;
  const { getDocument } = await import(pdfModuleUrl);
  const resources = resourcePathsSafe(pdfModulePath);
  const fixtures = fixtureList();
  const rounds = num('--rounds', '8');
  const maxPages = num('--max-pages', '4');
  const doGc = !hasFlag('--no-gc');
  const emitLine = (obj) => console.log(`MEMPROBE ${JSON.stringify({ at: Date.now(), ...obj })}`);
  const { pdfText: isolatedPdfText } = mode.isolated ? await import('./lib/pdf-extract.mjs') : { pdfText: null };

  async function parseFixture(file) {
    if (mode.isolated) {
      const got = await isolatedPdfText(pathToFileURL(path.resolve(file)).href);
      return got ? { text: got.text, pages: got.pages, error: null } : { text: '', pages: 0, error: 'isolated-null' };
    }
    const input = new Uint8Array(readFileSync(file));
    if (mode.allocOnly) return { text: '', pages: 0, error: null };
    const params = {
      data: input,
      isEvalSupported: false,
      useWorkerFetch: false,
      disableFontFace: true,
      useSystemFonts: mode.useSystemFonts,
    };
    if (mode.fontUrls) {
      params.standardFontDataUrl = resources.standardFontDataUrl;
      params.cMapUrl = resources.cMapUrl;
      params.cMapPacked = true;
    }
    const loadingTask = getDocument(params);
    let doc = null;
    let text = '';
    let error = null;
    try {
      doc = await loadingTask.promise;
      const n = mode.openOnly ? 0 : Math.min(doc.numPages, maxPages);
      for (let pageNumber = 1; pageNumber <= n; pageNumber++) {
        const page = await doc.getPage(pageNumber);
        if (mode.streamText) {
          const reader = page.streamTextContent().getReader();
          let firstItem = true;
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            for (const item of value.items) {
              if (!firstItem) text += ' ';
              if (typeof item.str === 'string') text += item.str;
              firstItem = false;
            }
          }
          text += '\n';
        } else {
          const content = await page.getTextContent();
          text += content.items.map((item) => item.str).join(' ') + '\n';
        }
        if (mode.pageCleanup) page.cleanup();
      }
      text = text.replace(/\s+/g, ' ').trim();
      const pages = doc.numPages;
      if (mode.docCleanup) await doc.cleanup();
      if (mode.destroy) await loadingTask.destroy();
      return { text, pages, error: null };
    } catch (e) {
      error = String(e?.message || e);
      // Correct production behavior must destroy in finally. The `current` mode
      // deliberately preserves the old lossy path only when failures occur.
      if (modeName !== 'current' && mode.destroy) {
        try { await loadingTask.destroy(); } catch {}
      } else if (modeName === 'current' && doc && mode.destroy) {
        // Current production destroys successful documents only. If an error
        // arrived after document creation, the old code dropped the reference.
      }
      return { text: '', pages: 0, error };
    }
  }

  emitLine({ type: 'start', mode: modeName, pid: process.pid, fixtures: fixtures.map((f) => ({ file: f, bytes: readFileSync(f).length })), pdfModule });

  // Warm the module/fake-worker path once so steady-state growth is not confused
  // with one-time pdfjs initialization. Warm-up output is not part of the rounds.
  await parseFixture(fixtures[0]);
  if (doGc) await gc();
  const baseline = memory();
  emitLine({ type: 'baseline', memory: roundMemory(baseline) });

  const results = new Map();
  let ordinal = 0;
  for (let round = 0; round < rounds; round++) {
    for (const file of fixtures) {
      ordinal++;
      const before = memory();
      const parsed = await parseFixture(file);
      const afterParse = memory();
      if (doGc) await gc();
      const afterGc = memory();
      const key = `${file}|${parsed.pages}`;
      const prior = results.get(key);
      const hash = sha256(parsed.text);
      if (prior && prior.hash !== hash) {
        emitLine({ type: 'text-instability', file, first: prior.hash, now: hash });
      }
      results.set(key, { hash, chars: parsed.text.length, pages: parsed.pages, error: parsed.error });
      emitLine({
        type: 'sample', ordinal, round, file, chars: parsed.text.length, pages: parsed.pages, error: parsed.error,
        before: roundMemory(before), after_parse: roundMemory(afterParse), after_gc: roundMemory(afterGc),
        delta_baseline_gc_mb: roundMemory(Object.fromEntries(Object.entries(afterGc).map(([k, v]) => [k, v - baseline[k]]))),
      });
    }
  }
  if (doGc) await gc();
  emitLine({ type: 'done', memory: roundMemory(memory()), results: Object.fromEntries(results) });
  // Give the parent sampler time to observe the final post-GC working set while
  // this exact process is still alive.
  await new Promise((resolve) => setTimeout(resolve, 900));
}

function sampleProcessExternally(pid) {
  const script = [
    `$target=${pid}`,
    'while ($true) {',
    '  $p = Get-Process -Id $target -ErrorAction SilentlyContinue',
    '  if (-not $p) { break }',
    '  Write-Output "$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()),$($p.WorkingSet64),$($p.PrivateMemorySize64)"',
    '  Start-Sleep -Milliseconds 50',
    '}',
  ].join('; ');
  return spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { stdio: ['ignore', 'pipe', 'pipe'] });
}

async function runParent() {
  const outFile = option('--out');
  const forwarded = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') { i++; continue; }
    if (args[i] === '--child') continue;
    forwarded.push(args[i]);
  }
  const childArgs = ['--expose-gc', process.argv[1], '--child', ...forwarded];
  const child = spawn(process.execPath, childArgs, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  const sampler = sampleProcessExternally(child.pid);
  let samplerOut = '', samplerErr = '', stdout = '', stderr = '';
  sampler.stdout.on('data', (d) => { samplerOut += d; });
  sampler.stderr.on('data', (d) => { samplerErr += d; });
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  const exit = await new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  await new Promise((resolve) => sampler.on('close', resolve));

  const events = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.startsWith('MEMPROBE ')) continue;
    try { events.push(JSON.parse(line.slice(9))); } catch {}
  }
  const external = samplerOut.trim().split(/\r?\n/).filter(Boolean).map((line) => {
    const [at, workingSet, privateBytes] = line.split(',').map(Number);
    return { at, working_set_bytes: workingSet, private_bytes: privateBytes, working_set_mb: workingSet / MB, private_mb: privateBytes / MB };
  });
  const samples = events.filter((e) => e.type === 'sample');
  const first = samples[0]?.before || null;
  const lastGc = samples.at(-1)?.after_gc || null;
  const doneEvent = events.find((e) => e.type === 'done');
  // The child intentionally lingers after `done`; samples during process teardown
  // can show Windows trimming the working set and must not be mistaken for memory
  // reclaimed by pdfjs cleanup. Measure end state at the done event instead.
  const preDoneExternal = external.filter((s) => !doneEvent?.at || s.at <= doneEvent.at + 25);
  const externalForStats = preDoneExternal.length ? preDoneExternal : external;
  const peakExternal = externalForStats.reduce((m, s) => Math.max(m, s.working_set_mb), 0);
  const endExternal = externalForStats.at(-1) || null;
  const startExternal = externalForStats[0] || null;
  const report = {
    schema_version: 1,
    mode: option('--mode', 'current'),
    pdfjs: option('--pdfjs', 'pdfjs-dist/legacy/build/pdf.mjs'),
    started_at: new Date().toISOString(),
    child_exit: exit,
    events,
    external_samples: external,
    summary: {
      parses: samples.length,
      parse_errors: samples.filter((s) => s.error).length,
      child_first_before: first,
      child_last_after_gc: lastGc,
      child_gc_growth_mb: first && lastGc ? roundMemory(Object.fromEntries(Object.entries(lastGc).map(([k, v]) => [k, v - first[k]]))) : null,
      external_start_working_set_mb: startExternal?.working_set_mb || 0,
      external_end_working_set_mb: endExternal?.working_set_mb || 0,
      external_peak_working_set_mb: peakExternal,
      external_end_private_mb: endExternal?.private_mb || 0,
      external_peak_private_mb: externalForStats.reduce((m, s) => Math.max(m, s.private_mb), 0),
      warning_lines: `${stdout}\n${stderr}`.split(/\r?\n/).filter((line) => line.startsWith('Warning:')).length,
      stdout_bytes: stdout.length,
      stderr_bytes: stderr.length,
      sampler_error: samplerErr.trim() || null,
    },
  };
  const text = `${JSON.stringify(report, null, 2)}\n`;
  if (outFile) {
    mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    writeFileSync(outFile, text);
    console.log(`[pdf-memory-probe] wrote ${outFile}: parses=${report.summary.parses} peakWS=${peakExternal.toFixed(1)}MB endWS=${report.summary.external_end_working_set_mb.toFixed(1)}MB warnings=${report.summary.warning_lines}`);
  } else {
    console.log(text);
  }
  if (exit.code) process.exitCode = exit.code;
}

if (hasFlag('--child')) await runChild();
else await runParent();
