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
];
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
const settings = {
  foundation_main_labor_rate: 60,
  foundation_rebar_time_linear_ft: 0.02, foundation_rebar_time_cross_section: 0.05,
  foundation_rebar_support_time_each: 0.05,
};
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

// ─── S05: impossible stand height — mat bearing 8in, tallest chair 3in ───
const s05item = footingItem({
  length_inches: 96, width_inches: 96, include_rebar: true,
  reinforcement_calculation_version: 2,
  reinforcement_design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 8, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  },
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
});
const r5 = calcProject(baseProject({ items: [s05item] }), [...baseInventory(), ...rebarInventory], settings);
console.log('S05 grand:', r5.totals.grand_total, 'support:', r5.totals.total_support_cost, 'rebar:', r5.totals.total_rebar_cost);
console.log('S05 item keys:', Object.keys(r5.items[0]).filter(k => /support|reinf|issue/i.test(k)));
console.log('S05 item issues:', JSON.stringify(r5.items[0].reinforcement_issues ?? r5.items[0].issues ?? 'none-on-item').slice(0, 400));
console.log('S05 project issues sample:', JSON.stringify((r5.issues || []).filter(i => /support/i.test(i.code || i.message || ''))).slice(0, 400));
console.log('S05 support fields:', JSON.stringify({
  support_cost: r5.items[0].support_cost, support_status: r5.items[0].reinforcement_support_status,
}).slice(0, 300));

// ─── S06: pillar with longitudinal + hoops — role separation ───
const pillarItem = {
  component_id: 'pp1', foundation_type: 'pillar',
  diameter: 24, depth_inches: 48, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
  include_rebar: true,
  reinforcement_calculation_version: 2,
  reinforcement_design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    pillar: {
      longitudinal: { count: 6, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 42 },
      hoops: [{ id: 'h1', center_y_inches: 10, centerline_diameter_inches: 13, cut_allowance_inches: 4 }],
    },
    spread: { mats: [], inter_mat_ties: [] },
  },
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
};
const r6 = calcProject(baseProject({ items: [pillarItem] }), [...baseInventory(), ...rebarInventory], settings);
console.log('S06 grand:', r6.totals.grand_total, 'rebar:', r6.totals.total_rebar_cost, 'support:', r6.totals.total_support_cost);
console.log('S06 item rebar fields:', JSON.stringify({
  rebar_cost: r6.items[0].rebar_cost, steel_cost: r6.items[0].steel_cost,
  reinforcement_issues: (r6.items[0].reinforcement_issues || []).map(i => i.code),
}).slice(0, 500));

// role separation evidence — read the model directly
const modelBundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementModel.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/scenario01/model.bundle.mjs', modelBundle.outputFiles[0].text);
const { calculateFoundationReinforcementModel } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/model.bundle.mjs')).href);
const m6 = calculateFoundationReinforcementModel(pillarItem, pillarItem.reinforcement_design, {});
console.log('S06 model status:', m6.status, 'totals:', JSON.stringify(m6.totals));
console.log('S06 model issues:', (m6.issues || []).map(i => i.code + '/' + i.severity).join(', '));
console.log('S06 supports status:', JSON.stringify(m6.supports?.status));
