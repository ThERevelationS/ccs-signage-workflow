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
const r = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it2' });
console.log('RP1 before:', JSON.stringify(r.patches?.[0]?.before), 'patch:', JSON.stringify(r.patches?.[0]?.patch));
const rn = planReparent(scene(), 'pole:component:p1', { kind: 'item', componentId: 'it1' });
console.log('RP13 status:', rn.status, 'patch:', JSON.stringify(rn.patches?.[0]?.patch), 'before:', JSON.stringify(rn.patches?.[0]?.before));
const t = reparentTargetsFor(scene(), 'pole:component:p1');
console.log('RP20 targets type:', typeof t, Array.isArray(t), JSON.stringify(t).slice(0, 300));
