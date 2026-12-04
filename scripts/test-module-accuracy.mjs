// X4-06 synthetic test: per-module estimate accuracy aggregation. Pure model
// math — no server, no business records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  manifestByModule,
  attributeCommittedCost,
  aggregateModuleAccuracy,
  UNPLANNED_MODULE_KEY,
} from '../base44/shared/moduleAccuracy.mjs';

const wo1Materials = [
  { module_key: 'channel_letters', inventory_item_id: 'i1', quantity: 10, unit_cost: 80, extended_cost: 800 },
  { module_key: 'channel_letters', inventory_item_id: 'i2', quantity: 4, unit_cost: 12, extended_cost: 48 },
  { module_key: 'vinyl', inventory_item_id: 'i3', quantity: 2, unit_cost: 210, extended_cost: 420 },
];
const wo2Materials = [
  // Same item shared across two modules — cost must split proportionally.
  { module_key: 'channel_letters', inventory_item_id: 'i1', quantity: 6, unit_cost: 80, extended_cost: 480 },
  { module_key: 'metal', inventory_item_id: 'i1', quantity: 4, unit_cost: 80, extended_cost: 320 },
];

test('manifest groups estimated cost and item quantities per module', () => {
  const map = manifestByModule(wo1Materials);
  assert.equal(map.get('channel_letters').estimated_cost, 848);
  assert.equal(map.get('channel_letters').items.get('i1'), 10);
  assert.equal(map.get('vinyl').estimated_cost, 420);
});

test('missing module_key rows land in the unknown bucket', () => {
  const map = manifestByModule([{ quantity: 1, unit_cost: 5 }]);
  assert.equal(map.get('unknown').estimated_cost, 5);
});

test('committed cost splits proportionally when modules share an item', () => {
  const map = manifestByModule(wo2Materials);
  // i1 total planned qty 10: channel 6/10, metal 4/10. PO line cost 100.
  const { byModule, unplanned } = attributeCommittedCost(map, [
    { inventory_item_id: 'i1', line_total: 100 },
  ]);
  assert.equal(Math.round(byModule.get('channel_letters') * 100) / 100, 60);
  assert.equal(Math.round(byModule.get('metal') * 100) / 100, 40);
  assert.equal(unplanned, 0);
});

test('items the estimate never planned are unplanned, not vanished', () => {
  const map = manifestByModule(wo1Materials);
  const { unplanned } = attributeCommittedCost(map, [
    { inventory_item_id: 'i9', line_total: 77 },
    { inventory_item_id: '', quantity: 3, unit_cost: 10 },
  ]);
  assert.equal(unplanned, 107);
});

test('lines with zero cost contribute nothing', () => {
  const map = manifestByModule(wo1Materials);
  const { byModule, unplanned } = attributeCommittedCost(map, [
    { inventory_item_id: 'i1', line_total: 0 },
    { inventory_item_id: 'i9' },
  ]);
  assert.equal(byModule.size, 0);
  assert.equal(unplanned, 0);
});

test('aggregate rolls jobs into per-module rows with variance and accuracy', () => {
  const jobs = [
    {
      materials: wo1Materials,
      po_lines: [
        { inventory_item_id: 'i1', line_total: 900 },   // est 800 -> +100
        { inventory_item_id: 'i2', line_total: 48 },    // exact
        { inventory_item_id: 'i3', line_total: 400 },   // est 420 -> -20
      ],
    },
    {
      materials: wo2Materials,
      po_lines: [
        { inventory_item_id: 'i1', line_total: 850 },   // splits 510/340
        { inventory_item_id: 'i9', line_total: 120 },   // unplanned
      ],
    },
  ];
  const rows = aggregateModuleAccuracy(jobs);
  const channel = rows.find((r) => r.module_key === 'channel_letters');
  assert.equal(channel.jobs, 2);
  // est: 848 + 480 = 1328; committed: 900 + 48 + 510 = 1458
  assert.equal(channel.estimated_cost, 1328);
  assert.equal(channel.committed_cost, 1458);
  assert.equal(channel.variance, 130);
  assert.equal(channel.variance_pct, 9.8);
  assert.equal(channel.accuracy_pct, 90.2);
  const unplanned = rows.find((r) => r.module_key === UNPLANNED_MODULE_KEY);
  assert.equal(unplanned.committed_cost, 120);
  assert.equal(unplanned.estimated_cost, 0);
});

test('jobs without a manifest are excluded entirely', () => {
  const rows = aggregateModuleAccuracy([
    { materials: [], po_lines: [{ inventory_item_id: 'i1', line_total: 50 }] },
    { po_lines: [] },
  ]);
  assert.equal(rows.length, 0);
});

test('accuracy is symmetric — overbuying and underbuying degrade equally', () => {
  const over = aggregateModuleAccuracy([{
    materials: [{ module_key: 'm', inventory_item_id: 'i1', quantity: 1, unit_cost: 100, extended_cost: 100 }],
    po_lines: [{ inventory_item_id: 'i1', line_total: 120 }],
  }]);
  const under = aggregateModuleAccuracy([{
    materials: [{ module_key: 'm', inventory_item_id: 'i1', quantity: 1, unit_cost: 100, extended_cost: 100 }],
    po_lines: [{ inventory_item_id: 'i1', line_total: 80 }],
  }]);
  assert.equal(over[0].accuracy_pct, under[0].accuracy_pct);
  assert.equal(over[0].variance, 20);
  assert.equal(under[0].variance, -20);
});

test('backend action wires the real model and skips cancelled POs', () => {
  const src = readFileSync('base44/functions/jobCostingAction/entry.ts', 'utf8');
  assert.match(src, /action === "module_accuracy_report"/);
  assert.match(src, /aggregateModuleAccuracy/);
  assert.match(src, /status\) === "cancelled"\) continue/);
  assert.match(src, /Array\.isArray\(w\?\.materials\) && w\.materials\.length > 0/);
});

test('backend output is documented as reporting-only per D3', () => {
  const src = readFileSync('base44/functions/jobCostingAction/entry.ts', 'utf8');
  assert.match(src, /never feeds AI price evidence|never used as AI price/i);
});
