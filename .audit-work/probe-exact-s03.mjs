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
const v2Design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  supports: { mode: 'auto', spacing_inches: 24 },
  spread: { mats: [{ id: 'm1', bearing_elevation_inches: 3, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
};
// EXACT S03
const item = footingItem({
  length_inches: 96, width_inches: 96, include_rebar: true,
  reinforcement_calculation_version: 2,
  reinforcement_design: structuredClone(v2Design),
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
});
const inv = [...baseInventory(), ...rebarInventory];
const r = calcProject(baseProject({ items: [item] }), inv, rebarSettings());
console.log('exact-S03 grand:', r.totals.grand_total, 'rebar:', r.totals.total_rebar_cost, 'support:', r.totals.total_support_cost);

// variant bearing 5
const item5 = footingItem({
  length_inches: 96, width_inches: 96, include_rebar: true,
  reinforcement_calculation_version: 2,
  reinforcement_design: { ...structuredClone(v2Design), spread: { mats: [{ id: 'm1', bearing_elevation_inches: 5, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] } },
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
});
const r5 = calcProject(baseProject({ items: [item5] }), inv, rebarSettings());
console.log('bearing-5 grand:', r5.totals.grand_total, 'rebar:', r5.totals.total_rebar_cost, 'support:', r5.totals.total_support_cost);
console.log('bearing-5 item support fields:', JSON.stringify({
  support_cost: r5.items[0].support_cost, support_count: r5.items[0].support_count,
}));
console.log('bearing-5 snapshot present:', !!r5.items[0].reinforcement_cost_snapshot);
if (r5.items[0].reinforcement_cost_snapshot) {
  console.log('snapshot issues:', JSON.stringify(r5.items[0].reinforcement_cost_snapshot.issues?.map(i => i.code ?? i)).slice(0, 400));
}
