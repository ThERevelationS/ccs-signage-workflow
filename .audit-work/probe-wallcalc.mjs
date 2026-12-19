import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/wallCalculator.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
}).catch(e => { console.error('BUILD FAIL', e.message.slice(0, 400)); process.exit(1); });
fs.mkdirSync('.audit-work/wallcalc-probe', { recursive: true });
fs.writeFileSync('.audit-work/wallcalc-probe/wall.bundle.mjs', bundle.outputFiles[0].text);
const mod = await import(pathToFileURL(path.resolve('.audit-work/wallcalc-probe/wall.bundle.mjs')).href);
console.log('exports:', Object.keys(mod).join(','));

const { calcWallCosts, foundationWallRectangle } = mod;

const brick = {
  wall_material_subtype: 'brick',
  wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25,
  cost_per_unit: 1.0,
};
const shape = foundationWallRectangle(240, 240);
console.log('rect segments:', JSON.stringify(shape?.segments), 'closed:', shape?.closed);

// Fixture A: plain brick rectangle, 21in height
const a = calcWallCosts({
  wall: {}, wallShape: shape, wallMaterial: brick,
  includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
  mortarGapInches: 0.375, internalMortarGapInches: 0.375,
  wasteFraction: 0, settings: {},
});
console.log('A:', JSON.stringify({ totalBricks: a.totalBricks, finalBricks: a.finalBricks, materialCost: a.materialCost, mortarBags: a.mortarBags, mortarCost: a.mortarCost, laborCost: a.laborCost, laborHours: a.laborHours, totalLinearInches: a.totalLinearInches, numCourses: a.numCourses, totalCost: a.totalCost }));
