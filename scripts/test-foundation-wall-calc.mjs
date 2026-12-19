// scripts/test-foundation-wall-calc.mjs
// Behavioral coverage for calcWallCosts (CMP-D03/D04, O-045/O-047): the wall
// quantity engine — corner/return reductions, openings deductions, bond
// stagger, waste scaling, poured-vs-unit method split, mortar/labor/minimums,
// overrides, and the internal fill wall. Pure-model fixtures; no I/O.
// Quantities are hand-verified in the fixture comments.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/wallCalculator.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/wallcalc01', { recursive: true });
fs.writeFileSync('.audit-work/wallcalc01/wall.bundle.mjs', bundle.outputFiles[0].text);
const { calcWallCosts, foundationWallRectangle, foundationWallSegments } = await import(
  pathToFileURL(path.resolve('.audit-work/wallcalc01/wall.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const brick = {
  wall_material_subtype: 'brick',
  wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25,
  cost_per_unit: 1.0,
};
const concrete = {
  wall_material_subtype: 'concrete',
  wall_unit_length_inches: 8, wall_unit_width_inches: 8, wall_unit_height_inches: 2.25,
  cost_per_unit: 150,
};
// 240x240 closed rectangle: 4 segments of 240. Height 21 = exactly 8 courses
// of 2.25+0.375. Brick corner reduction (4in unit width, 4 corners / 4 segs)
// = 4in per segment -> effective 236in each, 944 total linear inches.
const shape = foundationWallRectangle(240, 240);
const run = (over = {}, mat = brick) => calcWallCosts({
  wall: {}, wallShape: shape, wallMaterial: mat,
  includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
  mortarGapInches: 0.375, internalMortarGapInches: 0.375,
  wasteFraction: 0, settings: {}, ...over,
});
const close = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

// ---- outer wall: unit masonry -------------------------------------------
ok('A1 plain brick rectangle — exact unit count from corner-reduced geometry', () => {
  // ceil(236/8.375)=29 per course-seg; x8 courses x4 segs = 928
  const r = run();
  assert.equal(r.totalBricks, 928);
  assert.equal(r.materialCost, 928);
  assert.equal(r.totalLinearInches, 944);
  assert.equal(r.numCourses, 8);
});
ok('A2 mortar bags cover both faces at 30sqft/bag, rounded up', () => {
  // surface 944x21/144 = 137.667; x2 /30 = 9.178 -> 10 bags @ default $10
  const r = run();
  assert.equal(r.mortarBags, 10);
  assert.equal(r.mortarCost, 100);
});
ok('A3 labor prices single-face area at the settings rate', () => {
  const r = run();
  assert.ok(close(r.laborCost, 137.6667 * 45, 0.5));
  assert.ok(close(r.laborHours, 928 / 50, 0.01));
  assert.ok(close(r.totalCost, 928 + 100 + 6195, 1));
});
ok('A4 open polyline deducts corners only at interior vertices', () => {
  // 3-segment open run: corners = segments-1 = 2; reduction = 4x2/3 per seg
  const openShape = { closed: false, segments: foundationWallSegments([{ x: 0, z: 0 }, { x: 240, z: 0 }, { x: 240, z: 240 }, { x: 480, z: 240 }], false) };
  const r = calcWallCosts({
    wall: {}, wallShape: openShape, wallMaterial: brick,
    includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
    mortarGapInches: 0.375, internalMortarGapInches: 0.375, wasteFraction: 0, settings: {},
  });
  // reduction per seg = 8/3 = 2.6667; eff 237.333; ceil(237.333/8.375)=29 per course x8 x3
  assert.equal(r.totalBricks, 29 * 8 * 3);
  assert.ok(close(r.totalLinearInches, 3 * (240 - 8 / 3), 0.01));
});
ok('A5 a single straight run has NO corner deduction', () => {
  const straight = { closed: false, segments: [{ length: 240 }] };
  const r = calcWallCosts({
    wall: {}, wallShape: straight, wallMaterial: brick,
    includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
    mortarGapInches: 0.375, internalMortarGapInches: 0.375, wasteFraction: 0, settings: {},
  });
  assert.equal(r.totalBricks, Math.ceil(240 / 8.375) * 8);
});
// ---- openings -------------------------------------------------------------
ok('B1 openings deduct their proportional unit count, ceiled', () => {
  // openSqFt 21; density 928/137.667=6.740/sqft; deduct ceil(21x6.740)=142 -> 786
  const r = run({ wall: { openings: [{ width_inches: 36, height_inches: 84 }] } });
  assert.equal(r.totalBricks, 786);
  assert.equal(r.mortarBags, 8);
  assert.ok(close(r.laborCost, 116.6667 * 45, 0.5));
});
ok('B2 a malformed opening row holds the WHOLE deduction — never partial', () => {
  const r = run({ wall: { openings: [{ width_inches: 36, height_inches: 84 }, { width_inches: 'x' }] } });
  assert.equal(r.totalBricks, 928);
});
ok('B3 openings never drive the count negative', () => {
  const r = run({ wall: { openings: [{ width_inches: 2400, height_inches: 840 }] } });
  assert.equal(r.totalBricks, 0);
  assert.ok(r.laborCost >= 150 - 0.01); // minimum charge still governs labor
});
// ---- bond + waste ---------------------------------------------------------
ok('C1 half-bond stagger adds one partial unit per staggered course per segment', () => {
  // 8 courses -> 7 staggered per seg; (29x8+7)x4 = 956
  const r = run({ wall: { bond_fraction: 0.5 } });
  assert.equal(r.totalBricks, 956);
});
ok('C2 bond of 0, 1, or malformed adds nothing', () => {
  for (const bond_fraction of [0, 1, 'x', undefined]) {
    const r = run({ wall: { bond_fraction } });
    assert.equal(r.totalBricks, 928);
  }
});
ok('C3 waste scales the unit count and the mortar/labor surface basis', () => {
  // ceil(956x1.1)=1052; surface 137.667x1.1=151.433; mortar ceil(x2/30)=11
  const r = run({ wasteFraction: 0.1, wall: { bond_fraction: 0.5 } });
  assert.equal(r.totalBricks, 1052);
  assert.equal(r.mortarBags, 11);
  assert.ok(close(r.laborCost, 151.4333 * 45, 1));
});
// ---- poured concrete ------------------------------------------------------
ok('D1 poured concrete prices placed volume in CY — no courses, mortar, or hours', () => {
  // concrete unit width 8 -> corner reduction 8/seg -> eff 232x4=928 linear;
  // 928x21x8/46656 = 3.3416 CY x $150
  const r = run({}, concrete);
  assert.ok(close(r.totalBricks, 3.3416, 0.001));
  assert.ok(close(r.materialCost, 501.23, 0.5));
  assert.equal(r.mortarCost, 0);
  assert.equal(r.laborHours, 0);
  assert.equal(r.numCourses, 0);
});
ok('D2 openings deduct the void volume on the concrete basis', () => {
  // 21sqft x (8/12)ft /27 = 0.5185 CY
  const r = run({ wall: { openings: [{ width_inches: 36, height_inches: 84 }] } }, concrete);
  assert.ok(close(r.totalBricks, 3.3416 - 0.5185, 0.001));
});
ok('D3 waste scales CY fractionally — never ceiled to whole yards', () => {
  const r = run({ wasteFraction: 0.1 }, concrete);
  assert.ok(close(r.totalBricks, 3.3416 * 1.1, 0.001));
});
// ---- minimums / overrides / degenerate ------------------------------------
ok('F1 labor never prices below the minimum charge', () => {
  // height 0.5 -> surface 944x0.5/144 = 3.278sqft x45 = 147.5 < 150 -> clamps
  const r = run({ wallHeightInches: 0.5 });
  assert.equal(r.laborCost, 150);
});
ok('F2 settings rates override the defaults', () => {
  const r = run({ settings: { wall_labor_rate: 60, wall_mortar_cost_per_bag: 12, wall_labor_bricks_per_hour: 40, wall_minimum_charge: 150 } });
  assert.ok(close(r.laborCost, 137.6667 * 60, 1));
  assert.equal(r.mortarCost, 120);
  assert.ok(close(r.laborHours, 928 / 40, 0.01));
});
ok('G1 custom outer quantity/cost overrides win over geometry and catalog', () => {
  const r = run({ wallMaterial: { ...brick, custom_outer_material_qty: 500, custom_cost_per_unit: 2 } });
  assert.equal(r.finalBricks, 500);
  assert.equal(r.materialCost, 1000);
  assert.ok(close(r.laborHours, 500 / 50, 0.01));
});
ok('G2 custom mortar and labor overrides win', () => {
  const r = run({ wallMaterial: { ...brick, custom_outer_mortar_qty: 3, custom_outer_mortar_rate: 20, custom_outer_labor_rate: 70 } });
  assert.equal(r.mortarCost, 60);
  assert.ok(close(r.laborCost, 137.6667 * 70, 1));
});
ok('N1 null/degenerate inputs return null — never a priced wall from nothing', () => {
  assert.equal(calcWallCosts({ wall: {}, wallShape: null, wallMaterial: brick }), null);
  assert.equal(calcWallCosts({ wall: {}, wallShape: shape, wallMaterial: null }), null);
  assert.equal(calcWallCosts({ wall: {}, wallShape: { closed: true }, wallMaterial: brick }), null);
});
// ---- internal fill wall ---------------------------------------------------
const runInt = (over = {}, intMat = brick) => calcWallCosts({
  wall: {}, wallShape: shape, wallMaterial: brick, internalMaterial: intMat,
  includeInternalWall: true, wallHeightInches: 21, internalWallHeightInches: 21,
  mortarGapInches: 0.375, internalMortarGapInches: 0.375,
  wasteFraction: 0, settings: {}, ...over,
});
ok('E1 internal fill counts units on the double-reduced length', () => {
  // reduction (4+4)x4/4 = 8/seg -> eff 232; ceil(232/8.375)=28 x8 x4 = 896
  const r = runInt();
  assert.equal(r.internalTotalBricks, 896);
  assert.equal(r.internalMaterialCost, 896);
  assert.ok(close(r.internalLaborHours, 896 / 50, 0.01));
});
ok('E2 internal mortar and labor price the internal face area', () => {
  // 928 linear x21/144 = 135.333; mortar ceil(x2/30)=10; labor x45 = 6090
  const r = runInt();
  assert.equal(r.internalMortarBags, 10);
  assert.equal(r.internalMortarCost, 100);
  assert.ok(close(r.internalLaborCost, 135.3333 * 45, 1));
});
ok('E3 internal concrete fill prices placed CY — no mortar or hours', () => {
  // reduction (4+8)x4/4=12/seg -> eff 228x4=912; 912x21x8/46656 = 3.284 CY
  const r = runInt({}, concrete);
  assert.ok(close(r.internalTotalBricks, 3.284, 0.001));
  assert.ok(close(r.internalMaterialCost, 492.59, 0.5));
  assert.equal(r.internalMortarCost, 0);
  assert.equal(r.internalLaborHours, 0);
});
ok('E4 internal fill is entirely opt-in — absent without the flag or material', () => {
  const noFlag = run();
  assert.equal(noFlag.internalTotalBricks, 0);
  assert.equal(noFlag.internalMaterialCost, 0);
  const noMat = calcWallCosts({
    wall: {}, wallShape: shape, wallMaterial: brick, internalMaterial: null,
    includeInternalWall: true, wallHeightInches: 21, internalWallHeightInches: 21,
    mortarGapInches: 0.375, internalMortarGapInches: 0.375, wasteFraction: 0, settings: {},
  });
  assert.equal(noMat.internalTotalBricks, 0);
});
ok('E5 custom internal overrides win over geometry', () => {
  const r = runInt({ wall: { custom_internal_material_qty: 100, custom_internal_material_cost_per_unit: 3, custom_internal_mortar_qty: 2, custom_internal_mortar_rate: 15, custom_internal_labor_rate: 55 } });
  assert.equal(r.internalMaterialCost, 300);
  assert.equal(r.internalMortarCost, 30);
  assert.ok(close(r.internalLaborCost, 135.3333 * 55, 1));
});
// ---- defect red-tests: openings + waste must reach the internal fill ------
ok('X1 openings deduct the internal fill unit count — the hole passes through the assembly', () => {
  // density 896/135.333=6.621/sqft; deduct ceil(21x6.621)=140 -> 756
  const r = runInt({ wall: { openings: [{ width_inches: 36, height_inches: 84 }] } });
  assert.equal(r.internalTotalBricks, 756);
});
ok('X2 openings deduct the internal face area — mortar and labor follow', () => {
  const r = runInt({ wall: { openings: [{ width_inches: 36, height_inches: 84 }] } });
  // surface 135.333-21 = 114.333; mortar ceil(x2/30)=8; labor x45 = 5145
  assert.equal(r.internalMortarBags, 8);
  assert.ok(close(r.internalLaborCost, 114.3333 * 45, 1));
});
ok('X3 openings deduct internal concrete fill volume', () => {
  const r = runInt({ wall: { openings: [{ width_inches: 36, height_inches: 84 }] } }, concrete);
  assert.ok(close(r.internalTotalBricks, 3.284 - 0.5185, 0.001));
});
ok('X4 waste scales the internal fill unit count', () => {
  // ceil(896x1.25) = 1120
  const r = runInt({ wasteFraction: 0.25 });
  assert.equal(r.internalTotalBricks, 1120);
});
ok('X5 waste scales the internal mortar/labor surface basis', () => {
  const r = runInt({ wasteFraction: 0.25 });
  // 135.333x1.25 = 169.167; mortar ceil(x2/30)=12; labor x45 = 7612.5
  assert.equal(r.internalMortarBags, 12);
  assert.ok(close(r.internalLaborCost, 169.1667 * 45, 1));
});
ok('X6 waste scales internal concrete volume fractionally', () => {
  const r = runInt({ wasteFraction: 0.25 }, concrete);
  assert.ok(close(r.internalTotalBricks, 3.284 * 1.25, 0.001));
});
ok('X7 malformed openings hold the internal deduction too — no partial subtraction', () => {
  const r = runInt({ wall: { openings: [{ width_inches: 36, height_inches: 84 }, { width_inches: null }] } });
  assert.equal(r.internalTotalBricks, 896);
});

console.log(`foundation-wall-calc passed=${passed} failed=${failed}`);
if (failed) process.exitCode = 1;
