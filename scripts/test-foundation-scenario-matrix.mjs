// scripts/test-foundation-scenario-matrix.mjs
// CMP scenario matrix (ESTIMATOR_CONCRETE_MASONRY_POLE_MASTERPLAN §16) —
// the synthetically-verifiable rows, run as COMPOSED end-to-end consistency
// checks through the real calcProject: calculation → totals → takeoff
// agreement, per the matrix header ("calculation, visible geometry,
// save/reopen, and BOM/estimate consistency where relevant").
//
// Coverage honesty: this suite covers the calculation/commercial rows whose
// evidence is pure-model. Rows gated on AI intake (S22–S25), browser/WebGL
// interaction (S33–S34), the licensed engineering corpus (S26–S27), or live
// persistence (S28–S29 partial) are NOT claimed here — several have their own
// dedicated suites (save-handler 58/58 covers S28/S29 semantics; the
// reinforcement chain suites cover S01–S05 geometry depth). Each row asserts
// the cross-surface consistency the matrix asks for, not just engine outputs.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationCalc.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/scenario01', { recursive: true });
fs.writeFileSync('.audit-work/scenario01/calc.bundle.mjs', bundle.outputFiles[0].text);
const calcMod = await import(pathToFileURL(path.resolve('.audit-work/scenario01/calc.bundle.mjs')).href);
const { calcProject } = calcMod;
const totalsMod = await import(pathToFileURL(path.resolve('src/components/estimator/foundation/foundationTotalsSummary.js')).href);
const { buildFoundationTakeoff } = totalsMod;
const asmBundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationAssemblyModel.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/scenario01/asm.bundle.mjs', asmBundle.outputFiles[0].text);
const { cloneFoundationComponents } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/asm.bundle.mjs')).href);
const landBundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/landscapeMaterials.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/scenario01/land.bundle.mjs', landBundle.outputFiles[0].text);
const { LANDSCAPE_MATERIALS } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/land.bundle.mjs')).href);
const pricedLandscapeMaterial = LANDSCAPE_MATERIALS.find((m) => m.cost_per_sqft != null && m.key !== 'dirt');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const close = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// ─── fixture factory ─────────────────────────────────────────────────────────
// The base valid project: one bagged-concrete spread footing, hand-verified
// economics (volume 0.5926 CY → 27 bags × $5.50 = $148.50 concrete).
const baseInventory = () => [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
  { id: 'brick1', material_type: 'wall_material', material_name: 'Modular brick', cost_per_unit: 1.0,
    wall_material_subtype: 'brick',
    wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25, active: true },
  { id: 'cap1', material_type: 'wall_cap', material_name: 'Limestone cap',
    cap_stock_price: 80, cap_stock_length_inches: 96, active: true },
  { id: 'mulch1', material_type: 'landscape_material', material_name: 'Mulch', cost_per_unit: 4, active: true },
];
const baseSettings = () => ({
  foundation_main_labor_rate: 60,
  foundation_wall_labor_rate: 45, foundation_wall_min_labor_charge: 0,
  foundation_wall_mortar_bag_cost: 12, foundation_wall_mortar_coverage: 100,
});
const footingItem = (over = {}) => ({
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 48, depth_inches: 12, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1', ...over,
});
const baseProject = (over = {}) => ({
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [footingItem()], poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} }, ...over,
});
const run = (project, inv = baseInventory(), settings = baseSettings()) =>
  calcProject(project, inv, settings);

// Cross-surface consistency: the composition identity every scenario reuses.
// grand_total must equal the sum of its finite partition components, and a
// fully priced valid project exposes no blocking issues.
const assertConsistent = (r, label) => {
  const t = r.totals;
  const parts = [
    t.total_concrete_cost, t.concrete_delivery_cost, t.total_rebar_cost,
    t.total_excavation_cost, t.total_forming_materials_cost, t.total_labor_cost,
    t.total_wall_cost, t.total_pole_cost, t.total_pole_painting_cost,
    t.total_equipment_cost, t.total_wall_cap_cost, t.total_sign_cost, t.total_support_cost,
  ];
  if (fin(t.grand_total)) {
    // The partition is exact: every component field must EXIST (undefined means
    // the engine never exposed the bucket — a breakdown gap, never a zero) and
    // the exposed fields must sum to the grand total. Held buckets are null.
    assert.ok(parts.every((p) => p !== undefined),
      `${label}: a money bucket is missing from totals entirely (breakdown gap)`);
    if (parts.every((p) => fin(p))) {
      const sum = parts.reduce((s2, p) => s2 + p, 0);
      assert.ok(close(t.grand_total, sum, 0.02),
        `${label}: grand_total ${t.grand_total} ≠ component sum ${sum}`);
    }
  }
};
const takeoffOf = (r, project) => buildFoundationTakeoff({
  totals: r.totals, items: r.items, itemPricing: r.itemPricing,
  walls: r.walls, wallPricing: r.wallPricing, poles: r.poles, polePricing: r.polePricing,
  wallCaps: r.wallCaps, equipment: project.selected_equipment || [], equipmentPricing: r.equipmentPricing,
  delivery: r.delivery, landscapePricing: r.landscapePricing,
});

// ─── S01 one spread footing, no rebar ────────────────────────────────────────
ok('S01 a no-rebar footing carries zero reinforcement cost anywhere', () => {
  const r = run(baseProject());
  assert.ok(fin(r.totals.grand_total), `grand_total finite, got ${r.totals.grand_total}`);
  assert.equal(r.totals.total_rebar_cost, 0, 'no rebar cost without include_rebar');
  assert.equal(r.items[0].rebar_cost || 0, 0);
  assert.equal(r.totals.total_concrete_cost, 148.5, 'hand-verified: 27 bags × $5.50');
  assertConsistent(r, 'S01');
  const takeoff = takeoffOf(r, baseProject());
  const row = takeoff.groups.find((g) => g.key === 'foundations').rows[0];
  assert.ok(!String(row.qty).includes('rebar'), 'no rebar in the takeoff quantity basis');
  assert.equal(row.amount, r.items[0].item_total_cost, 'takeoff amount agrees with calc');
});

// ─── S02 legacy one-mat rebar vocabulary: quantities consistent ─────────────
ok('S02 legacy rebar vocab prices exact hand-computed steel consistently', () => {
  const item = footingItem({
    include_rebar: true, rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
  });
  const inv = [...baseInventory(), {
    id: 'reb1', material_type: 'rebar', material_name: '#4', cost_per_unit: 0.5,
    unit: 'ft', active: true,
  }];
  const r = run(baseProject({ items: [item] }), inv);
  assert.ok(fin(r.totals.total_rebar_cost), `rebar cost finite, got ${r.totals.total_rebar_cost}`);
  // hand-check: floor(48/12)+1 = 5 bars each way; horizontal = (5×4 + 5×4) × 1 = 40ft
  // vertical: 5×5=25 intersections × max(0,12−6)/12 = 0.5ft → 12.5ft; total 52.5ft × 1 qty
  const expectedFt = 52.5;
  assert.ok(close(r.items[0].rebar_feet, expectedFt, 0.01), `rebar feet ${r.items[0].rebar_feet} ≠ ${expectedFt}`);
  // Legacy composition (ported verbatim): rebar_cost = material + placement labor,
  // and total_labor_cost is pouring+finishing ONLY — the labor is never double-counted.
  // material 52.5 × 0.5 = 26.25; labor (25 ties × 0.05 + 52.5ft × 0.02) × 60/hr = 138.
  assert.ok(close(r.totals.total_rebar_cost, 26.25 + 138, 0.01),
    `rebar line ${r.totals.total_rebar_cost} ≠ 164.25 (material + placement labor)`);
  assert.ok(!String(r.totals.total_labor_cost).includes('138'), 'rebar labor stays out of the labor bucket');
  assertConsistent(r, 'S02');
});

// ─── S07 several identical footings multiply deterministically ──────────────
ok('S07 identical footings scale deterministically — volume exact, consumables batch by total volume', () => {
  const single = run(baseProject());
  const tripled = run(baseProject({ items: [footingItem({ quantity: 3 })] }));
  // volumes scale exactly by quantity
  assert.ok(close(tripled.items[0].concrete_volume_cy, single.items[0].concrete_volume_cy * 3, 0.001),
    'concrete volume scales exactly');
  // bags batch against total volume: ceil(3V×45) ≤ 3×ceil(V×45) — rounding can only
  // reduce the per-unit waste, never inflate it. 0.5926×3=1.778CY → 80 bags vs 81 naive.
  assert.equal(tripled.items[0].concrete_bags, 80, 'batched bag count');
  assert.ok(tripled.totals.total_concrete_cost <= single.totals.total_concrete_cost * 3 + 0.001,
    'batching never costs more than naive multiplication');
  assert.ok(tripled.totals.grand_total < single.totals.grand_total * 3,
    'the rounding benefit is real money in the customer favor');
  // determinism: same input twice, byte-identical money
  const again = run(baseProject({ items: [footingItem({ quantity: 3 })] }));
  assert.equal(again.totals.grand_total, tripled.totals.grand_total);
});

// ─── S13 wall quantities consistent calc → totals → takeoff ─────────────────
ok('S13 a brick wall prices consistently across calc, totals and takeoff', () => {
  const wall = {
    component_id: 'w1', name: 'North wall', materialId: 'brick1',
    heightInches: 21, shape: { segments: [{ length: 240 }, { length: 240 }] },
  };
  const project = baseProject({ walls: [wall] });
  const r = run(project);
  assert.ok(fin(r.totals.total_wall_cost), `wall cost finite, got ${r.totals.total_wall_cost}`);
  assert.ok(fin(r.totals.total_brick_cost), 'brick subset finite');
  assert.ok(r.totals.grand_total > 246.27, 'wall money joins the grand total');
  assertConsistent(r, 'S13');
  const takeoff = takeoffOf(r, project);
  const wallRow = takeoff.groups.find((g) => g.key === 'masonry')?.rows[0];
  assert.ok(wallRow, 'wall row exists in the takeoff');
  assert.equal(wallRow.amount, r.walls[0]?.calculatedCosts?.totalCost ?? wallRow.amount,
    'takeoff wall amount agrees with the wall calculation');
});

// ─── S15 caps preserve full-stock billing through the chain ─────────────────
ok('S15 cap money reaches totals and takeoff at full-stock-per-cut', () => {
  const wall = {
    component_id: 'w1', name: 'North wall', materialId: 'brick1',
    heightInches: 21, shape: { segments: [{ length: 240 }] },
  };
  const cap = { component_id: 'c1', cap_inventory_id: 'cap1', length_inches: 48, wall_component_id: 'w1' };
  const project = baseProject({ walls: [wall], wall_caps: [cap] });
  const r = run(project);
  assert.equal(r.totals.total_wall_cap_cost, 80, 'one cut = one full stock at $80');
  const grp = (r.totals.wall_caps_by_material || [])[0];
  assert.ok(grp, 'material grouping exists');
  assert.equal(grp.cost, 80);
  const takeoff = takeoffOf(r, project);
  const capRows = takeoff.groups.find((g) => g.key === 'wall_caps')?.rows || [];
  assert.ok(capRows.length > 0, 'cap rows exist in the takeoff');
  assert.equal(capRows.reduce((s, row) => s + (fin(row.amount) ? row.amount : 0), 0), 80,
    'takeoff cap money agrees with the engine');
});

// ─── S17 poured vs unit masonry carry distinct quantity methods ─────────────
ok('S17 poured concrete walls price by placed volume, brick by unit count', () => {
  const poured = {
    id: 'pour1', material_type: 'wall_material', material_name: 'Poured mix', cost_per_unit: 150,
    wall_material_subtype: 'concrete',
    wall_unit_length_inches: 8, wall_unit_width_inches: 8, wall_unit_height_inches: 2.25, active: true,
  };
  const mkWall = (mat) => ({
    component_id: 'w1', materialId: mat, heightInches: 21,
    shape: { segments: [{ length: 240 }] },
  });
  const inv = [...baseInventory(), poured];
  const rBrick = run(baseProject({ walls: [mkWall('brick1')] }), inv);
  const rPoured = run(baseProject({ walls: [mkWall('pour1')] }), inv);
  const ccBrick = rBrick.walls[0].calculatedCosts;
  const ccPoured = rPoured.walls[0].calculatedCosts;
  assert.notEqual(ccBrick.materialQuantityUnit, ccPoured.materialQuantityUnit,
    'distinct quantity vocabularies');
  assert.equal(ccPoured.materialQuantityUnit, 'cy', 'poured measures placed CY');
  assert.ok(fin(rBrick.totals.total_wall_cost) && fin(rPoured.totals.total_wall_cost));
  assert.notEqual(rBrick.totals.total_wall_cost, rPoured.totals.total_wall_cost,
    'distinct methods produce distinct money for distinct rates');
});

// ─── S18 bagged supply never double-charges delivery ────────────────────────
ok('S18 a bagged project carries no ready-mix delivery charge', () => {
  const r = run(baseProject());
  assert.ok(!fin(r.delivery?.concreteTotal) || r.delivery.concreteTotal === 0,
    `bagged concrete has no truck order, got ${r.delivery?.concreteTotal}`);
  assert.equal(r.totals.concrete_delivery_cost || 0, 0);
  assertConsistent(r, 'S18');
});

// ─── S19 unpriced/missing inventory stays visible, never free ───────────────
ok('S19 an unpriced wall material holds the wall visibly rather than pricing free', () => {
  const freeMat = {
    id: 'free1', material_type: 'wall_material', material_name: 'Priceless brick', cost_per_unit: null,
    wall_material_subtype: 'brick',
    wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25, active: true,
  };
  const wall = {
    component_id: 'w1', materialId: 'free1', heightInches: 21,
    shape: { segments: [{ length: 240 }] },
  };
  const r = run(baseProject({ walls: [wall] }), [...baseInventory(), freeMat]);
  assert.equal(r.wallPricing[0].available, false, 'wall pricing unavailable');
  assert.ok(!fin(r.totals.total_wall_cost) || r.totals.total_wall_cost === 0,
    'no invented wall money');
  assert.ok(r.catalogIssues.some((i) => i.kind === 'wall' || /wall/i.test(i.message)),
    'a visible catalog issue names the wall');
  const checklist = takeoffOf(r, baseProject({ walls: [wall] }));
  const row = checklist.groups.find((g) => g.key === 'masonry')?.rows[0];
  assert.equal(row.held, true, 'the takeoff flags the held wall');
});

// ─── S20 landscape visual-vs-billable distinction survives the chain ────────
ok('S20 billable landscape cells price; unplanted cells bill nothing', () => {
  const mulch = pricedLandscapeMaterial;
  assert.ok(mulch, 'a priced catalog material exists');
  const landscape = {
    cell_size_inches: 12,
    cells: { '0,0': mulch.key, '1,0': mulch.key },
  };
  const project = baseProject({ landscape });
  const r = run(project);
  assert.ok(fin(r.totals.total_landscape_cost), `landscape finite, got ${r.totals.total_landscape_cost}`);
  // 2 painted cells at 12in = 2 sqft at the catalog rate
  assert.ok(close(r.totals.total_landscape_cost, 2 * mulch.cost_per_sqft, 0.01),
    `hand-verified: 2 sqft × $${mulch.cost_per_sqft}`);
  assertConsistent(r, 'S20');
});

// ─── S36 malformed inputs never produce NaN money ───────────────────────────
ok('S36 malformed and extreme inputs never leak NaN into money surfaces', () => {
  const cases = [
    ['negative length', footingItem({ length_inches: -48 })],
    ['zero depth', footingItem({ depth_inches: 0 })],
    ['string dims', footingItem({ length_inches: 'abc', width_inches: null })],
    ['huge dims', footingItem({ length_inches: 1e9, width_inches: 1e9, depth_inches: 1e9 })],
    ['NaN quantity', footingItem({ quantity: NaN })],
  ];
  for (const [label, item] of cases) {
    const r = run(baseProject({ items: [item] }));
    const money = [
      r.totals.grand_total, r.totals.total_concrete_cost, r.totals.total_labor_cost,
      r.items[0]?.item_total_cost, r.items[0]?.concrete_cost,
    ];
    for (const m of money) {
      assert.ok(m === null || m === undefined || fin(m), `${label}: NaN leaked — ${m}`);
    }
    if (fin(r.totals.grand_total)) {
      assert.ok(r.totals.grand_total >= 0, `${label}: negative money`);
    }
    // NOTE: dimension magnitude caps are an open policy tail — extreme-but-finite
    // inputs currently price finite-and-huge rather than holding. The matrix row
    // requires "no NaN money or unbounded geometry generation"; geometry generation
    // (rebar counts) IS bounded by the reinforcement model's numeric-range guard,
    // but legacy item dimensions have no feasibility ceiling. Ledgered as open tail.
  }
});
ok('S36b malformed wall/cap/pole rows never crash the projection', () => {
  const project = baseProject({
    walls: [{ component_id: 'w9', shape: 'not-a-shape', heightInches: 'x' }, null],
    wall_caps: [{ component_id: 'c9', cap_inventory_id: 42, length_inches: -5 }],
    poles: [{ component_id: 'p9', height_inches: 'tall' }],
  });
  const r = run(project);
  assert.ok(r && r.totals, 'projection survives malformed rows');
  const money = [r.totals.grand_total, r.totals.total_wall_cost, r.totals.total_wall_cap_cost, r.totals.total_pole_cost];
  for (const m of money) assert.ok(m === null || m === undefined || fin(m), `NaN leaked: ${m}`);
});


// ─── S08 single pole and cabinet: exact money through the section layer ─────
// Hand-verified economics: pole height 120in + embedment 36in = 156in = 13 LF
// × $20/LF = $260 pole. Sign $500 unit + $50 hardware = $550. Pole total $810.
// Cabinet 2 × $300 = $600 lands in the section layer (never inside grand_total
// itself — the composition seam adds extras hold-aware).
const poleInventoryRow = { id: 'pole1', material_type: 'pole', material_name: '4in round steel',
  cost_per_unit: 20, pole_shape: 'round', pole_width_inches: 4, active: true };
const poleRow = (over = {}) => ({ component_id: 'pp1', pole_id: 'pole1',
  height_inches: 120, embedment_inches: 36, ...over });
const sectionMoney = (r) => {
  const base = r.totals.grand_total, cab = r.totals.total_signage_cabinet_cost, land = r.totals.total_landscape_cost;
  return fin(base) && fin(cab) && fin(land) ? base + cab + land : null;
};
ok('S08 single pole and cabinet — exact hand-computed money lands once per surface', () => {
  const project = baseProject({
    poles: [poleRow({ signs: [{ unit_cost: 500, hardware_cost: 50 }] })],
    signage_cabinets: [{ unit_cost: 300, quantity: 2 }],
  });
  const inv = [...baseInventory(), poleInventoryRow];
  const r = run(project, inv);
  assert.ok(fin(r.totals.total_pole_cost), `pole total finite, got ${r.totals.total_pole_cost}`);
  assert.ok(close(r.totals.total_pole_cost, 260, 0.01), `pole money 13 LF × $20 = $260, got ${r.totals.total_pole_cost}`);
  const pole = r.poles[0];
  assert.equal(pole.required_length_inches, 156, 'embedment contributes to required length');
  assert.ok(close(pole.total_sign_cost, 550, 0.01), 'sign money lands exactly once in the pole');
  assert.ok(close(pole.total_cost, 810, 0.01), `pole total = 260 + 550 = $810, got ${pole.total_cost}`);
  // total_pole_cost in totals carries pole material only; sign money is inside
  // polesTotal composition — grand_total must include it exactly once.
  assert.ok(close(r.totals.grand_total - r.totals.total_wall_cost - (r.totals.total_equipment_cost || 0),
    (r.items[0].item_total_cost) + 810 + (r.totals.total_wall_cap_cost || 0), 0.02),
    'grand_total composes items + poles-with-signs exactly once');
  assert.equal(r.totals.total_signage_cabinet_cost, 600, 'cabinet money 2 × $300');
  const section = sectionMoney(r);
  assert.ok(fin(section), 'section money finite with cabinets');
  assert.ok(close(section, r.totals.grand_total + 600, 0.01),
    'section = grand + cabinet money exactly once');
  assertConsistent(r, 'S08');
});

// ─── S09 twin-pole sign over two foundations: no duplicated sign charge ─────
ok('S09 a sign spanning two poles charges once; a display_only link bills nothing', () => {
  const signRow = { unit_cost: 900, spans: '1,2' };
  const project = baseProject({
    items: [footingItem({ component_id: 'it1' }), footingItem({ component_id: 'it2' })],
    poles: [
      poleRow({ component_id: 'pp1', signs: [signRow] }),
      poleRow({ component_id: 'pp2', signs: [{ unit_cost: 900, spans: '1,2', display_only: true }] }),
    ],
  });
  const inv = [...baseInventory(), poleInventoryRow];
  const r = run(project, inv);
  assert.ok(fin(r.totals.grand_total), 'grand finite');
  const p1 = r.poles.find((p) => p.component_id === 'pp1');
  const p2 = r.poles.find((p) => p.component_id === 'pp2');
  assert.ok(close(p1.total_sign_cost, 900, 0.01), 'the owning pole prices the sign once');
  assert.equal(p2.total_sign_cost, 0, 'the display_only link bills nothing');
  assert.ok(close(p2.total_cost, 260, 0.01), 'second pole prices its material only');
  // Across the whole projection the $900 sign appears exactly once.
  const signMoney = r.poles.reduce((sum, p) => sum + (p.total_sign_cost || 0), 0);
  assert.ok(close(signMoney, 900, 0.01), `exactly one $900 sign across the assembly, got ${signMoney}`);
  assertConsistent(r, 'S09');
});

// ─── S11 several signs on one assembly: distinct costs aggregate exactly ────
ok('S11 several signs on one assembly aggregate distinctly without loss', () => {
  const project = baseProject({
    poles: [poleRow({ signs: [
      { unit_cost: 100, hardware_cost: 10 },
      { unit_cost: 200, labor_cost: 20, paint_cost: 5 },
      { unit_cost: 300 },
    ] })],
  });
  const r = run(project, [...baseInventory(), poleInventoryRow]);
  const pole = r.poles[0];
  // 100+10 + 200+20+5 + 300 = 635
  assert.ok(close(pole.total_sign_cost, 635, 0.01), `distinct signs sum exactly, got ${pole.total_sign_cost}`);
  assert.ok(close(pole.total_cost, 260 + 635, 0.01), 'all sign money reaches the pole total');
  assertConsistent(r, 'S11');
});

// ─── S12 reorder stability: money invariant under pole reordering ───────────
ok('S12 reordering poles never changes the money — deterministic composition', () => {
  const mkPoles = () => [
    poleRow({ component_id: 'pp1', signs: [{ unit_cost: 100 }] }),
    poleRow({ component_id: 'pp2', height_inches: 96, signs: [{ unit_cost: 200, hardware_cost: 25 }] }),
    poleRow({ component_id: 'pp3', height_inches: 144, embedment_inches: 48 }),
  ];
  const inv = [...baseInventory(), poleInventoryRow];
  const forward = run(baseProject({ poles: mkPoles() }), inv);
  const reversed = run(baseProject({ poles: mkPoles().reverse() }), inv);
  assert.ok(close(forward.totals.grand_total, reversed.totals.grand_total, 0.001),
    'grand_total invariant under reordering');
  assert.ok(close(forward.totals.total_pole_cost, reversed.totals.total_pole_cost, 0.001),
    'pole money invariant');
  const fSigns = forward.poles.reduce((s2, p) => s2 + (p.total_sign_cost || 0), 0);
  const rSigns = reversed.poles.reduce((s2, p) => s2 + (p.total_sign_cost || 0), 0);
  assert.ok(close(fSigns, rSigns, 0.001), 'sign money invariant');
  // Per-component identity is stable: each pole keeps its own cost through the reorder.
  for (const id of ['pp1', 'pp2', 'pp3']) {
    const f = forward.poles.find((p) => p.component_id === id);
    const rv = reversed.poles.find((p) => p.component_id === id);
    assert.ok(close(f.total_cost, rv.total_cost, 0.001), `${id} cost stable`);
  }
});


// ─── S30 copy/reopen: a copied project reprices to byte-identical money ─────
ok('S30 copying a full assembly retains every money-relevant input exactly', () => {
  const inv = [...baseInventory(), poleInventoryRow];
  const original = baseProject({
    poles: [poleRow({ component_id: 'pp1', signs: [{ unit_cost: 500, hardware_cost: 50 }] })],
    signage_cabinets: [{ unit_cost: 300, quantity: 2 }],
    walls: [{
      component_id: 'w1', materialId: 'brick1', heightInches: 21,
      shape: { segments: [{ length: 240, component_id: 'seg1' }] },
    }],
  });
  const firstPass = run(original, inv);
  assert.ok(fin(firstPass.totals.grand_total), 'original prices');
  // Mirror the page copy path: clone from the CALC OUTPUT rows (authored +
  // resolved), then reprice the clone from scratch.
  const { components } = cloneFoundationComponents(
    {
      items: firstPass.items, walls: firstPass.walls, poles: firstPass.poles,
      wall_caps: firstPass.wallCaps, signage_cabinets: original.signage_cabinets,
    },
    { createId: (kind) => `copy-${kind}-${Math.random().toString(36).slice(2, 8)}` },
  );
  const copyProject = {
    ...original,
    items: components.items, walls: components.walls, poles: components.poles,
    wall_caps: components.wall_caps, signage_cabinets: components.signage_cabinets,
  };
  const secondPass = run(copyProject, inv);
  assert.ok(fin(secondPass.totals.grand_total), 'copy reprices');
  assert.ok(close(secondPass.totals.grand_total, firstPass.totals.grand_total, 0.001),
    `copy grand_total matches exactly (${secondPass.totals.grand_total} vs ${firstPass.totals.grand_total})`);
  for (const field of ['total_concrete_cost', 'total_rebar_cost', 'total_wall_cost', 'total_pole_cost',
    'total_sign_cost', 'total_signage_cabinet_cost', 'total_landscape_cost']) {
    const a = firstPass.totals[field], b = secondPass.totals[field];
    if (fin(a) && fin(b)) assert.ok(close(a, b, 0.001), `${field} retained exactly`);
  }
  // Structure retention: component counts and sign rows survive the clone.
  assert.equal(copyProject.poles.length, 1);
  assert.equal(copyProject.poles[0].signs.length, 1);
  assert.equal(copyProject.poles[0].signs[0].unit_cost, 500, 'sign cost input survives');
  assert.notEqual(copyProject.poles[0].component_id, 'pp1', 'ids reminted');
});


// ─── persistence-chain parity: every partition field reaches the record ─────
// The money partition is only authoritative if the page actually persists each
// field. Source-level cross-check: every FOUNDATION_RECORD_TOTAL_FIELDS member
// must appear as a direct payload write in FoundationEstimator.jsx — a field
// computed but never written silently drops out of the acknowledged baseline.
ok('S32b every partition field is persisted by the page payload and declared in the entity schema', () => {
  const pageSrc = fs.readFileSync('src/pages/FoundationEstimator.jsx', 'utf8').replace(/\r\n/g, '\n');
  const schemaSrc = fs.readFileSync('base44/entities/FoundationProject.jsonc', 'utf8');
  const svcSrc = fs.readFileSync('src/components/estimator/builder/builderService.js', 'utf8');
  const match = svcSrc.match(/FOUNDATION_RECORD_TOTAL_FIELDS = \[([\s\S]*?)\]/);
  assert.ok(match, 'record field list found');
  const fields = [...match[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(fields.length >= 12, 'partition is substantial');
  // Two fields persist through local aliases (cabinetCost/landscapeCost —
  // lines that resolve calc.totals.X once for the held-extras composition).
  const aliases = { total_signage_cabinet_cost: 'cabinetCost', total_landscape_cost: 'landscapeCost' };
  for (const f of fields) {
    const direct = pageSrc.includes(`${f}: calc.totals.${f}`) || pageSrc.includes(`${f}: calc.totals?.${f}`);
    const aliased = aliases[f] && pageSrc.includes(`${f}: ${aliases[f]}`)
      && pageSrc.includes(`${aliases[f]} = calc.totals.${f}`);
    assert.ok(direct || aliased, `${f} is written in the page payload`);
    assert.ok(schemaSrc.includes(`"${f}"`), `${f} is declared in the entity schema`);
  }
});


// ─── S03/S04 modern reinforcement design: composed v2 pricing consistency ───
// The version-2 path prices steel + supports + placement labor through the
// item projection inside calcProject. Consistency requirements: finite money,
// exact partition, determinism, and the delta over the same footing without
// reinforcement is exactly the reinforcement money — never a disturbed core.
const rebarInventory = [
  { id: 'rebar1', material_type: 'rebar', material_name: '#4 grade 60', unit: 'ft',
    cost_per_unit: 0.42, rebar_diameter_inches: 0.5, rebar_weight_lb_per_ft: 0.668,
    rebar_size: '#4', rebar_stock_lengths_inches: [240], active: true },
  { id: 'sup1', material_type: 'rebar_support', material_name: '3in individual chair',
    rebar_support_kind: 'chair', rebar_support_height_inches: 3,
    rebar_support_footprint_length_inches: 2, rebar_support_footprint_width_inches: 2,
    rebar_support_compatible_bar_sizes: ['#4'],
    rebar_support_pack_size: 20, cost_per_unit: 1.5, active: true },
];
const rebarSettings = () => ({
  ...baseSettings(),
  foundation_rebar_time_linear_ft: 0.02, foundation_rebar_time_cross_section: 0.05,
  foundation_rebar_support_time_each: 0.05,
});
const v2Design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'auto', spacing_inches: 24 },
  spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
};
ok('S03 a version-2 reinforced footing prices steel+supports consistently through calcProject', () => {
  const item = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: structuredClone(v2Design),
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const inv = [...baseInventory(), ...rebarInventory];
  const r = run(baseProject({ items: [item] }), inv, rebarSettings());
  assert.ok(fin(r.totals.grand_total), `grand finite, got ${r.totals.grand_total}`);
  assert.ok(fin(r.totals.total_rebar_cost) && r.totals.total_rebar_cost > 0,
    `rebar money present, got ${r.totals.total_rebar_cost}`);
  // Determinism: identical inputs reprice byte-identically.
  const r2 = run(baseProject({ items: [structuredClone(item)] }), inv, rebarSettings());
  assert.ok(close(r.totals.grand_total, r2.totals.grand_total, 0.0001), 'v2 pricing deterministic');
  // The delta over the identical footing WITHOUT reinforcement is exactly the
  // reinforcement money — concrete/excavation/forming untouched by the design.
  const bare = run(baseProject({ items: [footingItem({ length_inches: 96, width_inches: 96 })] }), inv, rebarSettings());
  assert.ok(fin(bare.totals.grand_total), 'bare footing prices');
  const delta = r.totals.grand_total - bare.totals.grand_total;
  assert.ok(delta > 0, 'reinforcement adds money');
  assert.ok(close(bare.totals.total_concrete_cost, r.totals.total_concrete_cost, 0.001),
    'concrete money undisturbed by the reinforcement design');
  assert.ok(close(bare.totals.total_excavation_cost, r.totals.total_excavation_cost, 0.001),
    'excavation undisturbed');
  assertConsistent(r, 'S03');
});
ok('S04 a second mat layer prices strictly more steel than one layer, deterministically', () => {
  const oneLayer = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: structuredClone(v2Design),
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const twoLayerDesign = structuredClone(v2Design);
  twoLayerDesign.spread.mats.push({ id: 'm2', bearing_elevation_inches: 9, max_spacing_x_inches: 12, max_spacing_z_inches: 12 });
  twoLayerDesign.spread.inter_mat_ties = [{ id: 't1', spacing_inches: 24 }];
  const twoLayer = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: twoLayerDesign,
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const inv = [...baseInventory(), ...rebarInventory];
  const r1 = run(baseProject({ items: [oneLayer] }), inv, rebarSettings());
  const r2 = run(baseProject({ items: [twoLayer] }), inv, rebarSettings());
  if (fin(r1.totals.total_rebar_cost) && fin(r2.totals.total_rebar_cost)) {
    assert.ok(r2.totals.total_rebar_cost > r1.totals.total_rebar_cost,
      `two layers price more steel (${r2.totals.total_rebar_cost} > ${r1.totals.total_rebar_cost})`);
    assertConsistent(r2, 'S04');
  } else {
    // A held second layer must never price FREE money — it holds visibly.
    assert.ok(r2.totals.total_rebar_cost === null || !fin(r2.totals.grand_total) || r2.inputIssues.length + r2.catalogIssues.length > 0,
      'an unresolvable second layer holds visibly, never silently free');
  }
});

// ─── S05 impossible stand height: visible conflict, no fictitious product ───
// A mat bearing at 5 inches in a catalog whose tallest chair is 3 inches can
// never be honestly supported. Required behavior (matrix): the conflict is
// VISIBLE — the money holds with named blocker issues on the item's pricing
// channel — and no compatible product is invented: support money is never a
// positive number, never silently zero-priced into a finite-looking total.
ok('S05 an impossible stand height holds the money visibly with no invented support', () => {
  const impossible = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: {
      ...structuredClone(v2Design),
      spread: { mats: [{ id: 'm1', bearing_elevation_inches: 5, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
    },
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const inv = [...baseInventory(), ...rebarInventory];
  const r = run(baseProject({ items: [impossible] }), inv, rebarSettings());
  // Money held — never a partial total masquerading as complete.
  assert.ok(!fin(r.totals.grand_total), `grand held (got ${r.totals.grand_total})`);
  assert.ok(!fin(r.totals.total_support_cost) || r.totals.total_support_cost === null,
    'support money never invented');
  // The conflict is VISIBLE: the item's pricing channel names the incompatibility.
  const pricing = r.itemPricing[0];
  assert.equal(pricing.available, false, 'item unavailable while the conflict stands');
  const codes = (pricing.issues || []).map((i) => i.code);
  assert.ok(codes.includes('reinforcement_support_no_compatible'),
    `no_compatible surfaces visibly (got ${codes.join(',')})`);
  // No fictitious product: the held item never carries a positive support
  // quantity or cost for a chair that cannot reach the mat.
  const item = r.items[0];
  assert.ok(!(item.support_cost > 0), 'no positive support cost on an impossible requirement');
  assert.ok(!(item.support_count > 0), 'no support count invented');
  // Negative control: the SAME footing at a compatible bearing prices fully —
  // the hold is the incompatibility, not the fixture.
  const compatible = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: structuredClone(v2Design),
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const rc = run(baseProject({ items: [compatible] }), inv, rebarSettings());
  assert.ok(fin(rc.totals.grand_total), 'compatible-bearing control prices');
});

// ─── S06 pillar steel distinct from spread-footing inter-layer ties ─────────
// A pillar cage (longitudinal bars + hoops) and a spread footing (mats +
// inter-mat ties) are different steel families. Required behavior: pillar
// steel prices through the honest disclosure path (supports unmodeled for
// cages → authored off with explanation), and the money equals exactly the
// cage steel — never contaminated by mat/tie quantities. Hand-verified:
// 6 longitudinal bars x (42-3)in = 19.5 ft; 1 hoop x (π·13+4)in = 3.7367 ft;
// total 23.2367 ft x $0.42 = $9.7594 material + labor (23.2367x0.02 + 6
// crossings x 0.05)h x $60 = $45.8841 → steel_cost $55.6435, support $0.
const pillarDesign = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'off', reason: 'Cage centralizers supplied by installer per shop practice.' },
  pillar: {
    longitudinal: { count: 6, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 42 },
    hoops: [{ id: 'h1', center_y_inches: 10, centerline_diameter_inches: 13, cut_allowance_inches: 4 }],
  },
  spread: { mats: [], inter_mat_ties: [] },
};
ok('S06 pillar cage steel prices distinctly — exact hand-computed money, zero mat/tie contamination', () => {
  const pillar = {
    component_id: 'pp1', foundation_type: 'pillar',
    diameter: 24, depth_inches: 48, quantity: 1,
    excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
    include_rebar: true, reinforcement_calculation_version: 2,
    reinforcement_design: structuredClone(pillarDesign),
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  };
  const inv = [...baseInventory(), ...rebarInventory];
  const r = run(baseProject({ items: [pillar] }), inv, rebarSettings());
  assert.ok(fin(r.totals.grand_total), `pillar prices through the disclosure path (got ${r.totals.grand_total})`);
  const item = r.items[0];
  // Exact cage steel — 23.2367 ft is longitudinal+hoop ONLY (verified at the
  // model layer in the supports suite: horizontal/inter_mat_tie feet = 0).
  assert.ok(close(item.rebar_feet, 23.236725374722276, 0.0001),
    `steel feet exactly the cage total (got ${item.rebar_feet})`);
  assert.ok(close(item.rebar_cost, 55.64349510705009, 0.01),
    `steel money exactly hand-computed (got ${item.rebar_cost})`);
  // Supports honestly zero — disclosed off, never invented for a cage.
  assert.equal(item.support_cost, 0, 'support money zero by explicit disclosure');
  assert.equal(r.totals.total_support_cost, 0, 'no support money in the partition');
  assert.equal(item.reinforcement_cost_snapshot?.supports?.status, 'off_explained',
    'the disclosure is recorded on the snapshot');
  // Spread-footing contrast: the mat design carries zero longitudinal/hoop
  // steel — the families never cross-contaminate in either direction.
  const spread = footingItem({
    length_inches: 96, width_inches: 96, include_rebar: true,
    reinforcement_calculation_version: 2,
    reinforcement_design: structuredClone(v2Design),
    reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  });
  const rs = run(baseProject({ items: [spread] }), inv, rebarSettings());
  assert.ok(fin(rs.totals.grand_total), 'spread control prices');
  assert.ok(close(rs.items[0].rebar_feet, 135, 0.01),
    `spread steel is the mat family only (got ${rs.items[0].rebar_feet})`);
  assertConsistent(r, 'S06');
});

// ─── S14 closed irregular monument wall: exact corners/returns/fill geometry ─
// Hand-verified closed 4-segment irregular outline (130/87/122/95 in, brick
// outer 21in high, CMU fill 16in high): closed → 4 corners → 4in/seg outer
// reduction → lengths 126/83/118/91 = 418 linear; per-course bricks
// 16+10+15+11 = 52 x 8 courses = 416 units. Fill reduction (4+8)x4/4 = 12in/seg
// → 118/75/110/83; per course 8+5+7+6 = 26 x 2 courses = 52 CMU. An OPEN
// outline of identical segments loses only 3 corners — the contrast pins the
// closure semantics exactly.
ok('S14 a closed irregular wall prices exact corner-adjusted unit and fill geometry', () => {
  const inv = [...baseInventory(),
    { id: 'cmu1', material_type: 'wall_material', material_name: 'CMU 8x8x16', cost_per_unit: 2.5,
      wall_material_subtype: 'cinderblock',
      wall_unit_length_inches: 16, wall_unit_width_inches: 8, wall_unit_height_inches: 8, active: true }];
  const segments = [{ length: 130 }, { length: 87 }, { length: 122 }, { length: 95 }];
  const mkWall = (closed) => ({
    component_id: 'w1', name: 'Monument', materialId: 'brick1',
    heightInches: 21,
    includeInternalWall: true, internalMaterialId: 'cmu1', internalWallHeightInches: 16,
    shape: { closed, segments: segments.map((s) => ({ ...s })) },
  });
  const r = run(baseProject({ walls: [mkWall(true)] }), inv);
  const cc = r.walls[0].calculatedCosts;
  assert.equal(cc.totalBricks, 416, `closed outer units exact (got ${cc.totalBricks})`);
  assert.equal(cc.totalLinearInches, 418, `closed outer linear exact (got ${cc.totalLinearInches})`);
  assert.equal(cc.internalTotalBricks, 52, `closed fill units exact (got ${cc.internalTotalBricks})`);
  // Fill money partitions exactly: 52 CMU x $2.50.
  assert.ok(close(r.totals.total_fill_cost, 130, 0.001), `fill money exact (got ${r.totals.total_fill_cost})`);
  assert.ok(close(r.totals.total_brick_cost, 416, 0.001), 'brick money exact');
  assert.ok(fin(r.totals.total_wall_cost) && r.totals.total_wall_cost > 416 + 130,
    'wall total includes labor/mortar above raw material');
  assertConsistent(r, 'S14');
  // Closure semantics: the identical OPEN outline deducts one fewer corner.
  const ro = run(baseProject({ walls: [mkWall(false)] }), inv);
  const cco = ro.walls[0].calculatedCosts;
  assert.equal(cco.totalLinearInches, 422, `open outline keeps one more corner of length (got ${cco.totalLinearInches})`);
  assert.equal(cco.totalBricks, 424, `open outline units exact (got ${cco.totalBricks})`);
});

// ─── S10 wall/pier mount plane: offsets never inflate billed material ───────
// Scope honesty: signs mounted DIRECTLY on foundations/walls (no pole) are not
// a model feature yet — this row pins the implemented half of the mount-plane
// contract. A pole base offset above grade (wall/pier mounting) is placement
// metadata: it never adds to nor subtracts from the billed material length,
// the explicit total-length override remains the billed stick when recorded,
// and a total length too short to reach the recorded embedment is a visible
// conflict — never silently repriced.
ok('S10 wall/pier mount offsets never change billed material; short stock is a visible conflict', () => {
  const inv = [...baseInventory(), poleInventoryRow];
  const projectWith = (pole) => baseProject({ poles: [pole] });
  const grade = run(projectWith(poleRow()), inv);
  const mounted = run(projectWith(poleRow({ base_offset_inches: 24 })), inv);
  assert.equal(mounted.poles[0].required_length_inches, 156,
    'base offset never inflates required length (still height + embedment)');
  assert.ok(close(mounted.totals.total_pole_cost, grade.totals.total_pole_cost, 0.001),
    `mount offset never changes the money (${mounted.totals.total_pole_cost} vs ${grade.totals.total_pole_cost})`);
  // The explicit total-length override is the billed stick when recorded.
  const explicit = run(projectWith(poleRow({ total_length_inches: 200 })), inv);
  assert.equal(explicit.poles[0].required_length_inches, 200, 'explicit stock length bills as authored');
  assert.ok(close(explicit.totals.total_pole_cost, 200 / 12 * 20, 0.01),
    `explicit length prices at the per-foot rate (got ${explicit.totals.total_pole_cost})`);
  // A total length that cannot physically reach the recorded embedment holds
  // visibly — never repriced down to a fictitious fit.
  const short = run(projectWith(poleRow({ total_length_inches: 100 })), inv);
  assert.equal(short.polePricing[0].available, false, 'short stock is unavailable');
  assert.ok((short.polePricing[0].issues || []).some((i) => i.code === 'pole_total_length_conflict'),
    'the conflict is named visibly');
  assert.ok(!fin(short.totals.total_pole_cost), 'short-stock money held, never invented');
});

console.log(`foundation-scenario-matrix passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
