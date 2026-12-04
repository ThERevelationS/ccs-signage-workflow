#!/usr/bin/env node
// Unit tests for the measured-throughput probe (E2-05). The critical property:
// per-unit rates must be invariant under fleet resizes — the exact failure the
// controller's `throughput: {}` comment describes.
import { createThroughputState, reduceThroughputEvent, measureThroughput, pruneThroughputState } from './lib/throughput-probe.mjs';

let failures = 0;
function check(label, cond, extra = '') {
  if (cond) console.log(`  ok — ${label}`);
  else { failures++; console.log(`  FAIL — ${label} ${extra}`); }
}
const HOUR = 3600 * 1000;
const MIN = 60 * 1000;

// helper: a research worker active the whole window, completing every `everyMs`
function feedResearcher(state, name, startT, endT, everyMs) {
  for (let t = startT; t <= endT; t += everyMs) {
    reduceThroughputEvent(state, { t, worker: name, stage: 'office_res_step', ok: true });
    reduceThroughputEvent(state, { t, worker: name, stage: 'office_res_done', ok: true });
  }
  // presence at the end boundary so the span covers the full window
  reduceThroughputEvent(state, { t: endT, worker: name, stage: 'office_res_step', ok: true });
}

const now = 1_800_000_000_000;
const winStart = now - 2 * HOUR;
const DEFAULTS = { research: 12, extract: 30, audit: 30 };

// 1. one researcher completing every 5 min for the full window → measured ≈ 12/hr
{
  const st = createThroughputState();
  feedResearcher(st, 'local-res-0', winStart, now, 5 * MIN);
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  const r = m.research;
  check('full-window researcher measures near 12/hr', r.measured > 10 && r.measured < 13.5, `got ${r.measured}`);
  check('full trust at 2 unit-hours (weight 1)', r.weight === 1, `got ${r.weight}`);
}

// 2. THE resize invariance test: 8 researchers in hour 1, then 2 in hour 2 —
// per-unit rate must still be ≈12/hr (a fleet-wide measurement would read 3-4×).
{
  const st = createThroughputState();
  const mid = winStart + HOUR;
  for (let i = 0; i < 8; i++) feedResearcher(st, `local-res-${i}`, winStart, mid, 5 * MIN);
  for (let i = 8; i < 10; i++) feedResearcher(st, `local-res-${i}`, mid, now, 5 * MIN);
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('resize-invariant per-unit rate ≈12/hr', m.research.measured > 10 && m.research.measured < 13.5, `got ${m.research.measured}`);
}

// 3. sparse observation blends toward the default instead of trusting noise
{
  const st = createThroughputState();
  // one outcome, ~instantaneous presence → nominal 5min span → measured ≈ 12/hr
  reduceThroughputEvent(st, { t: now - 1000, worker: 'local-res-0', stage: 'office_res_done', ok: true });
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('sparse observation weight is tiny', m.research.weight < 0.1, `got ${m.research.weight}`);
  check('sparse blended rate stays near default', Math.abs(m.research.rate - 12) < 2, `got ${m.research.rate}`);
}

// 4. insane measurement clamps to 4× default
{
  const st = createThroughputState();
  feedResearcher(st, 'local-res-0', winStart, now, 20 * 1000); // 180/hr — 15× default
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('runaway measurement clamps to 4× default', m.research.rate === 48, `got ${m.research.rate}`);
}

// 5. extract lane: batch outputs attributed per session-ordinal
{
  const st = createThroughputState();
  for (let t = winStart; t <= now; t += 10 * MIN) {
    reduceThroughputEvent(st, { t, worker: 'devin-llm', stage: 'devin_batch_done', ok: true, detail: 's1 extract sid=abc-def in=20k end_turn — 5/5 outputs' });
  }
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  // 13 batches × 5 outputs over ~2h of one session ≈ 32.5/hr
  check('extract lane measures outputs per session-hour', m.extract.measured > 25 && m.extract.measured < 40, `got ${m.extract.measured}`);
  check('audit lane untouched by extract batches', !m.audit.measured, `got ${m.audit.measured}`);
}

// 6. audit lane parses independently
{
  const st = createThroughputState();
  for (let t = winStart; t <= now; t += 15 * MIN) {
    reduceThroughputEvent(st, { t, worker: 'devin-llm', stage: 'devin_batch_done', ok: true, detail: 's2 audit sid=ter-puma in=18k end_turn — 8/8 outputs' });
  }
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('audit lane measures outputs per session-hour', m.audit.measured > 25 && m.audit.measured < 40, `got ${m.audit.measured}`);
}

// 7. pruning drops units inactive beyond the window
{
  const st = createThroughputState();
  reduceThroughputEvent(st, { t: now - 3 * HOUR, worker: 'local-res-0', stage: 'office_res_done', ok: true });
  reduceThroughputEvent(st, { t: now - 1000, worker: 'local-res-1', stage: 'office_res_done', ok: true });
  pruneThroughputState(st, now);
  check('prune drops stale units', !st.lanes.research.units['local-res-0'] && !!st.lanes.research.units['local-res-1']);
}

// 8. empty state → null rates, no crash
{
  const st = createThroughputState();
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('empty state → null rate', m.research.rate === null);
}

// 9. ok:false outcomes do not count
{
  const st = createThroughputState();
  for (let t = winStart; t <= now; t += 5 * MIN) {
    reduceThroughputEvent(st, { t, worker: 'local-res-0', stage: 'office_res_step', ok: true });
    reduceThroughputEvent(st, { t, worker: 'local-res-0', stage: 'office_res_done', ok: false });
  }
  const m = measureThroughput(st, { now, defaults: DEFAULTS });
  check('failed outcomes excluded', !m.research.measured || m.research.measured < 1, `got ${m.research.measured}`);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall throughput-probe tests pass');
process.exit(failures ? 1 : 0);
