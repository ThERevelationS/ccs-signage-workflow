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
const concrete = {
  wall_material_subtype: 'concrete',
  wall_unit_length_inches: 8, wall_unit_width_inches: 8, wall_unit_height_inches: 2.25,
  cost_per_unit: 150,
};
const shape = foundationWallRectangle(240, 240);
const run = (label, over, mat = brick) => {
  const r = calcWallCosts({
    wall: {}, wallShape: shape, wallMaterial: mat,
    includeInternalWall: false, wallHeightInches: 21, internalWallHeightInches: 21,
    mortarGapInches: 0.375, internalMortarGapInches: 0.375,
    wasteFraction: 0, settings: {}, ...over,
  });
  console.log(label, JSON.stringify({
    tb: r?.totalBricks?.toFixed?.(4) ?? r?.totalBricks, mc: r?.materialCost?.toFixed?.(2) ?? r?.materialCost,
    mb: r?.mortarBags, moc: r?.mortarCost, lc: r?.laborCost, lh: r?.laborHours, tc: r?.totalCost?.toFixed?.(2) ?? r?.totalCost,
    nc: r?.numCourses, fb: r?.finalBricks,
  }));
};
run('D-concrete:', {}, concrete);
run('D2-concrete+open:', { wall: { openings: [{ width_inches: 36, height_inches: 84 }] } }, concrete);
run('D3-concrete+waste:', { wasteFraction: 0.1 }, concrete);
run('F-mincharge-smallwall:', { wallShape: foundationWallRectangle(24, 24) });
run('G-override-qty:', { wallMaterial: { ...brick, custom_outer_material_qty: 500, custom_cost_per_unit: 2 } });
run('H-malformed-open:', { wall: { openings: [{ width_inches: 36, height_inches: 84 }, { width_inches: 'x' }] } });
run('I-int-concrete:', { includeInternalWall: true, internalMaterial: concrete });
run('null-noshape:', { wallShape: null });
