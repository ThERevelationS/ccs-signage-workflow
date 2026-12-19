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
const mkItem = (over = {}) => ({
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
  include_rebar: true, reinforcement_calculation_version: 2,
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' }, ...over,
});
const mkProject = (items) => ({
  id: 'proj-1', excavation_method: 'hand_dig',
  items, poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
});

// S05: bearing 5, no compatible chair
const s05 = mkItem({
  reinforcement_design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: 5, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  },
});
const r5 = calcProject(mkProject([s05]), inv, settings);
console.log('S05 itemPricing:', JSON.stringify(r5.itemPricing?.map(p => ({ available: p.available, codes: (p.issues || []).map(i => i.code) }))));

// S06: pillar
const pillar = {
  component_id: 'pp1', foundation_type: 'pillar',
  diameter: 24, depth_inches: 48, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
  include_rebar: true, reinforcement_calculation_version: 2,
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
  reinforcement_design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    pillar: {
      longitudinal: { count: 6, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 42 },
      hoops: [{ id: 'h1', center_y_inches: 10, centerline_diameter_inches: 13, cut_allowance_inches: 4 }],
    },
    spread: { mats: [], inter_mat_ties: [] },
  },
};
const r6 = calcProject(mkProject([pillar]), inv, settings);
console.log('S06 itemPricing:', JSON.stringify(r6.itemPricing?.map(p => ({ available: p.available, codes: (p.issues || []).map(i => i.code), msgs: (p.issues || []).map(i => (i.message||'').slice(0,80)) })), null, 1).slice(0, 900));
console.log('S06 item keys present:', Object.keys(r6.items[0]).filter(k => /cost|total|snapshot/.test(k)).join(','));
