import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementItemProjection.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/scenario01', { recursive: true });
fs.writeFileSync('.audit-work/scenario01/proj.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/scenario01/proj.bundle.mjs')).href);
const fn = mod.calculateFoundationReinforcementItemProjection;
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
const pillar = {
  component_id: 'pp1', foundation_type: 'pillar',
  diameter: 24, depth_inches: 48, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
  include_rebar: true, reinforcement_calculation_version: 2,
  reinforcement_material: { kind: 'catalog', inventory_id: 'rebar1' },
};
const design = {
  version: 2, bar_diameter_inches: 0.5,
  cover_inches: { side: 3, top: 3, bottom: 3 },
  pillar: {
    longitudinal: { count: 6, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 42 },
    hoops: [{ id: 'h1', center_y_inches: 10, centerline_diameter_inches: 13, cut_allowance_inches: 4 }],
  },
  spread: { mats: [], inter_mat_ties: [] },
};
const p = fn({ item: pillar, design, material: pillar.reinforcement_material, inventory: inv, settings, excavationMethod: 'hand_dig' });
console.log('canApply:', p.canApplyToEstimate, 'priceAvailable:', p.priceAvailable);
console.log('issues:', JSON.stringify((p.issues || []).map(i => ({ code: i.code, sev: i.severity, scope: i.scope, msg: (i.message||'').slice(0, 90) })), null, 1).slice(0, 2000));
