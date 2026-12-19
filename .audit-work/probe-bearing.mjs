import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementModel.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/scenario01', { recursive: true });
fs.writeFileSync('.audit-work/scenario01/model.bundle.mjs', bundle.outputFiles[0].text);
const { calculateFoundationReinforcementModel } = await import(pathToFileURL(path.resolve('.audit-work/scenario01/model.bundle.mjs')).href);
const item = {
  component_id: 'it1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1, include_rebar: true,
};
for (const bearing of [3, 4, 5, 8]) {
  const design = {
    version: 2, bar_diameter_inches: 0.5,
    cover_inches: { side: 3, top: 3, bottom: 3 },
    supports: { mode: 'auto', spacing_inches: 24 },
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: bearing, max_spacing_x_inches: 12, max_spacing_z_inches: 12 }], inter_mat_ties: [] },
  };
  const m = calculateFoundationReinforcementModel(item, design, {});
  console.log(`bearing ${bearing}: status=${m.status} supports=${m.supports?.status} issues=` +
    (m.issues || []).map(i => `${i.code}(${i.severity})`).join(','));
  if (m.supports?.requirements) {
    console.log('  reqs:', JSON.stringify(m.supports.requirements.map(r => ({ h: r.required_height_inches, n: r.count }))));
  }
}
