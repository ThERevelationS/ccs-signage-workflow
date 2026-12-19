// scripts/test-foundation-reinforcement-cutschedule.mjs
// Behavioral coverage for calculateFoundationReinforcementCutSchedule (O-029 /
// CMP-B15): cut lines from validated model runs, instance scaling, stock pool
// hygiene, first-fit-decreasing packing, smallest-sufficient stock selection,
// waste reconciliation, infeasibility, and the honesty states. Hand-built model
// inputs exercise the module's documented input contract; no I/O, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementCutSchedule.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/foundation-cut01', { recursive: true });
fs.writeFileSync('.audit-work/foundation-cut01/cut.bundle.mjs', bundle.outputFiles[0].text);
const { calculateFoundationReinforcementCutSchedule } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-cut01/cut.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const model = (groups, instanceCount = 1) => ({
  version: 2, status: 'valid', instanceCount, groups,
});
const run = (id, count, cut) => ({ id, role: 'horizontal', count, cut_length_inches: cut, diameter_inches: 0.5 });
const material = { kind: 'catalog', inventory_id: 'rebar1' };
const rebarRow = (lengths) => ({
  id: 'rebar1', material_type: 'rebar', material_name: '#4', rebar_size: '#4',
  rebar_stock_lengths_inches: lengths,
});
const schedule = (m, inv, mat = material, extra = {}) =>
  calculateFoundationReinforcementCutSchedule({ item: {}, design: {}, model: m, material: mat, inventory: inv, ...extra });

// ---- status gates ---------------------------------------------------------------
ok('rebar-off models are not_required with no cut lines', () => {
  const s = schedule({ version: 2, status: 'off', instanceCount: 1, groups: [] }, [rebarRow([240])]);
  assert.equal(s.status, 'not_required');
  assert.equal(s.cut_lines.length, 0);
});
ok('invalid models are unavailable', () => {
  const s = schedule({ version: 2, status: 'incomplete', groups: [] }, [rebarRow([240])]);
  assert.equal(s.status, 'unavailable');
});
ok('missing instance count fails closed', () => {
  const s = schedule(model([run('m1/x', 2, 90)], null), [rebarRow([240])]);
  assert.equal(s.status, 'unavailable');
  assert.ok(s.issues.some(i => i.code === 'reinforcement_numeric_range_invalid'));
});

// ---- cut lines --------------------------------------------------------------------
ok('cut lines derive per-instance runs scaled by instance count', () => {
  const s = schedule(model([run('m1/x', 9, 90)], 3), [rebarRow([240])]);
  const line = s.cut_lines.find(l => l.source_run_id === 'm1/x');
  assert.equal(line.cut_length_inches, 90);
  assert.equal(line.quantity_total, 27, '9 per instance x 3 instances');
  assert.equal(line.mat_id, 'm1');
});
ok('piece_count_total reflects the full scaled schedule', () => {
  const s = schedule(model([run('m1/x', 9, 90), run('m1/z', 9, 90)], 2), [rebarRow([240])]);
  assert.equal(s.piece_count_total, 36);
});

// ---- packing ----------------------------------------------------------------------
ok('FFD: 90in cuts on 240 stock pack two per bin with exact waste', () => {
  const s = schedule(model([run('m1/x', 4, 90)], 1), [rebarRow([240])]);
  assert.equal(s.status, 'resolved');
  const group = s.stock.groups[0];
  assert.equal(group.totals.stock_count, 2, '4 pieces, 2 per bin');
  const bin = group.bins[0];
  assert.equal(bin.cuts.length, 1);
  assert.equal(bin.cuts[0].quantity, 2);
  assert.equal(bin.offcut_inches, 60);
  // totals: required 4x90=360; purchased 2x240=480; waste 120.
  assert.equal(s.stock.totals.total_linear_inches_required, 360);
  assert.equal(s.stock.totals.stock_linear_inches_purchased, 480);
  assert.equal(s.stock.totals.waste_inches, 120);
  assert.ok(Math.abs(s.stock.totals.waste_pct - 25) < 1e-9);
});
ok('FFD: complementary cuts share a bin (130+100 into 240)', () => {
  const s = schedule(model([run('m1/x', 1, 130), run('m1/z', 1, 100)], 1), [rebarRow([240])]);
  const group = s.stock.groups[0];
  assert.equal(group.totals.stock_count, 1, 'both cuts share one stock piece');
  assert.equal(group.bins[0].offcut_inches, 10);
});
ok('smallest sufficient stock opens, never the longest', () => {
  const s = schedule(model([run('m1/x', 1, 100)], 1), [rebarRow([120, 240])]);
  const bin = s.stock.groups[0].bins[0];
  assert.equal(bin.stock_length_inches, 120);
});
ok('first-fit reuses open bins before opening new stock', () => {
  // four 60in cuts on 240: all four fit one bin (240 exactly).
  const s = schedule(model([run('m1/x', 4, 60)], 1), [rebarRow([240])]);
  const group = s.stock.groups[0];
  assert.equal(group.totals.stock_count, 1);
  assert.equal(group.bins[0].cuts[0].quantity, 4);
  assert.equal(group.bins[0].offcut_inches, 0);
});
ok('a cut exceeding every stock length is a hard infeasibility, never silently dropped', () => {
  const s = schedule(model([run('m1/x', 1, 130)], 1), [rebarRow([120])]);
  assert.ok(s.issues.some(i => i.code === 'reinforcement_cut_exceeds_stock' && i.severity === 'error'));
  assert.notEqual(s.status, 'resolved');
});

// ---- stock hygiene ------------------------------------------------------------------
ok('no stock metadata: cut lines stand but packing is honestly unresolved', () => {
  const bare = { id: 'rebar1', material_type: 'rebar', material_name: '#4' };
  const s = schedule(model([run('m1/x', 2, 90)], 1), [bare]);
  assert.equal(s.status, 'unresolved');
  assert.equal(s.cut_lines.length, 1);
  assert.ok(s.issues.some(i => i.code === 'reinforcement_stock_length_unconfigured' && i.severity === 'warning'));
});
ok('malformed stock entries are ignored with a warning, valid entries still used', () => {
  const row = rebarRow([240, 'junk', -5, 99999]);
  const s = schedule(model([run('m1/x', 1, 90)], 1), [row]);
  assert.ok(s.issues.some(i => i.code === 'reinforcement_stock_length_invalid' && i.severity === 'warning'));
  assert.equal(s.status, 'resolved');
  assert.deepEqual(s.stock.lengths_inches, [240]);
});
ok('comma-separated string stock lengths parse', () => {
  const row = { id: 'rebar1', material_type: 'rebar', rebar_stock_lengths_inches: '120,240' };
  const s = schedule(model([run('m1/x', 1, 100)], 1), [row]);
  assert.equal(s.stock.groups[0].bins[0].stock_length_inches, 120);
});
ok('manual material basis: no catalog stock, honestly unresolved', () => {
  const s = schedule(model([run('m1/x', 1, 90)], 1), [], { kind: 'manual', reason: 'shop stock' });
  assert.equal(s.status, 'unresolved');
  assert.ok(s.issues.some(i => i.code === 'reinforcement_stock_length_unconfigured'));
});

// ---- budget ---------------------------------------------------------------------------
ok('piece budget exceeding skips packing with a warning, cut lines preserved', () => {
  const s = schedule(model([run('m1/x', 9, 90)], 10), [rebarRow([240])], material, { maxPieces: 20 });
  assert.equal(s.status, 'unresolved');
  assert.ok(s.issues.some(i => i.code === 'reinforcement_cut_schedule_budget_exceeded' && i.severity === 'warning'));
  assert.equal(s.cut_lines.length, 1);
});

// ---- mixed diameters ---------------------------------------------------------------------
ok('different diameters pack in separate bar groups', () => {
  const m = model([
    { id: 'm1/x', role: 'horizontal', count: 1, cut_length_inches: 100, diameter_inches: 0.5 },
    { id: 'm1/z', role: 'horizontal', count: 1, cut_length_inches: 100, diameter_inches: 0.75 },
  ], 1);
  const s = schedule(m, [rebarRow([240])]);
  assert.equal(s.stock.groups.length, 2, 'separate packing per diameter');
  for (const g of s.stock.groups) assert.equal(g.totals.stock_count, 1);
});
ok('by_length summary aggregates bins per stock length', () => {
  const s = schedule(model([run('m1/x', 6, 90)], 1), [rebarRow([240])]);
  const byLength = s.stock.groups[0].by_length[0];
  assert.equal(byLength.stock_length_inches, 240);
  assert.equal(byLength.stock_count, 3);
  assert.deepEqual(byLength.pieces_per_stock, [2, 2, 2]);
});
ok('malformed runs never enter the schedule', () => {
  const m = model([
    run('m1/x', 2, 90),
    { id: 'bad', role: 'horizontal', count: 0, cut_length_inches: 90, diameter_inches: 0.5 },
    { id: 'bad2', role: 'horizontal', count: 2, cut_length_inches: -5, diameter_inches: 0.5 },
  ], 1);
  const s = schedule(m, [rebarRow([240])]);
  assert.equal(s.cut_lines.length, 1);
});

console.log(`foundation-reinforcement-cutschedule passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
