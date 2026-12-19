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
const { calcProject } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/calc.bundle.mjs')).href);
const inv = [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
  { id: 'brick1', material_type: 'wall_material', material_name: 'Modular brick', cost_per_unit: 1.0,
    wall_material_subtype: 'brick',
    wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25, active: true },
  { id: 'cmu1', material_type: 'wall_material', material_name: 'CMU 8x8x16', cost_per_unit: 2.5,
    wall_material_subtype: 'cinderblock',
    wall_unit_length_inches: 16, wall_unit_width_inches: 8, wall_unit_height_inches: 8, active: true },
];
const settings = {
  foundation_main_labor_rate: 60,
  foundation_wall_labor_rate: 45, foundation_wall_min_labor_charge: 0,
  foundation_wall_mortar_bag_cost: 12, foundation_wall_mortar_coverage: 100,
};
// closed irregular outline: 4 unequal segments
const wall = {
  component_id: 'w1', name: 'Monument', materialId: 'brick1',
  heightInches: 21,
  includeInternalWall: true, internalMaterialId: 'cmu1', internalWallHeightInches: 16,
  shape: { closed: true, segments: [{ length: 130 }, { length: 87 }, { length: 122 }, { length: 95 }] },
};
const proj = {
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [], poles: [], walls: [wall], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
};
const r = calcProject(proj, inv, settings);
const cc = r.walls[0]?.calculatedCosts ?? {};
console.log('outer bricks:', cc.totalBricks, '(expect 416)  linear:', cc.totalLinearInches, '(expect 418)');
console.log('internal units:', cc.internalTotalBricks, '(expect 52)');
console.log('wallPricing available:', JSON.stringify(r.wallPricing?.map(p => p.available)));
console.log('totalCost:', cc.totalCost, 'material:', cc.materialCost, 'internalMaterial:', cc.internalMaterialCost);
console.log('totals wall cost:', r.totals.total_wall_cost, 'fill:', r.totals.total_fill_cost, 'brick:', r.totals.total_brick_cost);
// open-outline contrast: same segments, closed:false → 3 corners not 4
const wallOpen = { ...wall, shape: { closed: false, segments: [{ length: 130 }, { length: 87 }, { length: 122 }, { length: 95 }] } };
const r2 = calcProject({ ...proj, walls: [wallOpen] }, inv, settings);
const cc2 = r2.walls[0]?.calculatedCosts ?? {};
console.log('open outer bricks:', cc2.totalBricks, 'linear:', cc2.totalLinearInches, 'internal:', cc2.internalTotalBricks);
