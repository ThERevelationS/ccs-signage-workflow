// scripts/test-foundation-wallcap-calc.mjs
// Behavioral coverage for calcWallCaps (CMP-D07/D09/D10/D12, O-050/O-053/O-055):
// full-stock-per-cut billing, cut validation, catalog type/lifecycle gates,
// advisory-vs-held issue precedence, extras, offcut reporting, grouping and
// totals. Pure-model fixtures; no I/O.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/wallCapCalculator.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/wallcap01', { recursive: true });
fs.writeFileSync('.audit-work/wallcap01/cap.bundle.mjs', bundle.outputFiles[0].text);
const { calcWallCaps, wallCapCutLengthValue, WALL_CAP_SUPPORTED_END_TREATMENTS } = await import(
  pathToFileURL(path.resolve('.audit-work/wallcap01/cap.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const stockCap = {
  id: 'cap-1', material_type: 'wall_cap', material_name: 'Limestone cap',
  cap_stock_price: 80, cap_stock_length_inches: 96,
};
const inv = [stockCap];
const goodCap = { component_id: 'c1', cap_inventory_id: 'cap-1', length_inches: 48 };
const codes = (r) => r.issues.map((i) => i.code);

// ---- full-stock-per-cut billing (CMP-D10) ---------------------------------
ok('P1 a cut piece prices at FULL stock price regardless of cut length', () => {
  const r = calcWallCaps([{ ...goodCap, length_inches: 12 }], inv);
  assert.equal(r.caps[0].cost, 80);
  const r2 = calcWallCaps([{ ...goodCap, length_inches: 95.9 }], inv);
  assert.equal(r2.caps[0].cost, 80);
});
ok('P2 multiple cuts price full stock each — never a shared-stock deduction', () => {
  const r = calcWallCaps([goodCap, { ...goodCap, component_id: 'c2' }], inv);
  assert.equal(r.total, 160);
  assert.equal(r.byInventory[0].qty, 2);
  assert.equal(r.byInventory[0].cost, 160);
});
ok('P3 the offcut is reported informationally — never priced or deducted', () => {
  const r = calcWallCaps([goodCap], inv);
  assert.equal(r.caps[0].offcut_inches, 48);
  assert.equal(r.caps[0].cost, 80);
});
ok('P4 a full-length cut reports a zero offcut', () => {
  const r = calcWallCaps([{ ...goodCap, length_inches: 96 }], inv);
  assert.equal(r.caps[0].offcut_inches, 0);
});
// ---- cut validation (CMP-D09) ----------------------------------------------
ok('V1 a cut longer than stock holds the cap with cut_exceeds_stock', () => {
  const r = calcWallCaps([{ ...goodCap, length_inches: 120 }], inv);
  assert.ok(codes(r).includes('wall_cap_cut_exceeds_stock'));
  assert.equal(r.caps[0].cost, undefined);
});
ok('V2 missing/zero/negative cuts hold with cut_length_invalid', () => {
  for (const length_inches of [undefined, 0, -5, 'x']) {
    const r = calcWallCaps([{ ...goodCap, length_inches }], inv);
    assert.ok(codes(r).includes('wall_cap_cut_length_invalid'), `len ${length_inches}`);
  }
});
ok('V3 an explicitly cleared length does NOT fall back to the legacy cut field', () => {
  assert.equal(wallCapCutLengthValue({ length_inches: undefined, cut_length_inches: 48 }), undefined);
  assert.equal(wallCapCutLengthValue({ cut_length_inches: 48 }), 48);
});
// ---- catalog gates ----------------------------------------------------------
ok('G1 unassigned/unavailable/ambiguous catalog rows hold with the right code', () => {
  const unassigned = calcWallCaps([{ component_id: 'c1', length_inches: 48 }], inv);
  assert.ok(codes(unassigned).includes('catalog_item_unassigned'));
  const missing = calcWallCaps([{ ...goodCap, cap_inventory_id: 'nope' }], inv);
  assert.ok(codes(missing).includes('catalog_item_unavailable'));
  const dup = calcWallCaps([goodCap], [stockCap, { ...stockCap }]);
  assert.ok(codes(dup).includes('catalog_item_ambiguous'));
});
ok('G2 a non-wall-cap material is a type mismatch hold', () => {
  const r = calcWallCaps([goodCap], [{ ...stockCap, material_type: 'brick' }]);
  assert.ok(codes(r).includes('catalog_item_type_mismatch'));
});
ok('G3 inactive/deleted catalog rows hold with lifecycle codes', () => {
  const inact = calcWallCaps([goodCap], [{ ...stockCap, show_in_foundation: false }]);
  assert.ok(codes(inact).includes('catalog_item_inactive'));
  const del = calcWallCaps([goodCap], [{ ...stockCap, deleted: true }]);
  assert.ok(codes(del).includes('catalog_item_deleted'));
});
ok('G4 a missing stock price holds — never silently zero', () => {
  const r = calcWallCaps([goodCap], [{ ...stockCap, cap_stock_price: undefined }]);
  assert.ok(codes(r).includes('wall_cap_stock_price_unavailable'));
  assert.equal(r.caps[0].cost, undefined);
});
ok('G5 a missing/invalid stock length holds', () => {
  for (const len of [undefined, 0, -96]) {
    const r = calcWallCaps([goodCap], [{ ...stockCap, cap_stock_length_inches: len }]);
    assert.ok(codes(r).includes('wall_cap_stock_length_unavailable'), `len ${len}`);
  }
});
// ---- advisory vs held precedence -------------------------------------------
ok('A1 unsupported profile/slope/end_treatment ADVISE but never hold the price', () => {
  const r = calcWallCaps([{ ...goodCap, profile: 'gothic', slope: 'triple', end_treatment: 'coping' }], inv);
  const c = codes(r);
  assert.ok(c.includes('wall_cap_profile_unsupported'));
  assert.ok(c.includes('wall_cap_slope_unsupported'));
  assert.ok(c.includes('wall_cap_end_treatment_unsupported'));
  assert.equal(r.caps[0].cost, 80); // still priced — metadata, not geometry
});
ok('A2 supported profile/slope/end_treatment values pass clean', () => {
  const r = calcWallCaps([{ ...goodCap, profile: 'flat', slope: 'single', end_treatment: 'mitered' }], inv);
  assert.equal(r.issues.length, 0);
  assert.deepEqual(WALL_CAP_SUPPORTED_END_TREATMENTS, ['straight', 'mitered', 'returned']);
});
// ---- extras (O-055) ---------------------------------------------------------
ok('X1 supplies + cut labor add to the full-stock price exactly once', () => {
  const r = calcWallCaps([{ ...goodCap, supplies_cost: 12.5, cut_labor_cost: 20 }], inv);
  assert.equal(r.caps[0].cost, 112.5);
});
ok('X2 absent extras are $0 — a cap may have none', () => {
  const r = calcWallCaps([goodCap], inv);
  assert.equal(r.caps[0].cost, 80);
});
// defect red-test: a malformed extras value must surface a diagnostic, not a silent freeze
ok('X3 a malformed extras value holds WITH an explaining issue', () => {
  const r = calcWallCaps([{ ...goodCap, supplies_cost: 'abc' }], inv);
  assert.equal(r.caps[0].cost, undefined);
  assert.ok(r.issues.some((i) => i.field === 'supplies_cost' || i.field === 'cut_labor_cost'),
    'expected a diagnostic naming the malformed extras field');
});
ok('X4 a negative extras value holds WITH an explaining issue', () => {
  const r = calcWallCaps([{ ...goodCap, cut_labor_cost: -5 }], inv);
  assert.ok(r.issues.some((i) => i.field === 'supplies_cost' || i.field === 'cut_labor_cost'));
});
// ---- totals + grouping ------------------------------------------------------
ok('T1 total sums across inventory groups with per-material breakdown', () => {
  const other = { ...stockCap, id: 'cap-2', material_name: 'Granite cap', cap_stock_price: 120 };
  const r = calcWallCaps([
    goodCap,
    { ...goodCap, component_id: 'c2' },
    { ...goodCap, component_id: 'c3', cap_inventory_id: 'cap-2' },
  ], [...inv, other]);
  assert.equal(r.total, 280);
  assert.equal(r.byInventory.length, 2);
  const gran = r.byInventory.find((g) => g.id === 'cap-2');
  assert.equal(gran.cost, 120);
  assert.equal(gran.name, 'Granite cap');
});
ok('T2 any unpriced row makes the total honestly unavailable — never a misleading partial', () => {
  const r = calcWallCaps([goodCap, { ...goodCap, component_id: 'c2', length_inches: 999 }], inv);
  assert.equal(r.total, null);
  assert.equal(r.caps[0].cost, 80); // the priced row still carries its own cost
});
// ---- snapshot holding -------------------------------------------------------
ok('S1 with a saved snapshot the held row keeps the saved cost/name/stock length', () => {
  const saved = [{ ...goodCap, cost: 75, cap_name: 'Limestone cap', stock_length_inches: 96 }];
  const r = calcWallCaps(
    [{ ...goodCap, length_inches: 999 }],
    inv,
    { savedCaps: saved },
  );
  assert.equal(r.caps[0].cost, 75);
  assert.equal(r.caps[0].cap_name, 'Limestone cap');
});
ok('S2 without an explicit snapshot the persisted row IS its own acknowledged history', () => {
  // the row's carried cost is the last acknowledged price — stripping it would
  // erase the honest record of what the customer was quoted
  const r = calcWallCaps([{ ...goodCap, length_inches: 999, cost: 80, cap_name: 'x', stock_length_inches: 96 }], inv);
  assert.equal(r.caps[0].cost, 80);
  assert.equal(r.caps[0].cap_name, 'x');
});
ok('S3 with an explicit snapshot that lacks the row, preview fields strip', () => {
  const r = calcWallCaps(
    [{ ...goodCap, length_inches: 999, cost: 80, cap_name: 'x' }],
    inv,
    { savedCaps: [] },
  );
  assert.equal(r.caps[0].cost, undefined);
  assert.equal(r.caps[0].cap_name, undefined);
});

console.log(`foundation-wallcap-calc passed=${passed} failed=${failed}`);
if (failed) process.exitCode = 1;
