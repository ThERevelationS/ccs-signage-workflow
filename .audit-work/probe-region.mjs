import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneSelection.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/ssel', { recursive: true });
fs.writeFileSync('.audit-work/ssel/sel.bundle.mjs', bundle.outputFiles[0].text);
const m = await import(pathToFileURL(path.resolve('.audit-work/ssel/sel.bundle.mjs')).href);

const item = (id, x, z, extra = {}) => ({
  component_id: id, foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 36, depth_inches: 12,
  x_inches: x, z_inches: z, rotation_degrees: 0, ...extra,
});
const scene = { items: [item('a', 0, 0), item('b', 200, 200)], walls: [], poles: [{ component_id: 'p1', x_inches: 100, z_inches: 100 }] };
const region = (x1, z1, x2, z2) => ({ minX: x1, minZ: z1, maxX: x2, maxZ: z2 });

console.log('over-a:', JSON.stringify(m.sceneObjectsInRegion(scene, region(-10, -10, 60, 50))));
console.log('empty-area:', JSON.stringify(m.sceneObjectsInRegion(scene, region(60, 60, 90, 90))));
console.log('pole-only:', JSON.stringify(m.sceneObjectsInRegion(scene, region(90, 90, 110, 110))));
console.log('graze-edge:', JSON.stringify(m.sceneObjectsInRegion(scene, region(48, 0, 60, 20))), 'a spans x 0..48');
console.log('contain-mode-full:', JSON.stringify(m.sceneObjectsInRegion(scene, region(-10, -10, 60, 50), { mode: 'contain' })));
console.log('contain-mode-partial:', JSON.stringify(m.sceneObjectsInRegion(scene, region(10, 10, 60, 50), { mode: 'contain' })));
console.log('intersect-partial:', JSON.stringify(m.sceneObjectsInRegion(scene, region(10, 10, 60, 50), { mode: 'intersect' })));
// wall geometry
const wScene = { items: [], poles: [], walls: [{ component_id: 'w1', shape: { closed: false, points: [{ x: 0, z: 100 }, { x: 96, z: 100 }] } }] };
console.log('wall-crossed:', JSON.stringify(m.sceneObjectsInRegion(wScene, region(40, 90, 60, 110))));
console.log('wall-parallel-miss:', JSON.stringify(m.sceneObjectsInRegion(wScene, region(40, 120, 60, 130))));
// node id round-trips
const id = m.sceneNodeId.item('cmp-1');
console.log('nodeid:', id, 'parsed:', JSON.stringify(m.parseSceneNodeId(id)));
