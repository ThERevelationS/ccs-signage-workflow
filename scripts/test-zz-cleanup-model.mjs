// test-zz-cleanup-model — synthetic coverage for base44/shared/zzCleanupModel.ts,
// the detection and link-chain logic behind zzCleanupAction. Deleting production
// rows by heuristic is only safe because detection is conservative and propagation
// follows exact-id matches; this suite pins both halves plus the X5/X7 artifact-
// chain extensions (requests, catalog rows, Builder parts/products, evidence).
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const compiled = buildSync({
  entryPoints: ['base44/shared/zzCleanupModel.ts'], bundle: true,
  format: 'cjs', platform: 'node', write: false,
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', compiled)(mod, mod.exports);
const { zzMarker, propagateZzFlags, flagZzRows, CLEANUP_ORDER, LINK_ENTITY, POLY_LINKS } = mod.exports;

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { console.error('FAIL -', name, '-', e.message); process.exitCode = 1; }
};

await test('ZZ prefix detection across the original L-09 name fields', async () => {
  assert.equal(zzMarker({ company_name: 'ZZ Test Customer' }), 'name:company_name');
  assert.equal(zzMarker({ project_name: 'ZZ validation' }), 'name:project_name');
  assert.equal(zzMarker({ vendor_name: 'ZZ Validation Supplies' }), 'name:vendor_name');
  assert.equal(zzMarker({ notes: 'ZZ probe note' }), 'name:notes');
});

await test('X5/X7 chain name fields are detected', async () => {
  assert.equal(zzMarker({ part_name: 'ZZ X7-07 Hardware Bracket' }), 'name:part_name');
  assert.equal(zzMarker({ material_name: 'ZZ X7 QA Bagged Concrete (do not use)' }), 'name:material_name');
  assert.equal(zzMarker({ item_name: 'ZZ validation item' }), 'name:item_name');
});

await test('nested proposed.name detection for inventory requests', async () => {
  assert.equal(zzMarker({ proposed: { name: 'ZZ X7 evidence-preserve concrete' } }), 'name:proposed.name');
  assert.equal(zzMarker({ proposed: { name: 'Concrete' } }), null, 'non-ZZ proposal must not flag');
  assert.equal(zzMarker({ proposed: {} }), null);
  assert.equal(zzMarker({}), null);
});

await test('boundary strictness — zz lowercase, embedded ZZ, and non-strings never flag', async () => {
  assert.equal(zzMarker({ name: 'zz lowercase' }), null, 'lowercase zz must not flag');
  assert.equal(zzMarker({ name: 'The ZZ project' }), null, 'ZZ mid-string must not flag');
  assert.equal(zzMarker({ name: 'PIZZA' }), null);
  assert.equal(zzMarker({ name: 42 }), null);
  assert.equal(zzMarker({ name: 'ZZ' }), 'name:name', 'bare ZZ flags via word boundary');
  assert.equal(zzMarker(null), null);
  assert.equal(zzMarker(undefined), null);
});

await test('legacy e2e creation-key detection survives', async () => {
  assert.equal(zzMarker({ creation_request_key: 'test-e2e-run-1' }), 'key');
  assert.equal(zzMarker({ creation_request_key: 'E2E-checkout' }), 'key');
  assert.equal(zzMarker({ creation_request_key: 'inventory-request:a:b' }), null);
});

await test('static link propagation follows exact id matches only', async () => {
  const loaded = {
    Customer: [{ id: 'c1', company_name: 'ZZ Test Customer' }],
    AllInOneEstimate: [
      { id: 'e1', customer_id: 'c1', project_name: 'Real-sounding project' },
      { id: 'e2', customer_id: 'c2', project_name: 'Unrelated project' },
      { id: 'e3', customer_id: 'c1x', project_name: 'Near-miss id' },
    ],
  };
  const { flagged, reason } = flagZzRows(loaded);
  assert.ok(flagged.has('Customer:c1'), 'ZZ customer self-flags');
  assert.ok(flagged.has('AllInOneEstimate:e1'), 'exact customer_id chain flags');
  assert.ok(!flagged.has('AllInOneEstimate:e2'), 'unrelated row must stay unflagged');
  assert.ok(!flagged.has('AllInOneEstimate:e3'), 'prefix-similar id must not chain');
  assert.equal(reason['AllInOneEstimate:e1'], 'link:customer_id');
});

await test('multi-round propagation walks long chains to fixed point', async () => {
  const loaded = {
    Customer: [{ id: 'c1', company_name: 'ZZ Test' }],
    AllInOneEstimate: [{ id: 'e1', customer_id: 'c1' }],
    WorkOrder: [{ id: 'w1', estimate_id: 'e1' }],
    Invoice: [{ id: 'i1', work_order_id: 'w1' }],
    Payment: [{ id: 'p1', invoice_id: 'i1' }],
  };
  const { flagged } = flagZzRows(loaded);
  for (const key of ['Customer:c1', 'AllInOneEstimate:e1', 'WorkOrder:w1', 'Invoice:i1', 'Payment:p1']) {
    assert.ok(flagged.has(key), `${key} should chain-flag`);
  }
});

await test('X7 chain: request flags via source part and via nested proposal, part flags via product', async () => {
  const loaded = {
    BuilderProduct: [{ id: 'bp1', name: 'ZZ validation product' }],
    BuilderPart: [
      { id: 'part1', builder_product_id: 'bp1', part_name: 'Concrete' },
      { id: 'part2', builder_product_id: 'bpX', part_name: 'Unrelated part' },
    ],
    InventoryPartRequest: [
      { id: 'req1', source_builder_part_id: 'part1', proposed: { name: 'Concrete' } },
      { id: 'req2', source_builder_part_id: 'partX', proposed: { name: 'ZZ named request' } },
    ],
  };
  const { flagged, reason } = flagZzRows(loaded);
  assert.ok(flagged.has('BuilderPart:part1'), 'part chains to ZZ product');
  assert.ok(!flagged.has('BuilderPart:part2'), 'unrelated part safe');
  assert.ok(flagged.has('InventoryPartRequest:req1'), 'request chains to flagged part');
  assert.equal(reason['InventoryPartRequest:req1'], 'link:source_builder_part_id');
  assert.ok(flagged.has('InventoryPartRequest:req2'), 'ZZ nested proposal self-flags');
});

await test('polymorphic inventory links chain through entity+id pairs', async () => {
  const loaded = {
    FoundationInventory: [{ id: 'inv1', material_name: 'ZZ X7 evidence-preserve concrete' }],
    BuilderPart: [
      { id: 'part1', inventory_item_id: 'inv1', inventory_entity: 'FoundationInventory', part_name: 'Concrete' },
      { id: 'part2', inventory_item_id: 'inv1', inventory_entity: 'SignHardwareInventory', part_name: 'Wrong entity pairing' },
      { id: 'part3', inventory_item_id: 'inv2', inventory_entity: 'FoundationInventory', part_name: 'Different row' },
    ],
  };
  const { flagged, reason } = flagZzRows(loaded);
  assert.ok(flagged.has('BuilderPart:part1'), 'exact polymorphic pair chains');
  assert.equal(reason['BuilderPart:part1'], 'link:inventory_item_id');
  assert.ok(!flagged.has('BuilderPart:part2'), 'mismatched entity pairing must not chain');
  assert.ok(!flagged.has('BuilderPart:part3'), 'different inventory id must not chain');
});

await test('created_inventory polymorphic pair chains request to its approved ZZ catalog row', async () => {
  const loaded = {
    SignHardwareInventory: [{ id: 'hw1', item_name: 'ZZ X7-07 Hardware Bracket' }],
    InventoryPartRequest: [{ id: 'req1', created_inventory_id: 'hw1', created_inventory_entity: 'SignHardwareInventory', proposed: { name: 'ZZ X7-07 Hardware Bracket' } }],
    BuilderPart: [{ id: 'part1', inventory_item_id: 'hw1', inventory_entity: 'SignHardwareInventory', part_name: 'u bracket' }],
  };
  const { flagged } = flagZzRows(loaded);
  assert.ok(flagged.has('InventoryPartRequest:req1'));
  assert.ok(flagged.has('BuilderPart:part1'), 'the linked u bracket part chains — the exact validated production shape');
});

await test('no false positives on a realistic clean production slice', async () => {
  const loaded = {
    Customer: [{ id: 'c1', company_name: 'Cincinnati Sign Supplies' }],
    FoundationInventory: [{ id: 'f1', material_name: '#50 Fast-Setting Quikrete' }],
    BuilderPart: [{ id: 'p1', inventory_item_id: 'f1', inventory_entity: 'FoundationInventory', part_name: 'Concrete bag' }],
    InventoryPartRequest: [{ id: 'r1', proposed: { name: 'U Bracket' } }],
    EstimatePriceEvidence: [{ id: 'ev1', vendor_name: 'Home Depot' }],
  };
  const { flagged } = flagZzRows(loaded);
  assert.equal(flagged.size, 0, `clean rows must never flag: ${[...flagged].join(',')}`);
});

await test('propagateZzFlags returns after fixed point and does not loop forever on cycles', async () => {
  const loaded = {
    Customer: [{ id: 'c1', company_name: 'ZZ x' }],
    AllInOneEstimate: [{ id: 'e1', customer_id: 'c1', parent_estimate_id: 'e1' }],
  };
  const flagged = new Set();
  const reason = {};
  const rounds = propagateZzFlags(loaded, flagged, reason);
  assert.ok(rounds < 10, `cycle must terminate, ran ${rounds} rounds`);
});

await test('cleanup order is leaf-first for the X5/X7 chain and legacy chain', async () => {
  const pos = (e) => CLEANUP_ORDER.indexOf(e);
  assert.ok(pos('InventoryPartRequest') < pos('BuilderPart'), 'requests before parts');
  assert.ok(pos('BuilderPart') < pos('BuilderProduct'), 'parts before products');
  assert.ok(pos('BuilderPart') < pos('FoundationInventory'), 'parts before catalog rows they reference');
  assert.ok(pos('Payment') < pos('Invoice'), 'payments before invoices');
  assert.ok(pos('WorkOrder') < pos('AllInOneEstimate'), 'work orders before estimates');
  assert.ok(pos('AllInOneEstimate') < pos('Customer'), 'estimates before customers');
  for (const ent of ['InventoryPartRequest', 'EstimatePriceEvidence', 'SignHardwareInventory']) {
    assert.ok(pos(ent) >= 0, `${ent} in sweep`);
  }
});

await test('link model covers the documented chain fields', async () => {
  assert.equal(LINK_ENTITY.builder_product_id, 'BuilderProduct');
  assert.equal(LINK_ENTITY.source_builder_part_id, 'BuilderPart');
  assert.equal(LINK_ENTITY.customer_id, 'Customer');
  assert.ok(POLY_LINKS.some(([a, b]) => a === 'inventory_item_id' && b === 'inventory_entity'));
  assert.ok(POLY_LINKS.some(([a, b]) => a === 'created_inventory_id' && b === 'created_inventory_entity'));
});

console.log(`\nPASS zz-cleanup-model (${passed} tests)`);
