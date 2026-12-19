import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneInput.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/sinp', { recursive: true });
fs.writeFileSync('.audit-work/sinp/inp.bundle.mjs', bundle.outputFiles[0].text);
const m = await import(pathToFileURL(path.resolve('.audit-work/sinp/inp.bundle.mjs')).href);

const item = (id, x, z, extra = {}) => ({
  component_id: id, foundation_type: 'spread_foot',
  length_inches: 48, width_inches: 36, depth_inches: 12,
  x_inches: x, z_inches: z, rotation_degrees: 0, quantity: 1, ...extra,
});
const scene = {
  items: [item('a', 0, 0)],
  poles: [{ component_id: 'p1', x_inches: 100, z_inches: 100 }],
  walls: [{ component_id: 'w1', shape: { closed: false, points: [{ x: 0, z: 200 }, { x: 96, z: 200 }] } }],
};
const kh = (h) => h ? `${h.kind}@${h.key ?? h.collection ?? '?'}` : 'null';
console.log('center-face:', kh(m.hitTestPlan(scene, { x: 24, z: 18 })));
console.log('corner:', kh(m.hitTestPlan(scene, { x: 1, z: 1 })), '(nw corner at 0,0 + vertex tol 4)');
console.log('edge-mid:', kh(m.hitTestPlan(scene, { x: 24, z: 1 })), '(north edge, far from corners)');
console.log('miss:', kh(m.hitTestPlan(scene, { x: 60, z: 60 })));
console.log('pole:', kh(m.hitTestPlan(scene, { x: 101, z: 101 })));
console.log('pole-overlap-priority:', kh(m.hitTestPlan({ items: [item('a', 90, 90)], poles: [{ component_id: 'p1', x_inches: 100, z_inches: 100 }], walls: [] }, { x: 100, z: 100 })), '(pole inside item footprint)');
console.log('wall-seg:', kh(m.hitTestPlan(scene, { x: 48, z: 201 })));
console.log('wall-vertex:', kh(m.hitTestPlan(scene, { x: 1, z: 200 })));
console.log('classify-in:', m.classifyPlanPoint({ x: 100, z: 100 }));
console.log('classify-out:', m.classifyPlanPoint({ x: 999, z: 100 }));
console.log('classify-inv:', m.classifyPlanPoint({ x: 'x', z: 1 }));
// rotated hit: item rotated 90deg at origin — the footprint swaps axes visually
console.log('rot-hit:', kh(m.hitTestPlan({ items: [item('r', 0, 0, { rotation_degrees: 90 })], poles: [], walls: [] }, { x: 12, z: 18 })), '(inside either way — square-ish test)');
// reverse index order: two overlapping identical items, later row wins
console.log('zorder:', m.hitTestPlan({ items: [item('bottom', 0, 0), item('top', 0, 0)], poles: [], walls: [] }, { x: 24, z: 18 })?.label);
