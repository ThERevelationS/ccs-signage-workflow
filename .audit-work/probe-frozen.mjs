import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/foundationReinforcementFrozenPricing.js'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom'],
});
fs.mkdirSync('.audit-work/frz', { recursive: true });
fs.writeFileSync('.audit-work/frz/frz.bundle.mjs', bundle.outputFiles[0].text);
const m = await import(pathToFileURL(path.resolve('.audit-work/frz/frz.bundle.mjs')).href);

// A steel material part: 135ft @ 0.42 = 56.70 material; labor separate.
const part = {
  part_type: 'material', part_subtype: 'rebar', part_key: 'foundation:item:0:rebar_material',
  quantity: 135, unit: 'ft',
  current_unit_cost: 0.42, current_extended_cost: 135 * 0.42,
  calculation_snapshot: {
    basis: {
      unit: 'ft', cost_per_ft: 0.42, labor_rate_per_hour: 60,
      labor_hours_per_ft: 0.02, labor_hours_per_connection: 0.05,
      bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668, quantity_override_ft: null,
    },
    rate_sources: [
      { key: 'foundation_main_labor_rate', source: 'settings', value: 60 },
    ],
  },
  pricing_basis_snapshot: {
    reinforcement: {
      version: 1, calculation_version: 2, component_id: 'cmp-1',
      engineering_approved: false, procurement_ready: false,
      amounts: {
        geometry_feet: 135, priced_feet: 135, geometry_weight_lbs: 90.18, priced_weight_lbs: 90.18,
        material_cost: 135 * 0.42, labor_cost: (135 * 0.02 + 81 * 0.05) * 60, labor_hours: 135 * 0.02 + 81 * 0.05, steel_cost: 135 * 0.42 + (135 * 0.02 + 81 * 0.05) * 60, connection_count: 81,
      },
      material: {
        kind: 'catalog', inventory_id: 'rebar1', pricing_unit: 'ft',
        cost_per_ft: 0.42, bar_diameter_inches: 0.5, weight_lb_per_ft: 0.668,
      },
      physical_quantity_ft: 135, priced_quantity_ft: 135,
      geometry_weight_lbs: 90.18, priced_weight_lbs: 90.18, connection_count: 81,
    },
  },
};
try {
  const frame = m.captureFoundationReinforcementFrozenPricing(part);
  console.log('CAPTURED ok — state:', frame.state, 'type:', frame.part_type);
} catch (e) {
  console.log('capture FAIL:', e.message);
}
