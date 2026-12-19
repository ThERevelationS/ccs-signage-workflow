// scripts/test-foundation-bulk-diff.mjs
// Behavioral suite for two pure assembly-operation modules:
//   foundationBulkMaterialChange (O-094) — catalog material swaps constrained
//     to the slots where that material actually lives; unknown targets fail
//     closed; price overrides never rewritten as material ids.
//   foundationRevisionDiff (O-099) — saved-vs-live comparison rows; a missing
//     baseline is honestly "unavailable", never a guessed empty baseline.
// Both are patch-shaped pure transforms — wrong behavior here silently
// mis-prices (wrong material in wrong slot) or mis-reports review state.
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
  fs.mkdirSync('.audit-work/bulkdiff', { recursive: true });
  fs.writeFileSync(`.audit-work/bulkdiff/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/bulkdiff/${out}`)).href);
};
const bulkMod = await build('src/components/estimator/foundation/foundationBulkMaterialChange.js', 'bulk.bundle.mjs');
const diffMod = await build('src/components/estimator/foundation/foundationRevisionDiff.js', 'diff.bundle.mjs');
const { applyFoundationBulkMaterial } = bulkMod;
const { diffFoundationProjects, summarizeFoundationDiff, revisionSnapshotDiff } = diffMod;

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const project = () => ({
  selected_concrete_id: 'bag1',
  items: [
    { component_id: 'it1', selected_concrete_id: 'bag1', selected_forming_id: 'form1', selected_pole_id: 'pole-mat-1' },
    { component_id: 'it2', selected_concrete_id: '', selected_forming_id: 'form1' },
  ],
  walls: [
    { component_id: 'w1', materialId: 'brick1', internalMaterialId: 'cmu1' },
  ],
  poles: [
    { component_id: 'p1', pole_id: 'pole-mat-1' },
  ],
  wall_caps: [
    { component_id: 'c1', cap_inventory_id: 'cap1' },
  ],
  signage_cabinets: [],
});

// ─── bulk material change ───────────────────────────────────────────────────
ok('BK1 a concrete swap rewrites only concrete slots plus the project default', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'rmix9' });
  const items = r.patch.items;
  assert.equal(items[0].selected_concrete_id, 'rmix9');
  assert.equal(items[1].selected_concrete_id, 'rmix9');
  assert.equal(r.patch.selected_concrete_id, 'rmix9', 'project-level default updated');
  assert.equal(items[0].selected_forming_id, 'form1', 'forming slots untouched — applicability isolation');
  assert.equal(items[0].selected_pole_id, 'pole-mat-1', 'pole slots untouched');
  assert.equal(r.patch.walls, undefined, 'untouched arrays absent from the patch');
});
ok('BK2 replace mode rewrites only slots matching the from value', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'rmix9', mode: 'replace', from: 'bag1' });
  assert.equal(r.patch.items[0].selected_concrete_id, 'rmix9', 'matching slot rewritten');
  assert.equal(r.patch.items[1].selected_concrete_id, '', 'non-matching slot untouched');
});
ok('BK3 fill_blank writes only empty slots', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'rmix9', mode: 'fill_blank' });
  assert.equal(r.patch.items[0].selected_concrete_id, 'bag1', 'filled slot untouched');
  assert.equal(r.patch.items[1].selected_concrete_id, 'rmix9', 'blank slot filled');
});
ok('BK4 component scope limits the rewrite to listed rows', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'rmix9', component_ids: ['it2'] });
  assert.equal(r.patch.items[0].selected_concrete_id, 'bag1', 'out-of-scope row untouched');
  assert.equal(r.patch.items[1].selected_concrete_id, 'rmix9', 'in-scope row rewritten');
});
ok('BK5 a pole material swap reaches both pole rows and legacy item slots', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'pole', value: 'pole-mat-2' });
  assert.equal(r.patch.poles[0].pole_id, 'pole-mat-2');
  assert.equal(r.patch.items[0].selected_pole_id, 'pole-mat-2', 'the legacy item-level field rides along');
});
ok('BK6 unknown targets and malformed specs fail closed', () => {
  assert.throws(() => applyFoundationBulkMaterial(project(), { target: 'nonsense', value: 'x' }), /unknown target/);
  assert.throws(() => applyFoundationBulkMaterial(project(), { target: 'concrete', value: 42 }), /string/);
  assert.throws(() => applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'x', mode: 'sometimes' }), /mode/);
  assert.throws(() => applyFoundationBulkMaterial(project(), { target: 'concrete', value: 'x', mode: 'replace' }), /from/);
});
ok('BK7 the source project is never mutated and no-change writes produce empty patches', () => {
  const src = project();
  const snapshot = JSON.stringify(src);
  // Every forming slot already holds form1 — rewriting it is a true no-op.
  const r = applyFoundationBulkMaterial(src, { target: 'forming', value: 'form1' });
  assert.equal(JSON.stringify(src), snapshot, 'source byte-identical');
  assert.equal(Object.keys(r.patch).length, 0, 'writing the current value is a no-op patch');
});
ok('BK8 blank-clearing a selection writes the empty string honestly', () => {
  const r = applyFoundationBulkMaterial(project(), { target: 'concrete', value: '' });
  assert.equal(r.patch.items[0].selected_concrete_id, '', 'selection cleared, not deleted');
});

// ─── revision diff ──────────────────────────────────────────────────────────
ok('DF1 a missing saved baseline is honestly unavailable, never an empty diff', () => {
  const rows = diffFoundationProjects(null, project());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].change, 'unavailable');
  assert.ok(/no saved/.test(rows[0].detail), 'the dishonesty guard is explicit');
});
ok('DF2 identical projects produce zero diff rows', () => {
  const p = project();
  const rows = diffFoundationProjects(structuredClone(p), structuredClone(p));
  assert.equal(rows.length, 0, 'no phantom changes on identical input');
});
ok('DF3 added, removed and changed rows classify per collection', () => {
  const saved = project();
  const live = project();
  live.items[0].depth_inches = 18; // changed field — wait, depth is not in DIM_FIELDS? it is
  live.items.push({ component_id: 'it3', selected_concrete_id: 'bag1' }); // added
  live.poles = []; // removed
  const rows = diffFoundationProjects(saved, live);
  const summary = summarizeFoundationDiff(rows);
  assert.ok(summary.added >= 1, 'the new item is added');
  assert.ok(summary.removed >= 1, 'the dropped pole is removed');
  assert.ok(summary.changed >= 1, 'the depth change is detected');
  const depthRow = rows.find((r) => r.section === 'items' && r.change === 'changed');
  assert.ok(depthRow, 'item change row exists');
  assert.ok(/Depth/.test(depthRow.detail), 'the changed field is named');
});
ok('DF4 pricing and review-state deltas surface in their own sections', () => {
  const saved = project();
  const live = { ...project(), customer_markup_percent: 25, engineering_approved: true };
  const rows = diffFoundationProjects(saved, live);
  assert.ok(rows.some((r) => r.section === 'pricing' && /Markup/.test(r.detail)), 'markup delta reported');
  assert.ok(rows.some((r) => r.section === 'review' && /engineering_approved/.test(r.detail)), 'review state reported');
});
ok('DF5 unsaved values format as honest "not saved", never blank or guessed', () => {
  const saved = project();
  const live = { ...project(), customer_markup_percent: 30 };
  const rows = diffFoundationProjects(saved, live);
  const pricingRow = rows.find((r) => r.section === 'pricing');
  assert.ok(/not saved/.test(pricingRow.detail), 'the absent baseline reads "not saved"');
  assert.ok(/30/.test(pricingRow.detail), 'the live value is exact');
});
ok('DF6 revision snapshot pairs diff counts or report honest identity', () => {
  const older = { snapshot: { item_count: 2, wall_count: 1, pole_count: 1, cap_count: 1, cabinet_count: 0 } };
  const newer = { snapshot: { item_count: 3, wall_count: 1, pole_count: 1, cap_count: 2, cabinet_count: 0 } };
  const rows = revisionSnapshotDiff(older, newer);
  assert.equal(rows.length, 2, 'only the changed counts diff');
  assert.ok(rows.every((r) => r.section === 'snapshot'));
  const same = revisionSnapshotDiff(older, structuredClone(older));
  assert.equal(same[0].change, 'unchanged', 'identical revisions say so explicitly');
});
ok('DF7 landscape cell-count changes surface as a landscape row', () => {
  const saved = { ...project(), landscape: { cells: {} } };
  const live = { ...project(), landscape: { cells: { '0,0': { material: 'mulch1' }, '1,0': { material: 'mulch1' } } } };
  const rows = diffFoundationProjects(saved, live);
  const landRow = rows.find((r) => r.section === 'landscape');
  assert.ok(landRow, 'landscape delta present');
  assert.ok(/0 -> 2/.test(landRow.detail), 'counts exact');
});

console.log(`foundation-bulk-diff passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
