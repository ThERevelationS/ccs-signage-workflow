import { build } from 'esbuild';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
await build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementDraft.js', 'src/components/estimator/foundation/foundationReinforcementModel.js'],
  bundle: true, format: 'esm', platform: 'node',
  outdir: '.audit-work/probe-deep-out', outExtension: { '.js': '.mjs' },
  splitting: true,
  external: ['react', 'react-dom'],
  logLevel: 'silent',
});
const dm = await import(pathToFileURL(path.resolve('.audit-work/probe-deep-out/foundationReinforcementDraft.mjs')).href);
const mm = await import(pathToFileURL(path.resolve('.audit-work/probe-deep-out/foundationReinforcementModel.mjs')).href);
console.log('draft exports:', Object.keys(dm).slice(0, 12).join(','));
console.log('model exports:', Object.keys(mm).slice(0, 12).join(','));
const item = { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 24 };
const real = dm.createFoundationReinforcementDraft(item);
console.log('real draft design keys:', Object.keys(real.design || {}));
console.log('real draft schema:', real.schema_version, '| design.sample:', JSON.stringify(real.design).slice(0, 400));
const draft = {
  ...real,
  design: {
    ...real.design,
    bar_diameter_inches: 0.5,
    cover_inches: { side: 2, top: 3, bottom: 3 },
    supports: { ...real.design.supports, mode: 'auto', spacing_inches: 36 },
    spread: { ...real.design.spread, mats: [{ mat_id: 'm1', bearing_elevation_inches: 20, spacing_x_inches: 18, spacing_z_inches: 18 }] },
  },
};
const prep = dm.prepareFoundationReinforcementDraft(draft);
console.log('prep issues:', JSON.stringify((prep.issues || []).slice(0, 8)));
console.log('prep keys:', prep.prepared ? Object.keys(prep.prepared) : 'NO PREPARED');
if (prep.prepared) {
  const model = mm.calculateFoundationReinforcementModel(item, prep.prepared.design, {});
  console.log('model status:', model?.status);
  console.log('model issues:', JSON.stringify((model?.issues || []).slice(0, 12), null, 1));
  console.log('supports:', JSON.stringify(model?.supports).slice(0, 400));
  console.log('design keys:', Object.keys(prep.prepared.design || {}));
}
