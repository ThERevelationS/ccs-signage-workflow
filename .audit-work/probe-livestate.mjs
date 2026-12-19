import { build } from 'esbuild';
import path from 'node:path';
await build({
  entryPoints: ['src/components/estimator/foundation/foundationSupportDerivationSummary.js'],
  bundle: true, format: 'esm', platform: 'node',
  outfile: '.audit-work/probe-livestate-bundle.mjs',
  external: ['react', 'react-dom'],
  logLevel: 'silent',
});
const { pathToFileURL } = await import('node:url');
const mod = await import(pathToFileURL(path.resolve('.audit-work/probe-livestate-bundle.mjs')).href);
const { foundationSupportDerivationSummary } = mod;
// replicate the live state: spread 48x48x24, bar .5, covers 2/3/3,
// mat bearing 20 spacing 18x18, supports auto spacing 36
const item = { component_id: 'it1', footing_type: 'spread', length_inches: 48, width_inches: 48, depth_inches: 24 };
const draft = {
  design: {
    bar_diameter_inches: 0.5,
    cover: { side_inches: 2, top_inches: 3, bottom_inches: 3 },
    supports: { mode: 'auto', spacing_inches: 36 },
    spread_mats: [{ mat_id: 'm1', bearing_elevation_inches: 20, spacing_x_inches: 18, spacing_z_inches: 18 }],
    inter_mat_ties: [],
  },
};
const r1 = foundationSupportDerivationSummary(item, draft);
console.log('plain item:', JSON.stringify(r1));
// variants: string dims, include_rebar, version 2
for (const [name, it, d] of [
  ['string-dims', { ...item, length_inches: '48', width_inches: '48', depth_inches: '24' }, draft],
  ['include_rebar', { ...item, include_rebar: true }, draft],
  ['version2', { ...item, reinforcement_calculation_version: 2 }, draft],
  ['string-bearing', item, { design: { ...draft.design, spread_mats: [{ mat_id: 'm1', bearing_elevation_inches: '20', spacing_x_inches: '18', spacing_z_inches: '18' }] } }],
]) {
  console.log(name + ':', JSON.stringify(foundationSupportDerivationSummary(it, d)));
}
