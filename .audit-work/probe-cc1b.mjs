import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationCalc.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/construction-checks', { recursive: true });
fs.writeFileSync('.audit-work/construction-checks/calc.bundle.mjs', bundle.outputFiles[0].text);
const { calcProject } = await import(pathToFileURL(path.resolve('.audit-work/construction-checks/calc.bundle.mjs')).href);
const inventory = [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
  { id: 'rmix1', material_type: 'concrete_service', material_name: 'Ready-mix co', cost_per_unit: 150, active: true },
  { id: 'rebar1', material_type: 'rebar', material_name: '#4', unit: 'ft', cost_per_unit: 0.42,
    rebar_diameter_inches: 0.5, rebar_weight_lb_per_ft: 0.668, rebar_size: '#4', active: true },
];
const settings = { foundation_main_labor_rate: 60 };
const p = {
  id: 'proj-1',
  items: [{
    component_id: 'it1', foundation_type: 'spread_foot',
    length_inches: 48, width_inches: 48, depth_inches: 12, quantity: 1,
    excavation_method: undefined, include_rebar: true, include_forming: true,
    selected_concrete_id: 'rmix1',
    rebar_spacing_width: 12, rebar_spacing_length: 12, rebar_layers: 1,
  }],
  poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
  project_concrete_admixtures: ['calcium_chloride'],
};
const r = calcProject(p, inventory, settings);
console.log('itemPricing issues:', JSON.stringify(r.itemPricing.map(ip => (ip.issues || []).map(i => i.code + ': ' + (i.message||'').slice(0,90))), null, 1));
console.log('grand:', r.totals.grand_total);
