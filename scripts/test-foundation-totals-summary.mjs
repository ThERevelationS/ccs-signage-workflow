// scripts/test-foundation-totals-summary.mjs
// Behavioral coverage for foundationTotalsSummary (O-096/CMP-H05): the
// cost/sell/margin sticky resolution, the itemized takeoff, and the
// missing-input checklist. The module is import-free by design — direct
// import, pure fixtures, hand-computed money.
import assert from 'node:assert/strict';
import {
  resolveFoundationStickySummary,
  buildFoundationTakeoff,
  buildFoundationInputChecklist,
  FOUNDATION_STICKY_PARTITION_FIELDS,
} from '../src/components/estimator/foundation/foundationTotalsSummary.js';

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const close = (a, b, eps = 0.005) => Math.abs(a - b) <= eps;

// ─── sticky cost resolution ────────────────────────────────────────────────
ok('C1 live cost beats saved; saved only when live is unavailable', () => {
  const r = resolveFoundationStickySummary({ sectionTotal: 500, savedSectionTotal: 400, project: {} });
  assert.equal(r.cost.value, 500);
  assert.equal(r.cost.source, 'live');
  const r2 = resolveFoundationStickySummary({ sectionTotal: null, savedSectionTotal: 400, project: {} });
  assert.equal(r2.cost.value, 400);
  assert.equal(r2.cost.source, 'saved');
});
ok('C2 neither live nor saved cost resolves none — never a zero fabrication', () => {
  const r = resolveFoundationStickySummary({ sectionTotal: null, savedSectionTotal: null, project: {} });
  assert.equal(r.cost.value, null);
  assert.equal(r.cost.source, 'none');
  assert.equal(r.margin.amount, null, 'no margin without a cost');
});
ok('C3 non-finite live cost falls through to saved rather than displaying NaN', () => {
  const r = resolveFoundationStickySummary({ sectionTotal: NaN, savedSectionTotal: 300, project: {} });
  assert.equal(r.cost.value, 300);
  assert.equal(r.cost.source, 'saved');
});

// ─── sell precedence ───────────────────────────────────────────────────────
ok('S1 engine wins over tier/override/markup when it resolves', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 50, customer_price_override: 999 },
    engineResolver: () => ({ customerPrice: 200 }),
  });
  assert.equal(r.sell.value, 200);
  assert.equal(r.sell.source, 'engine');
});
ok('S2 tier beats override and markup', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100,
    project: {
      customer_markup_percent: 50, customer_price_override: 999,
      customer_pricing: { applied: true, total: 175, tier_number: 2 },
    },
  });
  assert.equal(r.sell.value, 175);
  assert.equal(r.sell.source, 'tier');
  assert.match(r.sell.label, /Tier 2/);
});
ok('S3 override beats markup', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 50, customer_price_override: 160 },
  });
  assert.equal(r.sell.value, 160);
  assert.equal(r.sell.source, 'override');
});
ok('S4 markup baseline is exact: cost x (1 + pct/100)', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 25 },
  });
  assert.equal(r.sell.value, 125);
  assert.equal(r.sell.source, 'markup');
  assert.match(r.sell.label, /Markup 25%/);
});
ok('S5 zero markup sells at cost labeled honestly', () => {
  const r = resolveFoundationStickySummary({ sectionTotal: 100, project: {} });
  assert.equal(r.sell.value, 100);
  assert.equal(r.sell.source, 'markup');
  assert.equal(r.sell.label, 'Cost (no markup)');
});

// ─── fabrication guards (the money-safety core) ────────────────────────────
ok('G1 no project linked — no implicit 0% sell fabrication', () => {
  const r = resolveFoundationStickySummary({ sectionTotal: 100 });
  assert.equal(r.sell.value, null, `sell must stay null, got ${r.sell.value}`);
  assert.equal(r.sell.source, 'none');
  assert.equal(r.margin.amount, null);
});
ok('G2 held-only cost blocks the markup baseline — never a markup over a saved amount', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: 100,
    project: { customer_markup_percent: 25 },
  });
  assert.equal(r.sell.value, null, `markup over a held amount would fabricate a price, got ${r.sell.value}`);
});
ok('G3 held cost does not block recorded sells — tier and override still display', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: 100,
    project: {
      customer_price_override: 150,
      customer_pricing: { applied: true, total: 175 },
    },
  });
  assert.equal(r.sell.value, 175, 'recorded tier is the acknowledged sell even while held');
  const r2 = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: 100,
    project: { customer_price_override: 150 },
  });
  assert.equal(r2.sell.value, 150);
});
ok('G4 the engine seam is gated on a live baseline — held cost means no engine resolution', () => {
  let called = false;
  const r = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: 100,
    project: { customer_markup_percent: 25 },
    engineResolver: () => { called = true; return { customerPrice: 200 }; },
  });
  assert.equal(called, false, 'engine must not run against a forced baseline');
  assert.equal(r.sell.value, null);
});
ok('G5 a throwing engine falls through to the next precedence rather than crashing', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 25 },
    engineResolver: () => { throw new Error('engine unavailable'); },
  });
  assert.equal(r.sell.value, 125);
  assert.equal(r.sell.source, 'markup');
});
ok('G6 a non-finite engine price falls through honestly', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 25 },
    engineResolver: () => ({ customerPrice: NaN }),
  });
  assert.equal(r.sell.value, 125);
});
ok('G7 override of zero or negative never counts as a price', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 25, customer_price_override: 0 },
  });
  assert.equal(r.sell.value, 125, 'zero override falls to markup');
  assert.equal(r.sell.source, 'markup');
});

// ─── margin honesty ────────────────────────────────────────────────────────
ok('M1 margin is sell minus cost with pct against sell', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 50 },
  });
  assert.equal(r.margin.amount, 50);
  assert.ok(close(r.margin.pct, 33.333, 0.01), `pct ${r.margin.pct}`);
  assert.equal(r.margin.basis, 'live');
});
ok('M2 margin against the saved cost is labeled saved', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: 100,
    project: { customer_price_override: 150 },
  });
  assert.equal(r.margin.amount, 50);
  assert.equal(r.margin.basis, 'saved');
});
ok('M3 no margin when sell exists but cost is entirely unknown', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: null, savedSectionTotal: null,
    project: { customer_price_override: 150 },
  });
  assert.equal(r.margin.amount, null);
  assert.equal(r.margin.basis, 'none');
});

// ─── acknowledged tier pair ────────────────────────────────────────────────
ok('A1 tier with recorded cost exposes the acknowledged pair', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 120,
    project: { customer_pricing: { applied: true, total: 175, raw_subtotal: 110, tier_number: 1 } },
  });
  assert.ok(r.acknowledged, 'pair exists');
  assert.equal(r.acknowledged.sell, 175);
  assert.equal(r.acknowledged.cost, 110);
  assert.equal(r.acknowledged.marginAmount, 65);
  assert.equal(r.acknowledged.differs, true, 'live 120 vs acknowledged 110 diverge');
});
ok('A2 matching costs are not flagged as diverging', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 110,
    project: { customer_pricing: { applied: true, total: 175, raw_subtotal: 110 } },
  });
  assert.equal(r.acknowledged.differs, false);
});
ok('A3 no acknowledged pair for non-tier sells or missing raw_subtotal', () => {
  const r = resolveFoundationStickySummary({
    sectionTotal: 100, project: { customer_markup_percent: 25 },
  });
  assert.equal(r.acknowledged, null);
  const r2 = resolveFoundationStickySummary({
    sectionTotal: 100,
    project: { customer_pricing: { applied: true, total: 175 } },
  });
  assert.equal(r2.acknowledged, null);
});

// ─── takeoff rows ──────────────────────────────────────────────────────────
ok('T1 foundation item rows carry quantity basis and exact amount', () => {
  const r = buildFoundationTakeoff({
    items: [{
      foundation_type: 'spread_foot', quantity: 2, concrete_volume_cy: 1.5,
      rebar_feet: 120, forming_qty: 0, excavation_volume_cy: 2, item_total_cost: 300,
    }],
    itemPricing: [{ available: true }],
  });
  const g = r.groups.find((x) => x.key === 'foundations');
  assert.equal(g.rows.length, 1);
  assert.match(g.rows[0].label, /Item 1 — spread footing ×2/);
  assert.match(g.rows[0].qty, /1\.5 CY/);
  assert.match(g.rows[0].qty, /120 LF rebar/);
  assert.match(g.rows[0].qty, /2 CY dug/);
  assert.ok(!g.rows[0].qty.includes('forming'), 'zero forming qty does not render');
  assert.equal(g.rows[0].amount, 300);
  assert.equal(g.rows[0].held, false);
});
ok('T2 held items flag held and amountless rows keep null — never $0', () => {
  const r = buildFoundationTakeoff({
    items: [{ foundation_type: 'pillar', item_total_cost: null }],
    itemPricing: [{ available: false }],
  });
  const row = r.groups[0].rows[0];
  assert.equal(row.held, true);
  assert.equal(row.amount, null);
});
ok('T3 wall rows compose units/LF/internal-fill quantity basis', () => {
  const r = buildFoundationTakeoff({
    walls: [{
      name: 'North', calculatedCosts: {
        totalBricks: 928, totalLinearInches: 11328, totalCost: 1200,
        internalTotalBricks: 200, internalMaterialQuantityUnit: 'units',
      },
    }],
    wallPricing: [{ available: true }],
  });
  const row = r.groups.find((g) => g.key === 'masonry').rows[0];
  assert.match(row.qty, /928 units/);
  assert.match(row.qty, /944 LF outline/);
  assert.match(row.qty, /\+200 units internal/);
  assert.equal(row.amount, 1200);
});
ok('T4 poured walls label CY with fractional precision — a small volume never displays as zero', () => {
  const r = buildFoundationTakeoff({
    walls: [{ calculatedCosts: { totalBricks: 4.5, materialQuantityUnit: 'cy', totalCost: 600 } }],
    wallPricing: [{}],
  });
  assert.match(r.groups[0].rows[0].qty, /4\.5 CY/);
  const small = buildFoundationTakeoff({
    walls: [{ calculatedCosts: { totalBricks: 0.4, materialQuantityUnit: 'cy', totalCost: 100, internalTotalBricks: 0.3, internalMaterialQuantityUnit: 'cy' } }],
    wallPricing: [{}],
  });
  const q = small.groups[0].rows[0].qty;
  assert.match(q, /0\.4 CY/, `fractional volume must not round to zero, got ${q}`);
  assert.match(q, /\+0\.3 CY internal/, `fractional internal fill must not round to zero, got ${q}`);
  const unitsStayInteger = buildFoundationTakeoff({
    walls: [{ calculatedCosts: { totalBricks: 928.4, totalCost: 100 } }],
    wallPricing: [{}],
  });
  assert.match(unitsStayInteger.groups[0].rows[0].qty, /928 units/, 'unit masonry counts stay integer');
});
ok('T5 pole rows derive billed length from required or height+embedment', () => {
  const r = buildFoundationTakeoff({
    poles: [
      { pole_name: 'P1', required_length_inches: 240, stock_pieces: 2, total_cost: 400 },
      { pole_name: 'P2', height_inches: 180, embedment_inches: 36, total_cost: 300 },
    ],
    polePricing: [{}, {}],
  });
  const rows = r.groups.find((g) => g.key === 'poles').rows;
  assert.match(rows[0].qty, /20 LF billed/);
  assert.match(rows[0].qty, /2 stock pcs/);
  assert.match(rows[1].qty, /18 LF billed/, 'height+embedment fallback: (180+36)/12 = 18');
});
ok('T6 caps row per-piece when wired, per-material from totals otherwise', () => {
  const wired = buildFoundationTakeoff({
    wallCaps: [{ cap_name: 'Limestone', length_inches: 48, cost: 80 }],
  });
  assert.equal(wired.groups[0].rows[0].label, 'Limestone');
  assert.match(wired.groups[0].rows[0].qty, /48 in cut/);
  const snap = buildFoundationTakeoff({
    totals: { wall_caps_by_material: [{ name: 'Limestone cap', qty: 3, cost: 240 }] },
  });
  const row = snap.groups.find((g) => g.key === 'wall_caps').rows[0];
  assert.equal(row.label, 'Limestone cap');
  assert.equal(row.qty, '3 pcs');
  assert.equal(row.amount, 240);
});
ok('T7 unpriced cap rows flag held — including the per-material fallback', () => {
  const r = buildFoundationTakeoff({
    totals: { wall_caps_by_material: [{ name: 'X', qty: 2, cost: null }] },
  });
  assert.equal(r.groups[0].rows[0].held, true);
  assert.equal(r.groups[0].rows[0].amount, null);
});
ok('T8 delivery row composes yards/trucks/extra-stops from calc or totals', () => {
  const r = buildFoundationTakeoff({
    delivery: { roundedYards: 5.25, trucksList: [{}], concreteTotal: 900, additionalStopsCost: 100 },
  });
  const row = r.groups.find((g) => g.key === 'foundations').rows[0];
  assert.match(row.qty, /5\.3 yd|5\.2 yd/);
  assert.match(row.qty, /1 truck/);
  assert.match(row.qty, /\+ extra stops/);
  assert.equal(row.amount, 900);
  const r2 = buildFoundationTakeoff({
    totals: { concrete_delivered_yards: 3, concrete_trucks: [{}], concrete_delivery_cost: 500 },
  });
  assert.equal(r2.groups[0].rows[0].amount, 500);
});
ok('T9 empty inputs produce no groups at all', () => {
  const r = buildFoundationTakeoff({});
  assert.equal(r.groups.length, 0);
  assert.equal(r.rowCount, 0);
});
ok('T9b pole rows disclose sign money in the quantity basis (O-022h)', () => {
  const r = buildFoundationTakeoff({
    poles: [
      { pole_name: '4in round', required_length_inches: 156, total_cost: 810, pole_cost: 260, total_sign_cost: 550 },
      { pole_name: 'bare', required_length_inches: 120, total_cost: 200, pole_cost: 200 },
    ],
    polePricing: [{ available: true }, { available: true }],
  });
  const rows = r.groups.find((g) => g.key === 'poles').rows;
  assert.ok(rows[0].qty.includes('+ signs'), 'sign-carrying pole discloses the money basis');
  assert.ok(!rows[1].qty.includes('signs'), 'signless pole carries no hint');
  assert.equal(rows[0].amount, 810, 'amount is the full pole total including signs');
});
ok('T9d item rows disclose support money in the quantity basis (O-022i)', () => {
  const r = buildFoundationTakeoff({
    items: [
      { foundation_type: 'spread_foot', quantity: 1, concrete_volume_cy: 4, rebar_feet: 135, support_purchased_units: 40, item_total_cost: 1576.31 },
      { foundation_type: 'spread_foot', quantity: 1, concrete_volume_cy: 2, item_total_cost: 300 },
    ],
    itemPricing: [{ available: true }, { available: true }],
  });
  const rows = r.groups.find((g) => g.key === 'foundations').rows;
  assert.ok(rows[0].qty.includes('40 supports'), 'reinforced item discloses purchased support units');
  assert.ok(!rows[1].qty.includes('supports'), 'unreinforced item carries no hint');
  const fields = FOUNDATION_STICKY_PARTITION_FIELDS.map(([f]) => f);
  assert.ok(fields.includes('total_support_cost'), 'support money is a partition field');
});

ok('T9c the sticky partition exposes sign money as its own bucket', () => {
  const fields = FOUNDATION_STICKY_PARTITION_FIELDS.map(([f]) => f);
  assert.ok(fields.includes('total_sign_cost'), 'sign money is a partition field');
  assert.ok(fields.indexOf('total_sign_cost') > fields.indexOf('total_pole_painting_cost'),
    'positioned with the pole group');
  // A held sign bucket enumerates in the checklist like every other bucket.
  // (held-enumeration of the bucket is covered in K2-derived form below —
  //  healthyTotals is defined with the checklist section.)
  const totals = Object.fromEntries(FOUNDATION_STICKY_PARTITION_FIELDS.map(([f]) => [f, 0]));
  totals.total_sign_cost = null;
  const r = buildFoundationInputChecklist({ totals, issues: {} });
  const held = r.groups.find((g) => g.key === 'held');
  assert.ok(held.items.some((i) => i.field === 'total_sign_cost'), 'held sign money enumerates visibly');
});

ok('T10 landscape rows flag held when pricing unavailable OR cost non-finite', () => {
  const r = buildFoundationTakeoff({
    landscapeLines: [{ label: 'Mulch', sqft: 100, cost: 50 }, { label: 'Stone', sqft: 40, cost: null }],
    landscapePricing: { available: true },
  });
  const rows = r.groups.find((g) => g.key === 'landscape').rows;
  assert.equal(rows[0].held, false);
  assert.equal(rows[1].held, true, 'non-finite line cost flags held even when pricing is available');
});

// ─── input checklist ───────────────────────────────────────────────────────
const healthyTotals = Object.fromEntries(FOUNDATION_STICKY_PARTITION_FIELDS.map(([f]) => [f, 0]));
ok('K1 a fully priced project claims complete only when channels are wired', () => {
  const r = buildFoundationInputChecklist({ totals: healthyTotals, issues: {} });
  assert.equal(r.complete, true);
  assert.equal(r.totalCount, 0);
  const unwired = buildFoundationInputChecklist({ totals: healthyTotals });
  assert.equal(unwired.complete, false, 'no channels consulted — never claim complete');
  assert.equal(unwired.channelsKnown, false);
});
ok('K2 every non-finite partition field enumerates as a held amount', () => {
  const totals = { ...healthyTotals, total_wall_cap_cost: null, total_pole_cost: undefined };
  const r = buildFoundationInputChecklist({ totals, issues: {} });
  const held = r.groups.find((g) => g.key === 'held');
  assert.equal(held.items.length, 2);
  assert.ok(held.items.some((i) => i.field === 'total_wall_cap_cost'));
  assert.ok(held.items.some((i) => i.field === 'total_pole_cost'));
  assert.equal(r.complete, false, 'held amounts mean the checklist is not complete');
});
ok('K3 blocking vs advisory severity partition is exact', () => {
  const r = buildFoundationInputChecklist({
    totals: healthyTotals,
    issues: {
      inputIssues: [{ code: 'a', message: 'input one' }],
      catalogIssues: [{ code: 'b', message: 'catalog one' }],
      constructionWarnings: [{ code: 'c', message: 'advisory one' }],
    },
  });
  assert.equal(r.blockingCount, 2);
  assert.equal(r.advisoryCount, 1);
});
ok('K4 duplicate issues dedupe by composite identity', () => {
  const dup = { code: 'x', kind: 'wall', index: 0, field: 'f', message: 'same' };
  const r = buildFoundationInputChecklist({
    totals: healthyTotals,
    issues: { inputIssues: [dup, { ...dup }, { ...dup, message: 'different message' }] },
  });
  const inputs = r.groups.find((g) => g.key === 'inputs');
  assert.equal(inputs.items.length, 2, 'exact dup collapses, different message survives');
});
ok('K5 pricing-unavailable delivery enumerates as held', () => {
  const r = buildFoundationInputChecklist({
    totals: healthyTotals,
    calc: { delivery: { pricingUnavailable: true } },
    issues: {},
  });
  const held = r.groups.find((g) => g.key === 'held');
  assert.ok(held.items.some((i) => i.field === 'delivery'));
});
ok('K6 pricing paused with no enumerated reason still renders a catch-all', () => {
  const r = buildFoundationInputChecklist({ totals: healthyTotals, pricingUnavailable: true, issues: {} });
  const held = r.groups.find((g) => g.key === 'held');
  assert.ok(held.items.some((i) => i.code === 'pricing_paused'));
});
ok('K7 assembly placement issues are advisory, never blocking', () => {
  const r = buildFoundationInputChecklist({
    totals: healthyTotals, issues: {},
    assemblyIssues: [{ code: 'dangling-parent', message: 'pole unattached' }],
  });
  assert.equal(r.advisoryCount, 1);
  assert.equal(r.blockingCount, 0);
});

console.log(`foundation-totals-summary passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
