// scripts/test-foundation-reinforcement-basis.mjs
// Behavioral suite for foundationReinforcementBasis — the steel-rate
// provenance resolver — plus the item-projection composition contract.
// The rate money comes from exactly one explicit place: a catalog row or an
// explained manual basis. Never guessed: #size labels are not diameter
// metadata, each/stick units are not silently converted, a zero catalog price
// is unpriced-not-free until an override confirms it, and malformed settings
// never fall through to defaults silently.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const build = async (entry, out) => {
  const bundle = await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false,
    loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
  });
  fs.mkdirSync('.audit-work/rbasis', { recursive: true });
  fs.writeFileSync(`.audit-work/rbasis/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/rbasis/${out}`)).href);
};
const { resolveFoundationReinforcementBasis } = await build('src/components/estimator/foundation/foundationReinforcementBasis.js', 'basis.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const codes = (issues) => issues.map((i) => i.code);

const catalogRow = (extra = {}) => ({
  id: 'rb4', material_type: 'rebar', material_name: '#4 rebar',
  unit: 'ft', cost_per_unit: 0.5, rebar_diameter_inches: 0.5, rebar_weight_lb_per_ft: 0.668,
  updated_date: '2026-01-01', ...extra,
});
const fullSettings = {
  foundation_main_labor_rate: 65, foundation_rebar_time_linear_ft: 0.01,
  foundation_rebar_time_cross_section: 0.02, foundation_rebar_support_time_each: 0.05,
};

// ─── catalog resolution ─────────────────────────────────────────────────────
ok('RB1 a clean catalog row resolves with full provenance', () => {
  const r = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow()], settings: fullSettings,
  });
  assert.deepEqual(codes(r.issues), [], `clean (got ${codes(r.issues).join(',')})`);
  assert.equal(r.basis.unit, 'ft');
  assert.equal(r.basis.cost_per_ft, 0.5);
  assert.equal(r.basis.bar_diameter_inches, 0.5);
  assert.equal(r.materialSnapshot.inventory_id, 'rb4');
  assert.equal(r.materialSnapshot.rate_source, 'catalog');
  assert.equal(r.materialSnapshot.inventory_updated_date, '2026-01-01', 'the resolved row version rides the provenance');
});
ok('RB2 ambiguous/missing/wrong-type catalog rows never resolve a rate', () => {
  const dup = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow(), catalogRow()], settings: fullSettings,
  });
  assert.ok(codes(dup.issues).includes('reinforcement_material_id_ambiguous'), 'duplicate ids are a catalog defect, not a coin flip');
  const missing = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'ghost' }, inventory: [catalogRow()], settings: fullSettings,
  });
  assert.ok(codes(missing.issues).includes('reinforcement_material_unavailable'));
  const wrongType = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ material_type: 'lumber' })], settings: fullSettings,
  });
  assert.ok(codes(wrongType.issues).includes('reinforcement_material_type_invalid'), 'a 2x4 is not rebar');
});
ok('RB3 non-foot units are never silently converted', () => {
  for (const unit of ['each', 'stick', 'lb', 'ea']) {
    const r = resolveFoundationReinforcementBasis({
      material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ unit })], settings: fullSettings,
    });
    assert.ok(codes(r.issues).includes('reinforcement_material_unit_unsupported'), `${unit} refuses`);
  }
  for (const unit of ['ft', 'LF', 'linear feet']) {
    const r = resolveFoundationReinforcementBasis({
      material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ unit })], settings: fullSettings,
    });
    assert.ok(!codes(r.issues).includes('reinforcement_material_unit_unsupported'), `${unit} accepts`);
  }
});
ok('RB4 missing diameter/weight metadata is never guessed from #size labels', () => {
  const noDia = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ rebar_diameter_inches: null })], settings: fullSettings,
  });
  assert.ok(codes(noDia.issues).includes('reinforcement_material_diameter_required'));
  const noWeight = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ rebar_weight_lb_per_ft: null })], settings: fullSettings,
  });
  const w = noWeight.issues.find((i) => i.code === 'reinforcement_material_weight_unknown');
  assert.ok(w && w.severity === 'warning', 'unknown weight warns — it is not zero');
});

// ─── the zero-rate honesty contract ─────────────────────────────────────────
ok('RB5 a zero catalog price is unpriced-not-free until an override confirms it', () => {
  const r = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ cost_per_unit: 0 })], settings: fullSettings,
  });
  assert.ok(codes(r.issues).includes('reinforcement_zero_catalog_rate_unconfirmed'),
    'a $0 catalog row does not silently mean free steel');
  const confirmed = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow({ cost_per_unit: 0 })],
    settings: fullSettings, rateOverride: 0,
  });
  assert.ok(!codes(confirmed.issues).includes('reinforcement_zero_catalog_rate_unconfirmed'),
    'an explicit zero override is the confirmation path');
  assert.equal(confirmed.materialSnapshot.rate_source, 'custom_rebar_cost_per_ft', 'the override provenance is honest');
});

// ─── manual basis ───────────────────────────────────────────────────────────
ok('RB6 a manual basis requires an explanation — never anonymous money', () => {
  const noReason = resolveFoundationReinforcementBasis({
    material: { kind: 'manual', unit: 'ft', cost_per_ft: 0.5, bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668 },
    settings: fullSettings,
  });
  assert.ok(codes(noReason.issues).includes('reinforcement_manual_basis_reason_required'));
  const explained = resolveFoundationReinforcementBasis({
    material: { kind: 'manual', name: 'supplier quote', reason: 'Acme quote Q-1147 of 2026-01', unit: 'ft', cost_per_ft: 0.5, bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668 },
    settings: fullSettings,
  });
  assert.deepEqual(codes(explained.issues), []);
  assert.equal(explained.materialSnapshot.rate_source, 'manual');
});
ok('RB7 no material source at all refuses — never an implicit basis', () => {
  const r = resolveFoundationReinforcementBasis({ material: {}, settings: fullSettings });
  assert.ok(codes(r.issues).includes('reinforcement_material_source_required'));
});

// ─── settings provenance ────────────────────────────────────────────────────
ok('RB8 labor settings resolve with source provenance — defaults are labeled, not silent', () => {
  const r = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow()], settings: fullSettings,
  });
  assert.equal(r.basis.labor_rate_per_hour, 65, 'configured value wins');
  const fromSettings = r.rateSources.find((s) => s.key === 'foundation_main_labor_rate');
  assert.equal(fromSettings.source, 'settings');
  const defaulted = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow()], settings: {},
  });
  const legacy = defaulted.rateSources.find((s) => s.key === 'foundation_main_labor_rate');
  assert.equal(legacy.source, 'legacy_default', 'a defaulted rate is honestly labeled');
  assert.equal(legacy.value, 60, 'the documented fallback');
});
ok('RB9 a malformed explicit setting never falls through to its default', () => {
  const r = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow()],
    settings: { ...fullSettings, foundation_main_labor_rate: 'garbage' },
  });
  assert.ok(codes(r.issues).includes('reinforcement_labor_rate_invalid'),
    'explicit garbage is held — silently substituting the default would misprice labor');
});
ok('RB10 unavailable labor settings are an error — never inferred', () => {
  const r = resolveFoundationReinforcementBasis({
    material: { kind: 'catalog', inventory_id: 'rb4' }, inventory: [catalogRow()], settings: null,
  });
  assert.ok(codes(r.issues).includes('reinforcement_settings_unavailable'));
});

console.log(`foundation-reinforcement-basis passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
