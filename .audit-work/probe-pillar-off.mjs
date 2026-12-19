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
  reinforcement_design: {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'off', reason: 'Cage centralizers supplied by installer per shop practice.' },
    pillar: {
      longitudinal: { count: 6, radius_inches: 6, bottom_end_inches: 3, top_end_inches: 42 },
      hoops: [{ id: 'h1', center_y_inches: 10, centerline_diameter_inches: 13, cut_allowance_inches: 4 }],
    },
    spread: { mats: [], inter_mat_ties: [] },
  },
};
const proj = {
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [pillar], poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
};
const r = calcProject(proj, inv, settings);
console.log('grand:', r.totals.grand_total, 'rebar:', r.totals.total_rebar_cost, 'support:', r.totals.total_support_cost);
console.log('itemPricing:', JSON.stringify(r.itemPricing?.map(p => ({ available: p.available, codes: (p.issues || []).map(i => i.code) }))));
const it = r.items[0];
console.log('item: rebar_cost=', it.rebar_cost, 'rebar_feet=', it.rebar_feet, 'support_cost=', it.support_cost, 'item_total=', it.item_total_cost);
console.log('snapshot supports:', JSON.stringify(it.reinforcement_cost_snapshot?.supports).slice(0, 200));
// hand-check: steel feet 23.2367 (19.5 long + 3.7367 hoop) × 0.42 = material; labor from settings
const feet = 23.236725374722276;
console.log('expected steel material ~', (feet * 0.42).toFixed(4), 'labor hrs ~', (feet * 0.02 + 6 * 0.05).toFixed(4));
