import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { calcWallCosts, foundationWallRectangle } = await import(
  pathToFileURL(path.resolve('.audit-work/wallcalc-probe/wall.bundle.mjs')).href
);
const brick = {
  wall_material_subtype: 'brick',
  wall_unit_length_inches: 8, wall_unit_width_inches: 4, wall_unit_height_inches: 2.25,
  cost_per_unit: 1.0,
};
const shape = foundationWallRectangle(240, 240);
const run = (label, over) => {
  const r = calcWallCosts({
    wall: {}, wallShape: shape, wallMaterial: brick,
    includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
    mortarGapInches: 0.375, internalMortarGapInches: 0.375,
    wasteFraction: 0, settings: {}, ...over,
  });
  console.log(label, JSON.stringify({
    totalBricks: r?.totalBricks, materialCost: r?.materialCost, mortarBags: r?.mortarBags,
    mortarCost: r?.mortarCost, laborCost: r?.laborCost, totalCost: r?.totalCost,
    intBricks: r?.internalTotalBricks, intMatCost: r?.internalMaterialCost,
    intMortarBags: r?.internalMortarBags, intLabor: r?.internalLaborCost, intHours: r?.internalLaborHours,
  }));
};
run('B-open36x84:', { wall: { openings: [{ width_inches: 36, height_inches: 84 }] } });
run('C-waste10-bond.5:', { wasteFraction: 0.1, wall: { bond_fraction: 0.5 } });
run('E-internal:', { includeInternalWall: true, internalMaterial: brick });
run('E2-internal+opening:', { includeInternalWall: true, internalMaterial: brick, wall: { openings: [{ width_inches: 36, height_inches: 84 }] } });
run('E3-internal+waste+bond:', { includeInternalWall: true, internalMaterial: brick, wasteFraction: 0.1, wall: { bond_fraction: 0.5 } });
