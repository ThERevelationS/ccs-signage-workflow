// scripts/test-foundation-pole-calc.mjs
// Behavioral coverage for the pole engine (CMP-E01/E02, O-056/O-057/O-063/
// O-066): canonical geometry resolution, per-LF vs stock pricing, painting,
// catalog gates, legacy fail-closed, sign cost composition, snapshot holding.
// Pure-model fixtures; no I/O. Quantities hand-verified in fixture comments.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/poleCalculator.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/polecalc01', { recursive: true });
fs.writeFileSync('.audit-work/polecalc01/pole.bundle.mjs', bundle.outputFiles[0].text);
const { calcPoles, foundationPoleGeometry, suggestFeasibleDimensions } = await import(
  pathToFileURL(path.resolve('.audit-work/polecalc01/pole.bundle.mjs')).href
);

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const lfPole = {
  id: 'p1', material_type: 'pole', material_name: '4in round steel',
  cost_per_unit: 20, pole_shape: 'round', pole_width_inches: 4,
};
const stockPole = {
  id: 'p2', material_type: 'pole', material_name: '6in square stock',
  pole_pricing_mode: 'stock_price', pole_stock_price: 180, pole_stock_length_ft: 20,
  pole_shape: 'square', pole_width_inches: 6,
};
const inv = [lfPole, stockPole];
// 120in above grade + 36in embedment = 156in required.
const good = { component_id: 'c1', pole_id: 'p1', height_inches: 120, embedment_inches: 36 };
const codes = (r) => r.polePricing.flatMap((p) => p.issues.map((i) => i.code));

// ---- geometry ---------------------------------------------------------------
ok('H1 required length is height above grade plus embedment', () => {
  const g = foundationPoleGeometry(good, lfPole);
  assert.equal(g.required_length_inches, 156);
  assert.equal(g.problems.length, 0);
});
ok('H2 legacy y_offset spelling resolves as the same embedment quantity', () => {
  const g = foundationPoleGeometry({ height_inches: 120, y_offset_inches: 36 }, lfPole);
  assert.equal(g.required_length_inches, 156);
  assert.equal(g.sources.embedment, 'y_offset_inches');
});
ok('H3 both spellings agreeing is unambiguous; differing is held as a conflict', () => {
  const same = foundationPoleGeometry({ height_inches: 120, embedment_inches: 36, y_offset_inches: 36 }, lfPole);
  assert.equal(same.problems.length, 0);
  const diff = foundationPoleGeometry({ height_inches: 120, embedment_inches: 36, y_offset_inches: 30 }, lfPole);
  assert.ok(diff.problems.some((p) => p.code === 'pole_embedment_conflict'));
});
ok('H4 base offset never contributes to required material length', () => {
  const g = foundationPoleGeometry({ ...good, base_offset_inches: 48 }, lfPole);
  assert.equal(g.required_length_inches, 156);
  assert.equal(g.base_offset_inches, 48);
});
ok('H5 explicit total stock length overrides the derived requirement', () => {
  const g = foundationPoleGeometry({ ...good, total_length_inches: 200 }, lfPole);
  assert.equal(g.required_length_inches, 200);
  assert.equal(g.sources.total_length, 'total_length_inches');
});
ok('H6 a total shorter than height+embedment is a physical conflict', () => {
  const g = foundationPoleGeometry({ ...good, total_length_inches: 150 }, lfPole);
  assert.ok(g.problems.some((p) => p.code === 'pole_total_length_conflict'));
});
ok('H7 missing height or depth each surface their own problem', () => {
  const g = foundationPoleGeometry({}, lfPole);
  assert.ok(g.problems.some((p) => p.code === 'pole_height_unavailable'));
  assert.ok(g.problems.some((p) => p.code === 'pole_depth_unavailable'));
});
ok('H8 authored shape wins over catalog; unknown strings carry verbatim unvalidated', () => {
  const authored = foundationPoleGeometry({ ...good, pole_shape: 'elliptical' }, lfPole);
  assert.equal(authored.pole_shape, 'elliptical');
  assert.equal(authored.pole_shape_known, true);
  const weird = foundationPoleGeometry({ ...good, pole_shape: 'hexagonal' }, lfPole);
  assert.equal(weird.pole_shape, 'hexagonal');
  assert.equal(weird.pole_shape_known, false);
  const catalog = foundationPoleGeometry(good, lfPole);
  assert.equal(catalog.pole_shape, 'round');
  assert.equal(catalog.sources.shape, 'catalog');
});
ok('H9 a non-string shape recording is malformed authored data', () => {
  const g = foundationPoleGeometry({ ...good, pole_shape: 42 }, lfPole);
  assert.ok(g.problems.some((p) => p.code === 'pole_shape_unavailable'));
});
// ---- pricing: per-LF --------------------------------------------------------
ok('L1 per-LF pricing bills required/12 times the catalog rate', () => {
  // 156in = 13LF x $20 = $260
  const r = calcPoles([good], inv);
  assert.equal(r.poles[0].pole_cost, 260);
  assert.equal(r.poles[0].total_cost, 260);
  assert.equal(r.poles[0].required_length_inches, 156);
});
ok('L2 a custom cost-per-unit override wins over the catalog rate', () => {
  const r = calcPoles([{ ...good, custom_cost_per_unit: 25 }], inv);
  assert.equal(r.poles[0].pole_cost, 325);
});
ok('L3 missing price holds with pole_price_unavailable — never silently zero', () => {
  const r = calcPoles([good], [{ ...lfPole, cost_per_unit: undefined }]);
  assert.ok(codes(r).includes('pole_price_unavailable'));
  assert.equal(r.poles[0].pole_cost, undefined);
});
// ---- pricing: stock mode ----------------------------------------------------
ok('S1 stock pricing bills whole pieces — ceil(required/stock length)', () => {
  // 156in / 240in stock = 1 piece x $180
  const r = calcPoles([{ ...good, pole_id: 'p2' }], inv);
  assert.equal(r.poles[0].stock_pieces, 1);
  assert.equal(r.poles[0].pole_cost, 180);
});
ok('S2 a pole longer than one stick bills multiple whole pieces', () => {
  // height 400 + emb 100 = 500in; ceil(500/240)=3 pieces x $180 = 540
  const r = calcPoles([{ ...good, pole_id: 'p2', height_inches: 400, embedment_inches: 100 }], inv);
  assert.equal(r.poles[0].stock_pieces, 3);
  assert.equal(r.poles[0].pole_cost, 540);
});
ok('S3 an exact multiple bills exactly — no phantom extra piece', () => {
  // 480in = exactly 2 sticks
  const r = calcPoles([{ ...good, pole_id: 'p2', height_inches: 440, embedment_inches: 40 }], inv);
  assert.equal(r.poles[0].stock_pieces, 2);
});
// ---- painting ---------------------------------------------------------------
ok('P1 painting prices the WHOLE billed stick at cost+labor x size multiplier', () => {
  // 13LF x (3.5+2.5) x 1.25 (4in width -> 4in mult 1.0? no — width 4 -> key 4in -> 1.0)
  const r = calcPoles([{ ...good, include_pole_painting: true }], inv, {});
  const width4 = r.poles[0].pole_painting_cost;
  assert.ok(width4 > 0);
  // 4in width -> multiplier 1.0: 13 x 6 x 1.0 = 78
  assert.equal(width4, 78);
});
ok('P2 width selects the correct size multiplier band', () => {
  // 6in width stock pole: mult 1.25 -> 13LF x 6 x 1.25 = 97.5
  const r = calcPoles([{ ...good, pole_id: 'p2', include_pole_painting: true }], inv, {});
  assert.equal(r.poles[0].pole_painting_cost, 97.5);
});
ok('P3 settings override the default painting rates', () => {
  const r = calcPoles([{ ...good, include_pole_painting: true }], inv, {
    pole_paint_cost_per_lf: 5, pole_paint_labor_per_lf: 5, pole_paint_size_multiplier_4in: 2,
  });
  assert.equal(r.poles[0].pole_painting_cost, 13 * 10 * 2);
});
// ---- catalog gates ------------------------------------------------------------
ok('G1 unassigned/unavailable/ambiguous/type-mismatch all hold', () => {
  assert.ok(codes(calcPoles([{ ...good, pole_id: undefined }], inv)).includes('catalog_item_unassigned'));
  assert.ok(codes(calcPoles([{ ...good, pole_id: 'nope' }], inv)).includes('catalog_item_unavailable'));
  assert.ok(codes(calcPoles([good], [lfPole, lfPole, stockPole].map((x, i) => ({ ...x, id: i < 2 ? 'p1' : 'p2' })))).includes('catalog_item_ambiguous'));
  assert.ok(codes(calcPoles([good], [{ ...lfPole, material_type: 'brick' }])).includes('catalog_item_type_mismatch'));
});
ok('G2 inactive/deleted catalog rows hold with lifecycle codes', () => {
  assert.ok(codes(calcPoles([good], [{ ...lfPole, show_in_foundation: false }])).includes('catalog_item_inactive'));
  assert.ok(codes(calcPoles([good], [{ ...lfPole, deleted: true }])).includes('catalog_item_deleted'));
});
// ---- legacy fail-closed (CMP-E01) ---------------------------------------------
ok('E1 a legacy-item-origin row never prices — migrate or remove', () => {
  const r = calcPoles([{ ...good, pole_origin: 'legacy_item' }], inv);
  assert.ok(codes(r).includes('pole_legacy_representation'));
  assert.equal(r.poles[0].pole_cost, undefined);
});
// ---- signs (O-063/O-066) -------------------------------------------------------
ok('N1 sign costs sum exactly once into the pole total', () => {
  const r = calcPoles([{ ...good, signs: [{ unit_cost: 100, hardware_cost: 20, labor_cost: 30 }] }], inv);
  assert.equal(r.poles[0].total_sign_cost, 150);
  assert.equal(r.poles[0].total_cost, 260 + 150);
});
ok('N2 a display_only linked sign is excluded from charges but still renders', () => {
  const r = calcPoles([{ ...good, signs: [{ unit_cost: 100, display_only: true }, { unit_cost: 50 }] }], inv);
  assert.equal(r.poles[0].total_sign_cost, 50);
});
ok('N3 several signs sum all their components', () => {
  const r = calcPoles([{ ...good, signs: [{ unit_cost: 10 }, { unit_cost: 20, waste_cost: 5 }] }], inv);
  assert.equal(r.poles[0].total_sign_cost, 35);
});
// defect red-tests: malformed sign money must HOLD the pole with a diagnostic —
// never a silent drop out of total_cost (O-066).
ok('X1 a sign with a missing unit_cost holds the whole pole with a diagnostic', () => {
  const r = calcPoles([{ ...good, signs: [{ hardware_cost: 20 }] }], inv);
  assert.equal(r.poles[0].total_cost, undefined);
  assert.ok(codes(r).some((c) => c.includes('sign')));
});
ok('X2 a sign with a malformed component holds the whole pole with a diagnostic', () => {
  const r = calcPoles([{ ...good, signs: [{ unit_cost: 100, labor_cost: 'abc' }] }], inv);
  assert.equal(r.poles[0].total_cost, undefined);
  assert.ok(codes(r).some((c) => c.includes('sign')));
});
ok('X3 a sign with a negative cost component holds the whole pole with a diagnostic', () => {
  const r = calcPoles([{ ...good, signs: [{ unit_cost: -5 }] }], inv);
  assert.equal(r.poles[0].total_cost, undefined);
});
ok('X4 a valid pole with NO signs prices normally — the gate is not overzealous', () => {
  const r = calcPoles([good], inv);
  assert.equal(r.poles[0].total_sign_cost, 0);
  assert.equal(r.poles[0].total_cost, 260);
});
// ---- snapshot holding -----------------------------------------------------------
ok('W1 with an explicit snapshot the held pole keeps the saved money fields', () => {
  const saved = [{ ...good, pole_cost: 240, total_cost: 240, pole_name: '4in round steel' }];
  const r = calcPoles(
    [{ ...good, pole_id: 'nope' }],
    inv,
    {},
    { savedPoles: saved },
  );
  assert.equal(r.poles[0].pole_cost, 240);
  assert.equal(r.poles[0].total_cost, 240);
});
// ---- feasible-dimension suggestions (O-115) ---------------------------------------
ok('F1 feasible dims follow the documented embedment domain — height/3, ceiled', () => {
  const s = suggestFeasibleDimensions({ height_inches: 120 });
  assert.equal(s.available, true);
  assert.equal(s.embedment_inches, 40);
  assert.ok(/embedment/.test(s.governing));
});
ok('F2 shaft diameter clears twice the pole diameter when known', () => {
  const s = suggestFeasibleDimensions({ height_inches: 120, diameter_inches: 4 });
  assert.equal(s.shaft_diameter_inches, 8);
});
ok('F3 no positive height means no suggestion — never a fabricated dimension', () => {
  assert.equal(suggestFeasibleDimensions({}).available, false);
});

console.log(`foundation-pole-calc passed=${passed} failed=${failed}`);
if (failed) process.exitCode = 1;
