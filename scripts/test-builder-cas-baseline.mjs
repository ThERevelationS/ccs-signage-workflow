// scripts/test-builder-cas-baseline.mjs
// Red-green contract for the estimate-CAS baseline alignment defect found by
// live verification 2026-12-19: ensureEstimateBuilderProductsOnce crashed the
// ENTIRE EstimateDetail load with "Builder estimate line synchronization is
// missing the loaded baseline for total_cost" — the strict reconciliation
// write can never succeed because the baseline covers only line_items while
// nextFields spreads in estimatePricingFields (total_cost/quote_total).
// replaceEstimateFieldsIfUnchanged throws by design when a nextFields key
// lacks a baseline entry, so ANY drift turned the recovery path into a
// load-killing crash instead of a reconcile.
//
// Layer 1: source-level invariant — every replace*IfUnchanged call in the
//   builder write chain must build its baseline over the SAME key set as its
//   nextFields (the keys may be built once into a shared variable).
// Layer 2: behavioral — an aligned baseline lets the CAS write succeed;
//   the estimatePersistence primitives themselves are exercised through a
//   mocked entity to prove the fixed construction round-trips.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import esbuild from 'esbuild';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import os from 'node:os';

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const asyncOk = async (name, fn) => {
  try { await fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ─── layer 1: the source-level invariant ────────────────────────────────────
ok('CB1 every builderService estimate-CAS call aligns baseline keys with nextFields keys', () => {
  const src = fs.readFileSync('src/components/estimator/builder/builderService.js', 'utf8');
  // balanced-brace extraction of each call's argument object
  const calls = [];
  const re = /replaceEstimateFieldsIfUnchanged\(\{/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 0, end = m.index + 'replaceEstimateFieldsIfUnchanged('.length;
    const start = end;
    for (let i = start; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    }
    calls.push(src.slice(start, end));
  }
  assert.ok(calls.length >= 5, `expected at least 5 CAS call sites, found ${calls.length}`);
  for (const [i, call] of calls.entries()) {
    // extract the baseline argument: text inside expectedEstimateFields( ... )
    const bm = call.match(/expectedEstimateFields\(([\s\S]*?)\)\s*,/);
    assert.ok(bm, `call ${i + 1} baseline construction found`);
    const baselineText = bm[1];
    // extract the nextFields value text up to the label key or end of the call object
    const nm = call.match(/nextFields:\s*([\s\S]*?)(?:,\s*label|\}\s*\)$|\}$)/);
    const nextText = nm ? nm[1].trim() : '';
    const nextHasPricing = /estimatePricingFields/.test(nextText);
    const baseHasPricing = /estimatePricingFields/.test(baselineText);
    // shared-variable form: nextFields is a bare identifier the baseline also derives from
    const bareIdent = /^[A-Za-z_$][\w$]*$/.test(nextText);
    const sharedVar = bareIdent && baselineText.includes(nextText);
    // literal-spread aligned form: the baseline literal itself spreads estimatePricingFields
    if (nextHasPricing) {
      assert.ok(
        baseHasPricing || sharedVar,
        `call ${i + 1}: nextFields spreads estimatePricingFields but the baseline does not cover those keys — ` +
        `the write is guaranteed to throw "missing the loaded baseline" and crash its caller. ` +
        `baseline: ${baselineText.trim().slice(0, 90)} | next: ${nextText.slice(0, 90)}`,
      );
    }
  }
});

// ─── layer 2: behavioral round-trip of the aligned construction ─────────────
const run = async () => {
  const entry = path.resolve('src/components/estimator/estimatePersistence.js');
  const bundled = await esbuild.build({
    entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', write: false,
    define: { 'import.meta.env': '{}' }, logLevel: 'silent',
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'est-cas-'));
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {} });
  const outfile = path.join(dir, 'estp.mjs');
  fs.writeFileSync(outfile, bundled.outputFiles[0].text);
  const mod = await import(pathToFileURL(outfile).href);
  const { expectedEstimateFields, replaceEstimateFieldsIfUnchanged } = mod;

  await asyncOk('CB2 the aligned construction round-trips — baseline covers every nextFields key', async () => {
    const estimate = {
      id: 'est1', updated_date: 'v1',
      line_items: [{ line_id: 'l1', module_key: 'foundation' }],
      total_cost: 100, quote_total: 150,
    };
    const lineItems = [{ line_id: 'l1', module_key: 'foundation', total_snapshot: 324.52 }];
    // the FIXED construction: nextFields first, baseline over the same keys
    const nextFields = { line_items: lineItems, total_cost: 324.52, quote_total: 486.78 };
    const expected = expectedEstimateFields(estimate, nextFields);
    for (const key of Object.keys(nextFields)) {
      assert.ok(Object.prototype.hasOwnProperty.call(expected, key), `baseline carries ${key}`);
    }
    assert.equal(expected.total_cost, 100, 'baseline captures the pre-write value');
    // drive the CAS write through a mock entity — it must not throw the baseline error
    const written = [];
    let store = { ...estimate };
    const entity = {
      get: async () => ({ ...store }),
      updateMany: async (query, patch) => {
        written.push({ query, patch });
        store = { ...store, ...patch.$set, updated_date: 'v2' };
        return { updated: 1 };
      },
    };
    const result = await replaceEstimateFieldsIfUnchanged({
      entity, estimateId: 'est1',
      expectedFields: expected, nextFields,
      label: 'test synchronization',
    });
    assert.ok(result, 'the write completes');
    assert.equal(written.length, 1, 'exactly one CAS write');
    assert.deepEqual(written[0].patch.$set.line_items, lineItems);
    assert.equal(written[0].patch.$set.total_cost, 324.52);
  });

  await asyncOk('CB3 the BROKEN construction really does throw — pinning what the defect did', async () => {
    const estimate = { id: 'est1', updated_date: 'v1', line_items: [], total_cost: 100 };
    const nextFields = { line_items: [], total_cost: 200 };
    // the defect shape: baseline over line_items only
    const broken = expectedEstimateFields(estimate, { line_items: nextFields.line_items });
    const entity = { get: async () => ({ ...estimate }), updateMany: async () => ({}) };
    await assert.rejects(
      replaceEstimateFieldsIfUnchanged({
        entity, estimateId: 'est1', expectedFields: broken, nextFields, label: 'test synchronization',
      }),
      /missing the loaded baseline for total_cost/,
      'the exact production error reproduces — the guard works as designed; the caller was wrong',
    );
  });
};
await run();

// ─── layer 3: the invariant generalized repo-wide ───────────────────────────
// The builderService defect survived inception because nothing pinned the
// alignment class. Every replaceEstimateFieldsIfUnchanged call anywhere in
// src/ must build its baseline over the SAME key set as nextFields:
//   - nextFields as a bare identifier: the baseline construction must mention
//     that identifier (shared-variable pattern, trivially aligned)
//   - nextFields as an object literal: every top-level key (incl. spread
//     sources) must appear in the baseline's own key set
const splitTopLevel = (text) => {
  const parts = [];
  let depth = 0, cur = '', str = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (str) {
      cur += ch;
      if (ch === str && text[i - 1] !== '\\') str = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { str = ch; cur += ch; continue; }
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    if (ch === '}' || ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
};
const extractBalanced = (src, openIdx, openCh, closeCh) => {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === openCh) depth++;
    else if (src[i] === closeCh) { depth--; if (depth === 0) return { text: src.slice(openIdx, i + 1), end: i + 1 }; }
  }
  return null;
};
const literalKeys = (objLiteralText) => {
  const inner = objLiteralText.trim().replace(/^\{/, '').replace(/\}$/, '');
  const keys = new Set();
  for (const part of splitTopLevel(inner)) {
    const t = part.trim();
    if (!t) continue;
    const spread = t.match(/^\.{3}\s*([\w$]+)/);
    if (spread) { keys.add('...' + spread[1]); continue; }
    const kv = t.match(/^["']?([\w$]+)["']?\s*:/);
    if (kv) { keys.add(kv[1]); continue; }
    const shorthand = t.match(/^([\w$]+)$/);
    if (shorthand) keys.add(shorthand[1]);
  }
  return keys;
};
const extractKwargValue = (callText, key) => {
  // explicit `key: value` form
  const idx = callText.indexOf(key + ':');
  if (idx >= 0) {
    let i = idx + key.length + 1;
    while (i < callText.length && /\s/.test(callText[i])) i++;
    if (callText[i] === '{') return extractBalanced(callText, i, '{', '}')?.text ?? null;
    const m = callText.slice(i).match(/^[\w$]+/);
    return m ? m[0] : null;
  }
  // shorthand form `nextFields,` / `nextFields}` — the value is the identifier itself
  const shorthand = new RegExp(`[{,]\\s*${key}\\s*[,}]`).test(callText);
  if (shorthand) return key;
  return null;
};
// the full argument list text of the first expectedEstimateFields(...) in the call
const extractBaselineArgs = (callText) => {
  const calleeIdx = callText.indexOf('expectedEstimateFields(');
  if (calleeIdx < 0) return null;
  const ext = extractBalanced(callText, calleeIdx + 'expectedEstimateFields'.length, '(', ')');
  return ext ? ext.text.slice(1, -1) : null;
};
const casInvariantScan = (file) => {
  const src = fs.readFileSync(file, 'utf8');
  const findings = [];
  const re = /replaceEstimateFieldsIfUnchanged\(\{/g;
  let m;
  while ((m = re.exec(src))) {
    // skip the function DEFINITION (destructured params), not a call site
    const before = src.slice(Math.max(0, m.index - 60), m.index);
    if (/function\s+$/.test(before) || /export\s+(async\s+)?function\s*$/.test(before)) continue;
    const openIdx = m.index + 'replaceEstimateFieldsIfUnchanged('.length;
    const ext = extractBalanced(src, openIdx, '{', '}');
    if (!ext) continue;
    const callText = ext.text;
    const nextRaw = extractKwargValue(callText, 'nextFields');
    const expRaw = extractKwargValue(callText, 'expectedFields');
    if (!nextRaw || !expRaw) { findings.push({ ok: false, why: 'unparseable call shape', at: m.index }); continue; }
    const baselineArgs = extractBaselineArgs(callText);
    if (/^[\w$]+$/.test(nextRaw)) {
      // bare-identifier nextFields: aligned iff the baseline derives from it
      findings.push((baselineArgs && splitTopLevel(baselineArgs).some((a) => a.trim() === nextRaw)) || (expRaw.includes && expRaw.includes(nextRaw))
        ? { ok: true, shape: 'shared-var' }
        : { ok: false, why: `nextFields ${nextRaw} not in baseline construction`, at: m.index });
      continue;
    }
    if (!nextRaw.startsWith('{')) { findings.push({ ok: false, why: `nextFields shape unrecognized: ${nextRaw.slice(0, 40)}`, at: m.index }); continue; }
    // literal nextFields: the baseline's second argument must cover the keys
    if (!baselineArgs) { findings.push({ ok: false, why: 'no expectedEstimateFields in baseline', at: m.index }); continue; }
    const args = splitTopLevel(baselineArgs);
    const baselineSpec = (args[1] || '').trim();
    if (!baselineSpec.startsWith('{')) {
      // second arg is a variable/expression — aligned iff identical to nextFields text
      findings.push(baselineSpec === nextRaw.trim()
        ? { ok: true, shape: 'same-expr' }
        : { ok: false, why: `baseline spec not a literal nor identical: ${baselineSpec.slice(0, 50)}`, at: m.index });
      continue;
    }
    const baseKeys = literalKeys(baselineSpec);
    const nextKeys = literalKeys(nextRaw);
    const missing = [...nextKeys].filter((k) => !baseKeys.has(k));
    findings.push(missing.length === 0
      ? { ok: true, shape: 'literal-aligned' }
      : { ok: false, why: `nextFields keys missing from baseline: ${missing.join(', ')}`, at: m.index });
  }
  return findings;
};
ok('CB4 every replaceEstimateFieldsIfUnchanged call in src/ is baseline-aligned', () => {
  const consumers = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!entry.name.startsWith('.') && entry.name !== 'node_modules') walk(p); continue; }
      if (!/\.(js|jsx|ts|tsx)$/.test(entry.name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      if (text.includes('replaceEstimateFieldsIfUnchanged({')) consumers.push(p);
    }
  };
  walk('src');
  assert.ok(consumers.length >= 5, `expected at least 5 consumer files, found ${consumers.length}`);
  const failures = [];
  let scanned = 0;
  for (const file of consumers) {
    for (const f of casInvariantScan(file)) {
      scanned += 1;
      if (!f.ok) failures.push(`${file} @${f.at}: ${f.why}`);
    }
  }
  assert.ok(scanned >= 8, `expected at least 8 call sites scanned, found ${scanned}`);
  assert.deepEqual(failures, [], `misaligned CAS call sites:\n${failures.join('\n')}`);
});

console.log(`builder-cas-baseline passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
