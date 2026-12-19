// scripts/test-foundation-masonry-bom.mjs
// Behavioral coverage for the masonry BOM display chain (O-050/CMP-D07,
// CMP-D03): wall-cap byInventory groups must carry the authored provenance
// the BOM note reads (profile/slope/end_treatment/supplies/cut-labor), and
// foundationWallBomRows must render honest quantity/cost vocabulary.
// Pure-model fixtures; no I/O.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const mk = async (entry, out) => {
  const bundle = await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false,
    loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
  });
  fs.mkdirSync('.audit-work/masonrybom01', { recursive: true });
  fs.writeFileSync(`.audit-work/masonrybom01/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/masonrybom01/${out}`)).href);
};
const { calcWallCaps } = await mk('src/components/estimator/foundation/wallCapCalculator.js', 'cap.bundle.mjs');
const { foundationWallBomRows } = await mk('src/components/estimator/foundation/wallCalculator.js', 'wall.bundle.mjs');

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

// ---- O-050 provenance: byInventory groups carry what the BOM note reads ----
ok('X1 a cap with authored profile/slope/end_treatment surfaces them on the group row', () => {
  const r = calcWallCaps([{ ...goodCap, profile: 'peaked', slope: 'single', end_treatment: 'mitered' }], inv);
  const g = r.byInventory[0];
  assert.equal(g.profile, 'peaked', `group profile was ${JSON.stringify(g.profile)} — the BOM note reads it`);
  assert.equal(g.slope, 'single');
  assert.equal(g.end_treatment, 'mitered');
});
ok('X2 supplies/cut-labor extras surface on the group row for the BOM extras note', () => {
  const r = calcWallCaps([{ ...goodCap, supplies_cost: 15, cut_labor_cost: 25 }], inv);
  const g = r.byInventory[0];
  assert.ok(g.supplies_cost > 0, `group supplies_cost was ${JSON.stringify(g.supplies_cost)}`);
  assert.ok(g.cut_labor_cost > 0, `group cut_labor_cost was ${JSON.stringify(g.cut_labor_cost)}`);
});
ok('X3 multi-row groups aggregate distinct provenance values honestly', () => {
  const r = calcWallCaps([
    { ...goodCap, profile: 'peaked', end_treatment: 'mitered' },
    { ...goodCap, component_id: 'c2', profile: 'flat', end_treatment: 'mitered' },
  ], inv);
  const g = r.byInventory[0];
  assert.ok(String(g.profile).includes('peaked') && String(g.profile).includes('flat'),
    `distinct profiles both visible, got ${JSON.stringify(g.profile)}`);
  assert.equal(g.end_treatment, 'mitered', 'a single shared value does not duplicate');
});
ok('X4 extras sum across grouped rows so any-extra detection works', () => {
  const r = calcWallCaps([
    { ...goodCap, supplies_cost: 10 },
    { ...goodCap, component_id: 'c2', cut_labor_cost: 20 },
  ], inv);
  const g = r.byInventory[0];
  assert.equal(g.supplies_cost, 10);
  assert.equal(g.cut_labor_cost, 20);
});
// ---- pins: grouping invariants the fix must not disturb --------------------
ok('P1 unauthored provenance stays absent — no invented values', () => {
  const r = calcWallCaps([goodCap], inv);
  const g = r.byInventory[0];
  assert.ok(g.profile === undefined || g.profile === null || g.profile === '',
    `unauthored profile must not invent a value, got ${JSON.stringify(g.profile)}`);
});
ok('P2 grouping/qty/cost invariants unchanged', () => {
  const r = calcWallCaps([goodCap, { ...goodCap, component_id: 'c2' }], inv);
  assert.equal(r.byInventory[0].qty, 2);
  assert.equal(r.byInventory[0].cost, 160);
  assert.equal(r.byInventory[0].name, 'Limestone cap');
});
ok('P3 malformed provenance values do not crash the aggregation', () => {
  const r = calcWallCaps([{ ...goodCap, profile: 42, slope: null, end_treatment: ['x'] }], inv);
  const g = r.byInventory[0];
  assert.ok(g, 'group row exists');
});
ok('P4 zero extras do not trigger the extras note', () => {
  const r = calcWallCaps([goodCap], inv);
  const g = r.byInventory[0];
  assert.ok(!(g.supplies_cost > 0) && !(g.cut_labor_cost > 0));
});
ok('P5 rows without assigned inventory never group', () => {
  const r = calcWallCaps([{ ...goodCap, cap_inventory_id: '' }], inv);
  assert.equal(r.byInventory.length, 0);
});

// ---- foundationWallBomRows: display honesty over the wall chain ------------
const wallInv = [
  {
    id: 'brick-1', material_name: 'Modular brick', material_type: 'wall_material',
    cost_per_unit: 1.0, wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25,
  },
  {
    id: 'fill-1', material_name: 'Fill block', material_type: 'wall_material',
    cost_per_unit: 2.0, wall_unit_length_inches: 8, wall_unit_width_inches: 8, wall_unit_height_inches: 2.25,
  },
];
// a priceable wall needs positive height + a positive-length outline +
// correctly typed material, or the issues channel marks it saved — that IS
// the honesty contract W1-W6 exercise.
const outline = { segments: [{ length: 240 }, { length: 240 }] };
const freshWall = {
  component_id: 'w1', name: 'North wall', materialId: 'brick-1',
  heightInches: 48, shape: outline,
  calculatedCosts: { totalBricks: 400, materialCost: 320, mortarCost: 40 },
};
ok('W1 a fresh priced wall rows material with name, count and cost', () => {
  const rows = foundationWallBomRows([freshWall], wallInv, []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].material, 'North wall — Modular brick');
  assert.equal(rows[0].cost, 320);
  assert.match(rows[0].quantity, /400 units/);
  assert.equal(rows[0].saved, false);
  assert.equal(rows[1].material, 'North wall — mortar');
  assert.equal(rows[1].cost, 40);
});
ok('W2 poured-concrete walls label the quantity CY, never units', () => {
  const wall = { ...freshWall, calculatedCosts: { totalBricks: 4.5, materialCost: 600, materialQuantityUnit: 'cy' } };
  const rows = foundationWallBomRows([wall], wallInv, []);
  assert.match(rows[0].quantity, /4\.5 CY/);
});
ok('W3 corrupt stored costs on a healthy wall never render NaN — the row simply does not emit', () => {
  const wall = { ...freshWall, calculatedCosts: { totalBricks: NaN, materialCost: null, mortarCost: 0 } };
  const rows = foundationWallBomRows([wall], wallInv, []);
  for (const r of rows) {
    assert.ok(!String(r.quantity).includes('NaN') && !String(r.cost).includes('NaN'), 'no NaN text anywhere');
  }
  // a SAVED wall with corrupt acknowledged figures does emit — labeled Not saved
  const savedRows = foundationWallBomRows([wall], wallInv, [{ available: false }]);
  assert.equal(savedRows[0].quantity, 'Not saved');
  assert.equal(savedRows[0].cost, 'Not saved');
});
ok('W4 a saved wall rows material as saved state with the acknowledged figures', () => {
  const rows = foundationWallBomRows([freshWall], wallInv, [{ available: false }]);
  assert.equal(rows[0].material, 'North wall — saved outer material');
  assert.equal(rows[0].saved, true);
  assert.equal(rows[0].cost, 320, 'the acknowledged cost still shows');
});
ok('W5 zero-cost mortar emits no row', () => {
  const wall = { ...freshWall, calculatedCosts: { totalBricks: 400, materialCost: 320, mortarCost: 0 } };
  const rows = foundationWallBomRows([wall], wallInv, []);
  assert.equal(rows.length, 1);
});
ok('W6 internal fill rows only when used, labeled internal with its own units', () => {
  const wall = {
    ...freshWall, includeInternalWall: true, internalMaterialId: 'fill-1',
    calculatedCosts: {
      totalBricks: 400, materialCost: 320, mortarCost: 0,
      internalTotalBricks: 2.5, internalMaterialCost: 300, internalMaterialQuantityUnit: 'cy',
      internalMortarCost: 0,
    },
  };
  const rows = foundationWallBomRows([wall], wallInv, []);
  const internal = rows.find((r) => r.material.includes('internal'));
  assert.ok(internal, 'internal row present');
  assert.equal(internal.material, 'North wall — Fill block (internal)');
  assert.match(internal.quantity, /2\.5 CY/);
});
ok('W7 an unconfigured wall never vanishes — it rows as saved with no invented figures', () => {
  const rows = foundationWallBomRows([{ component_id: 'w9', name: 'Empty', calculatedCosts: {} }], wallInv, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].material, 'Empty — saved outer material');
  assert.equal(rows[0].quantity, 'Not saved');
  assert.equal(rows[0].cost, 'Not saved');
  assert.equal(rows[0].saved, true);
});
ok('W8 a wall with pricing issues rows as saved even without explicit flags', () => {
  const noMaterial = { component_id: 'w2', name: 'Issue wall', calculatedCosts: { totalBricks: 10, materialCost: 5 } };
  const rows = foundationWallBomRows([noMaterial], wallInv, []);
  assert.equal(rows[0].saved, true);
});

console.log(`foundation-masonry-bom passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
