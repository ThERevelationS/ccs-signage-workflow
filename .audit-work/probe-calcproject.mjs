import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const bundle = await build({
  entryPoints: ['src/components/estimator/foundation/foundationCalc.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/scenario01', { recursive: true });
fs.writeFileSync('.audit-work/scenario01/calc.bundle.mjs', bundle.outputFiles[0].text);
const { calcProject } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/calc.bundle.mjs')).href);

const inventory = [
  { id: 'bag1', material_type: 'bagged_concrete', material_name: '80lb mix', cost_per_unit: 5.5, active: true },
];
const settings = { foundation_main_labor_rate: 60 };
const item = {
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 48, depth_inches: 12, quantity: 1,
  excavation_method: 'hand_dig', selected_concrete_id: 'bag1',
};
const project = {
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [item], poles: [], walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
};
const r = calcProject(project, inventory, settings);
console.log('top keys:', Object.keys(r).join(','));
console.log('totals keys:', Object.keys(r.totals || {}).join(','));
console.log('grand_total:', r.totals?.grand_total, 'concrete:', r.totals?.total_concrete_cost, 'labor:', r.totals?.total_labor_cost, 'excav:', r.totals?.total_excavation_cost);
console.log('item0 keys:', r.items?.[0] ? Object.keys(r.items[0]).slice(0,20).join(',') : 'none');
console.log('itemPricing:', JSON.stringify(r.itemPricing?.map(p=>({available:p.available}))));
console.log('catalogIssues:', JSON.stringify((r.catalogIssues||[]).map(i=>({code:i.code,msg:String(i.message).slice(0,90)}))));
console.log('sample inputIssues:', JSON.stringify((r.inputIssues||[]).slice(0,3).map(i=>i.code)));
