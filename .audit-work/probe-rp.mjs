import { pathToFileURL } from 'node:url';
import path from 'node:path';
const mod = await import(pathToFileURL(path.resolve('.audit-work/reparent/model.bundle.mjs')).href);
const { planReparent, reparentTargetsFor } = mod;
const scene = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12, x_inches: 0, z_inches: 0 },
    { component_id: 'it2', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12, x_inches: 200, z_inches: 100 },
  ],
  walls: [
    { component_id: 'w1', shape: { closed: false, segments: [
      { length: 100, component_id: 'seg1' }, { length: 80, component_id: 'seg2' },
    ] } },
  ],
  poles: [
    { component_id: 'p1', foundation_component_id: 'it1', x_inches: 24, z_inches: 24 },
  ],
  wall_caps: [
    { component_id: 'c1', wall_component_id: 'w1', wall_index: 0 },
  ],
  signage_cabinets: [
    { component_id: 'cb1', mount: 'pole', pole_component_id: 'p1', pole_index: 0 },
  ],
});
const r = planReparent(scene(), 'pole:p1', { kind: 'item', componentId: 'it2' });
console.log('RP1 probe:', JSON.stringify({ status: r.status, reason: r.reason, detail: r.detail }));
// try alternate target shapes
for (const t of [
  { kind: 'item', component_id: 'it2' },
  'item:it2',
  { collection: 'items', index: 1 },
]) {
  const r2 = planReparent(scene(), 'pole:p1', t);
  console.log('target', JSON.stringify(t), '→', r2.status, r2.reason ?? 'ok');
}
