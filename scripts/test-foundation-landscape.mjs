// scripts/test-foundation-landscape.mjs
// Behavioral coverage for the landscape engine (CMP-F01/F02/F06, O-068/O-069/
// O-073): cell-paint material rollup, bed/object/border discrete lines, waste
// scaling, bed volume, labor handling, malformed-row honesty, input issues.
// Pure-model fixtures; no I/O. Quantities hand-verified in fixture comments.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/landscapeMaterials.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/landscape01', { recursive: true });
fs.writeFileSync('.audit-work/landscape01/land.bundle.mjs', bundle.outputFiles[0].text);
const {
  landscapeSummary, landscapeInputIssues, materialByKey, countObjectByKey, borderTypeByKey,
  LANDSCAPE_MATERIALS, LANDSCAPE_COUNT_OBJECTS, LANDSCAPE_BORDER_TYPES,
} = await import(pathToFileURL(path.resolve('.audit-work/landscape01/land.bundle.mjs')).href);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const close = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

// catalog ground truth — fixtures reference real entries
const mulch = LANDSCAPE_MATERIALS.find((m) => m.cost_per_sqft != null && m.key !== 'dirt');
const obj = LANDSCAPE_COUNT_OBJECTS[0];
const border = LANDSCAPE_BORDER_TYPES[0];
ok('F0 fixtures reference real catalog entries', () => {
  assert.ok(mulch, 'a priced material exists');
  assert.ok(obj && Number(obj.unit_cost) > 0, 'a count object exists');
  assert.ok(border && Number(border.cost_per_ft) > 0, 'a border type exists');
});

// ---- cell paint rollup ------------------------------------------------------
ok('C1 painted cells price area x rate with the cell-size squared', () => {
  // 4 cells of mulch at 24in cells: sqft per cell = (24/12)^2 = 4; 4 cells = 16sqft
  const r = landscapeSummary({
    cells: { a: mulch.key, b: mulch.key, c: mulch.key, d: mulch.key },
    cell_size_inches: 24,
  });
  const line = r.lines.find((l) => l.key === mulch.key);
  assert.equal(line.cells, 4);
  assert.ok(close(line.sqft, 16, 0.001));
  assert.ok(close(line.cost, 16 * Number(mulch.cost_per_sqft), 0.01));
});
ok('C2 dirt and empty cells bill nothing', () => {
  const r = landscapeSummary({ cells: { a: 'dirt', b: '', c: null }, cell_size_inches: 24 });
  assert.equal(r.lines.length, 0);
  assert.equal(r.materials_total, 0);
});
ok('C3 waste scales the billed cell area', () => {
  const plain = landscapeSummary({ cells: { a: mulch.key, b: mulch.key, c: mulch.key, d: mulch.key }, cell_size_inches: 24 });
  const wasted = landscapeSummary({ cells: { a: mulch.key, b: mulch.key, c: mulch.key, d: mulch.key }, cell_size_inches: 24, waste_fraction: 0.25 });
  assert.ok(close(wasted.lines[0].sqft, plain.lines[0].sqft * 1.25, 0.001));
  assert.ok(close(wasted.materials_total, plain.materials_total * 1.25, 0.01));
});
ok('C4 a missing cell size holds the line amounts — never a guessed 12in', () => {
  const r = landscapeSummary({ cells: { a: mulch.key }, cell_size_inches: undefined });
  assert.equal(r.lines[0].sqft, null);
  assert.equal(r.lines[0].cost, null);
  assert.equal(r.materials_total, null);
  assert.equal(r.total, null);
});
ok('C5 a configured override unit_price governs over the catalog rate', () => {
  const r = landscapeSummary({
    cells: { a: mulch.key, b: mulch.key, c: mulch.key, d: mulch.key },
    cell_size_inches: 24,
    material_overrides: { [mulch.key]: { unit_price: 99, catalog_id: 'cat-1' } },
  });
  const line = r.lines.find((l) => l.key === mulch.key);
  assert.equal(line.cost_per_sqft, 99);
  assert.equal(line.configured_catalog_id, 'cat-1');
});
// ---- count objects -----------------------------------------------------------
ok('O1 count-priced objects bill qty x unit cost', () => {
  const r = landscapeSummary({ objects: [{ type: obj.key, qty: 3 }] });
  assert.ok(close(r.objects_total, 3 * Number(obj.unit_cost), 0.01));
  assert.equal(r.total, r.objects_total);
});
ok('O2 a malformed object row holds its line and the total — never silent $0', () => {
  for (const bad of [{ type: 'nonexistent', qty: 2 }, { type: obj.key, qty: 0 }, { type: obj.key, qty: 'x' }]) {
    const r = landscapeSummary({ objects: [bad] });
    assert.equal(r.object_lines[0].cost, null, JSON.stringify(bad));
    assert.equal(r.objects_total, null);
    assert.equal(r.total, null);
  }
});
ok('O3 zero objects is a legitimate $0 — not a hold', () => {
  const r = landscapeSummary({ objects: [] });
  assert.equal(r.objects_total, 0);
});
ok('O4 grouped objects summarize count+cost by group while billing individually', () => {
  const r = landscapeSummary({ objects: [
    { type: obj.key, qty: 2, group: 'front' },
    { type: obj.key, qty: 1, group: 'front' },
    { type: obj.key, qty: 1 },
  ] });
  assert.equal(r.groups.front.count, 2);
  assert.ok(close(r.groups.front.cost, 3 * Number(obj.unit_cost), 0.01));
  assert.ok(close(r.objects_total, 4 * Number(obj.unit_cost), 0.01));
});
// ---- borders ------------------------------------------------------------------
ok('B1 borders bill linear feet x rate', () => {
  const r = landscapeSummary({ borders: [{ type: border.key, linear_feet: 40 }] });
  assert.ok(close(r.borders_total, 40 * Number(border.cost_per_ft), 0.01));
});
ok('B2 a malformed border row holds — never silent $0', () => {
  for (const bad of [{ type: 'nonexistent', linear_feet: 10 }, { type: border.key, linear_feet: -2 }]) {
    const r = landscapeSummary({ borders: [bad] });
    assert.equal(r.borders_total, null);
    assert.equal(r.total, null);
  }
});
// ---- beds ----------------------------------------------------------------------
ok('D1 named beds bill authored sqft x the material rate', () => {
  const r = landscapeSummary({ beds: [{ material: mulch.key, sqft: 100 }] });
  assert.ok(close(r.beds_total, 100 * Number(mulch.cost_per_sqft), 0.01));
});
ok('D2 a malformed bed row holds — never silent $0', () => {
  for (const bad of [{ material: 'nonexistent', sqft: 50 }, { material: mulch.key, sqft: 0 }]) {
    const r = landscapeSummary({ beds: [bad] });
    assert.equal(r.beds_total, null);
    assert.equal(r.total, null);
  }
});
// ---- bed volume -----------------------------------------------------------------
// defect red-test: bed volume must convert depth-inches to feet — CY = sqft x
// (depth/12) / 27. The implementation divides by 27 only, a 12x overestimate
// that would order twelve times the needed material.
ok('V1 bed volume converts depth-inches correctly into cubic yards', () => {
  // 108 sqft at 3in depth: 108 x (3/12) = 27 cuft = exactly 1 CY
  const r = landscapeSummary({ beds: [{ material: mulch.key, sqft: 108 }], bed_depth_inches: 3 });
  assert.ok(close(r.bed_volume_cy, 1, 0.001), `expected 1 CY, got ${r.bed_volume_cy}`);
});
ok('V2 cell-line volumes in cubic feet use the same conversion', () => {
  // 16sqft at 3in: 16 x 3/12 = 4 cuft
  const r = landscapeSummary({ cells: { a: mulch.key, b: mulch.key, c: mulch.key, d: mulch.key }, cell_size_inches: 24, bed_depth_inches: 3 });
  assert.ok(close(r.lines[0].volume_cuft, 4, 0.001));
});
ok('V3 bed volume holds when depth is missing or a bed sqft malformed', () => {
  const noDepth = landscapeSummary({ beds: [{ material: mulch.key, sqft: 108 }] });
  assert.equal(noDepth.bed_volume_cy, null);
  const badBed = landscapeSummary({ beds: [{ material: mulch.key, sqft: 'x' }], bed_depth_inches: 3 });
  assert.equal(badBed.bed_volume_cy, null);
});
// ---- labor ----------------------------------------------------------------------
ok('L1 an authored labor lump sum adds to the total exactly once', () => {
  const base = landscapeSummary({ objects: [{ type: obj.key, qty: 1 }] });
  const withLabor = landscapeSummary({ objects: [{ type: obj.key, qty: 1 }], labor_cost: 200 });
  assert.ok(close(withLabor.total, base.total + 200, 0.01));
});
ok('L2 absent labor contributes 0 — the operator may price labor elsewhere', () => {
  const r = landscapeSummary({ objects: [{ type: obj.key, qty: 1 }] });
  assert.equal(r.total, r.objects_total);
});
ok('L3 malformed labor holds the whole total', () => {
  const r = landscapeSummary({ objects: [{ type: obj.key, qty: 1 }], labor_cost: 'abc' });
  assert.equal(r.total, null);
});
// ---- plant count + visual cells ---------------------------------------------------
ok('P1 visual object cells count as plants but bill nothing', () => {
  const r = landscapeSummary({ cells: { a: 'visual:shrub', b: mulch.key }, cell_size_inches: 24 });
  assert.equal(r.plant_count, 1);
  assert.equal(r.lines.length, 1);
});
// ---- input issues -------------------------------------------------------------------
ok('I1 painted cells with no cell size surface landscape_cell_size_unavailable', () => {
  const issues = landscapeInputIssues({ cells: { a: mulch.key }, cell_size_inches: null });
  assert.ok(issues.some((i) => i.code === 'landscape_cell_size_unavailable'));
});
ok('I2 unknown material keys surface landscape_material_unavailable', () => {
  const issues = landscapeInputIssues({ cells: { a: 'martian-mulch' }, cell_size_inches: 24 });
  assert.ok(issues.some((i) => i.code === 'landscape_material_unavailable'));
});
ok('I3 an empty grid is never an issue — nothing to price', () => {
  assert.equal(landscapeInputIssues({}).length, 0);
  assert.equal(landscapeInputIssues(null).length, 0);
  assert.equal(landscapeInputIssues({ cells: { a: 'dirt' } }).length, 0);
});
ok('I4 a malformed cells record surfaces landscape_cells_unavailable', () => {
  const issues = landscapeInputIssues({ cells: 'not-a-record' });
  assert.ok(issues.some((i) => i.code === 'landscape_cells_unavailable'));
});
ok('I5 unknown visual object keys surface landscape_visual_unavailable', () => {
  const issues = landscapeInputIssues({ cells: { a: 'visual:dragon' }, cell_size_inches: 24 });
  assert.ok(issues.some((i) => i.code === 'landscape_visual_unavailable'));
});

console.log(`foundation-landscape passed=${passed} failed=${failed}`);
if (failed) process.exitCode = 1;
