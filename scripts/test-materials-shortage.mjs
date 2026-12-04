// X4-05 synthetic test: materials shortage analysis, vendor grouping, and
// the panel view rendering. Pure model + SSR — no server, no business records.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { analyzeMaterialsShortage, groupShortagesByVendor } from '../src/components/estimator/materialsShortage.js';

const parts = [
  { id: 'p1', inventory_item_id: 'i1', quantity: 10, part_name: 'Sheet A' },
  { id: 'p2', inventory_item_id: 'i1', quantity: 5, part_name: 'Sheet A backup' },
  { id: 'p3', inventory_item_id: 'i2', quantity: 4, part_name: 'LED module' },
  { id: 'p4', inventory_item_id: 'i3', quantity: 2, part_name: 'Deleted item' },
  { id: 'p5', quantity: 99, part_name: 'unlinked' },
  { id: 'p6', inventory_item_id: 'i1', quantity: 3, is_active: false, part_name: 'inactive' },
  { id: 'p7', inventory_item_id: 'i4', quantity: 6, part_name: 'Vinyl roll' },
];
const inventory = [
  { id: 'i1', item_name: 'Aluminum sheet 4x8', quantity_on_hand: 12, reorder_point: 5, cost_per_unit: 80, supplier: 'MetalCo' },
  { id: 'i2', item_name: 'LED module', quantity_on_hand: 10, reorder_point: 8, cost_per_unit: 12, supplier: 'LightCo' },
  { id: 'i4', item_name: 'Vinyl roll 54in', quantity_on_hand: 6, cost_per_unit: 210, supplier: 'MetalCo' },
];
const { rows, missing } = analyzeMaterialsShortage(parts, inventory);

test('quantities sum per inventory item across parts', () => {
  const r1 = rows.find((r) => r.inventory_item_id === 'i1');
  assert.equal(r1.needed, 15, 'active parts only — the inactive 3 never counts');
  assert.equal(r1.shortage, 3);
  assert.equal(r1.below_reorder, true);
});

test('covered-but-below-reorder is advisory, not a shortage', () => {
  const r2 = rows.find((r) => r.inventory_item_id === 'i2');
  assert.equal(r2.shortage, 0);
  assert.equal(r2.below_reorder, true, 'on hand 10 - needed 4 = 6 < reorder 8');
});

test('exact coverage is neither shortage nor warning without a reorder point', () => {
  const r4 = rows.find((r) => r.inventory_item_id === 'i4');
  assert.equal(r4.shortage, 0);
  assert.equal(r4.below_reorder, false);
});

test('unreadable inventory is reported missing, never zero-stock', () => {
  assert.equal(missing.length, 1);
  assert.equal(missing[0].inventory_item_id, 'i3');
  assert.equal(rows.some((r) => r.inventory_item_id === 'i3'), false);
});

test('vendor groups carry only real shortages with cost and item link', () => {
  const groups = groupShortagesByVendor(rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].vendor_name, 'MetalCo');
  assert.deepEqual(groups[0].lines, [
    { description: 'Aluminum sheet 4x8', quantity: 3, unit_cost: 80, inventory_item_id: 'i1' },
  ]);
});

test('supplier-less shortages group as unassigned rather than vanish', () => {
  const extra = analyzeMaterialsShortage(
    [{ id: 'x1', inventory_item_id: 'i9', quantity: 5 }],
    [{ id: 'i9', item_name: 'Orphan part', quantity_on_hand: 1, cost_per_unit: 3 }],
  );
  const groups = groupShortagesByVendor(extra.rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].vendor_name, '');
  assert.equal(groups[0].lines[0].quantity, 4);
});

// --- view rendering ----------------------------------------------------------

const stubs = {
  'lucide-react': 'import React from "react"; const I = () => React.createElement("i"); export const Package = I, ChevronDown = I, ChevronRight = I, AlertTriangle = I, Loader2 = I;',
};
const plugin = {
  name: 'stubs',
  setup(b) {
    for (const [id, code] of Object.entries(stubs)) {
      b.onResolve({ filter: /^lucide-react$/ }, () => ({ path: id, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: stubs['lucide-react'], loader: 'jsx' }));
    }
    for (const [id, code] of Object.entries({
      '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({}) } };',
      '@/components/auth/EmailGate': 'export const getSessionToken = () => "t";',
      '@/components/staff/staffEntities': 'export const staffEntities = {};',
      '@/components/estimator/workOrderConversion': 'export const loadEstimateConversionParts = async () => [];',
    })) {
      b.onResolve({ filter: new RegExp('^' + id.replace(/[/@]/g, '\$&') + '$') }, () => ({ path: id, namespace: 'cstub' }));
      b.onLoad({ filter: /.*/, namespace: 'cstub' }, (a) => ({
        contents: {
          '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({}) } };',
          '@/components/auth/EmailGate': 'export const getSessionToken = () => "t";',
          '@/components/staff/staffEntities': 'export const staffEntities = {};',
          '@/components/estimator/workOrderConversion': 'export const loadEstimateConversionParts = async () => [];',
        }[a.path], loader: 'js' }));
    }
  },
};

const outPath = new URL('../node_modules/.x4-05-panel-test.mjs', import.meta.url);
const output = await build({
  entryPoints: ['src/components/estimator/workspace/MaterialsShortagePanel.jsx'],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  plugins: [plugin],
});
await writeFile(outPath, output.outputFiles[0].text);
const mod = await import(outPath.href);
await unlink(outPath);
const { MaterialsShortageView } = mod;

test('view renders shortage rows, supplier, and the draft-PO gate', () => {
  const html = renderToStaticMarkup(React.createElement(MaterialsShortageView, {
    rows, missing, open: true, setOpen: () => {},
    canDraftPo: true, drafting: false, draftMessage: '', onDraftPo: () => {},
  }));
  assert.match(html, /Aluminum sheet 4x8/);
  assert.match(html, /short 3/);
  assert.match(html, /MetalCo/);
  assert.match(html, /Draft PO for shortages/);
  assert.match(html, /below reorder point/);
  assert.match(html, /could not be read/);
});

test('unapproved estimate explains the gate instead of offering the button', () => {
  const html = renderToStaticMarkup(React.createElement(MaterialsShortageView, {
    rows, missing, open: true, setOpen: () => {},
    canDraftPo: false, drafting: false, draftMessage: '', onDraftPo: () => {},
  }));
  assert.doesNotMatch(html, /Draft PO for shortages<\/button>/);
  assert.match(html, /once the estimate is approved/);
});

test('collapsed header summarizes counts', () => {
  const html = renderToStaticMarkup(React.createElement(MaterialsShortageView, {
    rows, missing, open: false, setOpen: () => {},
    canDraftPo: false, drafting: false, draftMessage: '', onDraftPo: () => {},
  }));
  assert.match(html, /1 short/);
});

test('PO creation payload carries the estimate links and idempotency key', () => {
  const src = readFileSync('src/components/estimator/workspace/MaterialsShortagePanel.jsx', 'utf8');
  assert.match(src, /action: "create_purchase_order"/);
  assert.match(src, /creation_request_key: "po-shortage:" \+ estimate\.id/);
  assert.match(src, /estimate_id: estimate\.id/);
  assert.match(src, /vendor_name: group\.vendor_name \|\| "Unassigned vendor"/);
});
