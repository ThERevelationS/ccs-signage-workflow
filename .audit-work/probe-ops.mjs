import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationSceneEditOps.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/editops', { recursive: true });
fs.writeFileSync('.audit-work/editops/ops.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/editops/ops.bundle.mjs')).href);
const { moveSelectionPatch, alignSelectionPatch, typedItemPatch, itemResizePatch, rotateItemBy, sceneWithOpPatches, deleteSelectionPlan } = mod;

const scene = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 36, depth_inches: 12, x_inches: 10, z_inches: 20, rotation_degrees: 0 },
    { component_id: 'it2', foundation_type: 'spread_foot', length_inches: 24, width_inches: 24, depth_inches: 12, x_inches: 100, z_inches: 80, rotation_degrees: 0 },
  ],
  walls: [], poles: [], wall_caps: [], signage_cabinets: [],
});

// move
const mv = moveSelectionPatch(scene(), ['item:component:it1'], { dx: 15, dz: -5 });
console.log('move:', JSON.stringify({ status: mv.status, patch: mv.patches?.[0]?.patch, before: mv.patches?.[0]?.before }));

// resize east handle — unrotated
const rs = itemResizePatch(scene().items[0], 'e', { x: 100, z: 38 });
console.log('resize e:', JSON.stringify({ status: rs.status, patch: rs.patches?.[0]?.patch ?? rs.patch }));

// rotate
const ro = rotateItemBy(scene().items[0], 30);
console.log('rotate:', JSON.stringify({ status: ro.status, patch: ro.patches?.[0]?.patch ?? ro.patch }));

// typed
const tp = typedItemPatch(scene().items[0], { length_inches: 60 });
console.log('typed:', JSON.stringify({ status: tp.status, patch: tp.patches?.[0]?.patch ?? tp.patch }));

// align left
const al = alignSelectionPatch(scene(), ['item:component:it1', 'item:component:it2'], 'left');
console.log('align-left:', JSON.stringify({ status: al.status, patches: al.patches?.map(p => ({ i: p.index, patch: p.patch })) }));

// delete
const del = deleteSelectionPlan(scene(), ['item:component:it1']);
console.log('delete:', JSON.stringify(del).slice(0, 300));
