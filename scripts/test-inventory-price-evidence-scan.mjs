// test-inventory-price-evidence-scan — synthetic coverage for the X5-03 inventory
// evidence scan (base44/shared/inventoryPriceEvidence.ts). The scan paginates every
// catalog live; these tests pin the matching strictness, unit normalization,
// incomplete-source disclosure and cost-validation contract that the production
// round-trip validation (2026-12-21) exercised end to end. No network, no entities —
// all catalog reads are faked.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const compiled = buildSync({
  entryPoints: ['base44/shared/inventoryPriceEvidence.ts'], bundle: true,
  format: 'cjs', platform: 'node', write: false,
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', compiled)(mod, mod.exports);
const { parseInventorySearch, searchInventoryPrices } = mod.exports;

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { console.error('FAIL -', name, '-', e.message); process.exitCode = 1; }
};

// fixture builder: entities map where every catalog is empty unless overridden
const CATALOGS = ['Inventory', 'FoundationInventory', 'ChannelLetterInstallEquipment',
  'ChannelLetterInstallInventory', 'DimensionalLetterMaterial', 'VinylInventory',
  'SignLightingInventory', 'SignHardwareInventory', 'LaborServiceInventory', 'SignPartsSuppliesInventory'];
const fakeEntities = (rowsByCatalog = {}, failing = {}) => {
  const entities = {};
  for (const name of CATALOGS) {
    entities[name] = {
      async list(_sort, limit, skip) {
        if (failing[name]) throw Object.assign(new Error('rate limit exceeded'), { status: 429 });
        const rows = rowsByCatalog[name] || [];
        return rows.slice(skip, skip + limit);
      },
    };
  }
  return entities;
};
const hardwareRow = (overrides = {}) => ({
  id: 'row-1', item_name: 'U Bracket (Center or Corner)', pricing_mode: 'per_piece',
  cost_per_unit: 1.44, supplier_sku: 'UB-100', ...overrides,
});

await test('exact-token description matches and shapes an evidence row', async () => {
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow()] }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 1);
  const row = r.evidence[0];
  assert.equal(row.source_type, 'inventory_record');
  assert.equal(row.inventory_entity, 'SignHardwareInventory');
  assert.equal(row.inventory_part_id, 'row-1');
  assert.equal(row.unit_cost_cents, 144);
  assert.equal(row.unit_label, 'ea');
  assert.equal(row.verification_status, 'verified');
  assert.ok(row.checked_at);
});

await test('numeric query tokens are hard spec filters (ZZ-validation finding)', async () => {
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow()] }),
    parseInventorySearch({ item_description: 'u bracket x5', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 0);
  const r2 = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow({ supplier_sku: 'x5 mount' })] }),
    parseInventorySearch({ item_description: 'u bracket x5', unit_label: 'ea' }));
  assert.equal(r2.evidence.length, 1);
});

await test('overlap below 0.75 does not match; at 0.75 it does', async () => {
  const row = hardwareRow({ item_name: 'u bracket' });
  const low = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [row] }),
    parseInventorySearch({ item_description: 'u bracket extra words', unit_label: 'ea' }));
  assert.equal(low.evidence.length, 0);
  const mid = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [row] }),
    parseInventorySearch({ item_description: 'u bracket extra', unit_label: 'ea' }));
  assert.equal(mid.evidence.length, 0);
  const wide = hardwareRow({ item_name: 'u bracket center mount' });
  const high = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [wide] }),
    parseInventorySearch({ item_description: 'u bracket center trailing', unit_label: 'ea' }));
  assert.equal(high.evidence.length, 1);
});

await test('unit aliases normalize before comparison (per_piece to ea)', async () => {
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow()] }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'each' }));
  assert.equal(r.evidence.length, 1);
  assert.equal(r.evidence[0].unit_label, 'ea');
});

await test('rows priced only in a different unit yield no evidence for ea', async () => {
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow({ pricing_mode: 'per_box' })] }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 0);
  const box = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow({ pricing_mode: 'per_box' })] }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'box' }));
  assert.equal(box.evidence.length, 1);
});

await test('deleted, inactive and legacy rows are excluded', async () => {
  const rows = [
    hardwareRow({ id: 'd', deleted: true }),
    hardwareRow({ id: 'i', is_active: false }),
    hardwareRow({ id: 'l', legacy_compatibility: true }),
  ];
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: rows }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 0);
});

await test('non-positive, non-finite and absurd costs are excluded', async () => {
  const rows = [
    hardwareRow({ id: 'z', cost_per_unit: 0 }),
    hardwareRow({ id: 'n', cost_per_unit: -4 }),
    hardwareRow({ id: 'h', cost_per_unit: 99999999 }),
    hardwareRow({ id: 'nan', cost_per_unit: NaN }),
    hardwareRow({ id: 'good', cost_per_unit: 2.5 }),
  ];
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: rows }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 1);
  assert.equal(r.evidence[0].inventory_part_id, 'good');
  assert.equal(r.evidence[0].unit_cost_cents, 250);
});

await test('a failing catalog is disclosed in incomplete_sources, others still scanned', async () => {
  const r = await searchInventoryPrices(
    fakeEntities({ SignHardwareInventory: [hardwareRow()] }, { VinylInventory: true }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 1);
  assert.deepEqual(r.incomplete_sources, ['VinylInventory']);
});

await test('pagination walks multiple pages until a short page', async () => {
  const page1 = Array.from({ length: 100 }, (_, i) => hardwareRow({ id: 'p1-' + i, item_name: 'filler item ' + i }));
  const entities = fakeEntities();
  entities.SignHardwareInventory = {
    async list(_sort, limit, skip) {
      const all = [...page1, hardwareRow({ id: 'target' })];
      return all.slice(skip, skip + limit);
    },
  };
  const r = await searchInventoryPrices(entities, parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 1);
  assert.equal(r.evidence[0].inventory_part_id, 'target');
});

await test('results cap at 10 rows', async () => {
  const rows = Array.from({ length: 14 }, (_, i) => hardwareRow({ id: 'r-' + i }));
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: rows }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  assert.equal(r.evidence.length, 10);
});

await test('parse rejects empty descriptions and unsupported units with 400', async () => {
  assert.throws(() => parseInventorySearch({ item_description: '', unit_label: 'ea' }), (e) => e.status === 400);
  assert.throws(() => parseInventorySearch({ item_description: '!!!', unit_label: 'ea' }), (e) => e.status === 400);
  assert.throws(() => parseInventorySearch({ item_description: 'bracket', unit_label: 'parsec' }), (e) => e.status === 400);
  assert.throws(() => parseInventorySearch({ item_description: 'bracket' }), (e) => e.status === 400);
});

await test('checked_at stamps every row and quoted_text carries the price context', async () => {
  const r = await searchInventoryPrices(fakeEntities({ SignHardwareInventory: [hardwareRow()] }),
    parseInventorySearch({ item_description: 'u bracket', unit_label: 'ea' }));
  const row = r.evidence[0];
  assert.ok(Number.isFinite(Date.parse(row.checked_at)));
  assert.ok(typeof row.quoted_text === 'string' && row.quoted_text.length > 0);
});

console.log('PASS inventory-price-evidence-scan (' + passed + '/12)');
