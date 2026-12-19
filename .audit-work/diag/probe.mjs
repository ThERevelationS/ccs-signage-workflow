import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneDiagnostics.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.writeFileSync('.audit-work/diag/diag.bundle.mjs', bundle.outputFiles[0].text);
const m = await import(pathToFileURL(path.resolve('.audit-work/diag/diag.bundle.mjs')).href);
const item = (id, x, z, extra = {}) => ({
  component_id: id, foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 36, depth_inches: 12,
  x_inches: x, z_inches: z, rotation_degrees: 0, ...extra,
});
const kinds = (scene) => m.foundationSceneDiagnostics(scene).map((f) => `${f.severity}:${f.kind}`);
console.log('apart:', JSON.stringify(kinds({ items: [item('a', 0, 0), item('b', 200, 0)] })));
console.log('overlap:', JSON.stringify(kinds({ items: [item('a', 0, 0), item('b', 20, 0)] })));
console.log('touching:', JSON.stringify(kinds({ items: [item('a', 0, 0), item('b', 48, 0)] })));
console.log('oob:', JSON.stringify(kinds({ items: [item('a', 470, 0)] })));
console.log('unplaced:', JSON.stringify(kinds({ items: [{ component_id: 'x', foundation_type: 'spread_foot', length_inches: 48, width_inches: 36, depth_inches: 12 }] })));
console.log('rot45:', JSON.stringify(kinds({ items: [item('a', 0, 0), item('b', 44, -4, { rotation_degrees: 45 })] })));
