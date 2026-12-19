import { pathToFileURL } from 'node:url';
import path from 'node:path';
const mod = await import(pathToFileURL(path.resolve('.audit-work/dupmirror/model.bundle.mjs')).href);
const { duplicateFoundationAssembly } = mod;
let seq = 0;
const createId = (kind) => `clone-${kind}-${++seq}`;
const project = () => ({
  items: [
    { component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 48, depth_inches: 12,
      x_inches: 20, z_inches: 30, rotation_degrees: 0 },
  ],
  walls: [],
  poles: [
    { component_id: 'p1', foundation_component_id: 'it1', x_inches: 40, z_inches: 50 },
  ],
  wall_caps: [],
  signage_cabinets: [],
});
const r = duplicateFoundationAssembly(project(), { component_ids: ['it1'], include_dependents: false, createId });
console.log('patch keys:', Object.keys(r.patch));
console.log('poles in patch:', JSON.stringify(r.patch.poles ?? 'ABSENT'));
console.log('items len:', r.patch.items?.length);
