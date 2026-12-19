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

console.log(`builder-cas-baseline passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
