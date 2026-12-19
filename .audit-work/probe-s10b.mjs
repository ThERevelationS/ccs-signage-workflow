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
  { id: 'pole1', material_type: 'pole', material_name: '4in round steel',
    cost_per_unit: 20, pole_shape: 'round', pole_width_inches: 4, active: true },
];
const settings = { foundation_main_labor_rate: 60 };
const poleRow = (over = {}) => ({ component_id: 'pp1', pole_id: 'pole1',
  height_inches: 120, embedment_inches: 36, ...over });
const proj = (poles) => ({
  id: 'proj-1', excavation_method: 'hand_dig',
  items: [], poles, walls: [], wall_caps: [], signage_cabinets: [],
  landscape: { cell_size_inches: 12, cells: {} },
});
for (const [label, pole] of [
  ['grade-mounted     ', poleRow()],
  ['wall-mounted +24  ', poleRow({ base_offset_inches: 24 })],
  ['explicit total 200', poleRow({ total_length_inches: 200 })],
  ['total too short   ', poleRow({ total_length_inches: 100 })],
]) {
  const r = calcProject(proj([pole]), inv, settings);
  const p = r.poles[0] ?? {};
  console.log(label, 'req_len=', p.required_length_inches, 'pole_cost=', r.totals.total_pole_cost,
    'pricing_avail=', r.polePricing?.[0]?.available, 'issues=', (r.polePricing?.[0]?.issues || []).map(i => i.code).join(','));
}
