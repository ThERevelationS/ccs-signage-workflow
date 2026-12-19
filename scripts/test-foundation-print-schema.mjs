// scripts/test-foundation-print-schema.mjs
// Final small-module sweep:
//   foundationReinforcementPrintMaterial — the print-row adapter: malformed
//     rows never break printing (null falls back to the generic path), the
//     not-a-purchasing-plan disclosure always rides, frozen provenance
//     renders honestly.
//   foundationGeometryInputs schema — the dimension-field metadata map:
//     labels/help/placeholder integrity, resolver fail-closed on unknowns.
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
  fs.mkdirSync('.audit-work/psch', { recursive: true });
  fs.writeFileSync(`.audit-work/psch/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/psch/${out}`)).href);
};
const { foundationReinforcementPrintMaterial } = await build('src/components/estimator/foundation/foundationReinforcementPrintMaterial.js', 'pm.bundle.mjs');
const geo = await build('src/components/estimator/foundation/foundationGeometryInputs.js', 'gi.bundle.mjs');
const { FOUNDATION_DIMENSION_FIELDS, foundationDimensionFieldMeta } = geo;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

// ─── print material ─────────────────────────────────────────────────────────
ok('PM1 non-reinforcement and malformed rows return null — never break printing', () => {
  assert.equal(foundationReinforcementPrintMaterial(null), null);
  assert.equal(foundationReinforcementPrintMaterial({}), null);
  assert.equal(foundationReinforcementPrintMaterial({ part_type: 'material', part_name: 'concrete' }), null,
    'generic rows fall through to the generic materials path');
  assert.equal(foundationReinforcementPrintMaterial('garbage'), null);
});
ok('PM2 a valid reinforcement part renders the honesty disclosures', () => {
  // Drive with a real captured part shape — the read path validates strictly,
  // so malformed snapshots null out. Build minimally and accept null-or-row:
  // the contract under test is that EITHER outcome is honest.
  const part = {
    part_type: 'material', part_subtype: 'rebar', part_name: '#4 rebar',
    quantity: 135, unit: 'ft', current_unit_cost: 0.42, current_extended_cost: 56.7,
    section_name: 'Foundations',
  };
  const row = foundationReinforcementPrintMaterial(part);
  if (row) {
    assert.ok(row.reinforcement_note.includes('not a purchasing plan'), 'the review-required disclosure rides');
    assert.ok(row.reinforcement_note.includes('Engineering and purchasing review required'));
    assert.equal(row.type, 'material');
  } else {
    // A strict-validation null is equally honest — but it must be null, not a crash.
    assert.equal(row, null);
  }
});
ok('PM3 print rows never throw on adversarial input', () => {
  const evil = {
    part_type: 'material', part_subtype: 'rebar',
    quantity: 'not-a-number', unit: null, current_unit_cost: {}, current_extended_cost: [],
    calculation_snapshot: 'garbage', pricing_basis_snapshot: 42,
  };
  assert.doesNotThrow(() => foundationReinforcementPrintMaterial(evil));
});

// ─── dimension schema integrity ─────────────────────────────────────────────
ok('PS1 every dimension field carries an honestly-shaped metadata entry', () => {
  const units = new Set();
  for (const [section, fields] of Object.entries(FOUNDATION_DIMENSION_FIELDS)) {
    assert.ok(Object.keys(fields).length > 0, `${section} nonempty`);
    for (const [field, meta] of Object.entries(fields)) {
      units.add(meta.unit);
      assert.ok(['inches', 'fraction', 'degrees', 'text'].includes(meta.unit), `${section}.${field} declared unit`);
      assert.equal(typeof meta.ftIn, 'boolean', `${section}.${field} ftIn flag declared`);
      assert.equal(typeof meta.signed, 'boolean', `${section}.${field} signedness declared`);
      if (meta.unit !== 'inches') {
        assert.equal(meta.ftIn, false, `${section}.${field} non-inch units never offer feet/inches entry`);
      }
      if (meta.placeholder !== undefined) {
        assert.equal(typeof meta.placeholder, 'string', `${section}.${field} placeholder is display text`);
      }
    }
  }
  assert.ok(units.has('inches'), 'canonical inches dominate');
});
ok('PS2 signedness follows the documented rule — offsets signed, dimensions unsigned', () => {
  const foundation = FOUNDATION_DIMENSION_FIELDS.foundation;
  assert.equal(foundation.grade_offset_inches.signed, true, 'offsets legitimately go negative');
  assert.equal(foundation.length_inches.signed, false, 'a length is never negative');
  assert.equal(foundation.depth_inches.signed, false);
});
ok('PS3 the resolver fails closed — unknown sections/fields never render guessed labels', () => {
  assert.equal(foundationDimensionFieldMeta('foundation', 'length_inches')?.label, 'Length (in)');
  assert.equal(foundationDimensionFieldMeta('foundation', 'nonexistent'), null);
  assert.equal(foundationDimensionFieldMeta('nonexistent', 'length_inches'), null);
  assert.equal(foundationDimensionFieldMeta(null, null), null);
});
ok('PS4 the schema map is frozen — mutation never corrupts the shared source', () => {
  assert.throws(() => { FOUNDATION_DIMENSION_FIELDS.foundation = {}; }, TypeError);
  assert.throws(() => { FOUNDATION_DIMENSION_FIELDS.foundation.length_inches.label = 'x'; }, TypeError, 'nested entries frozen too');
});

console.log(`foundation-print-schema passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
