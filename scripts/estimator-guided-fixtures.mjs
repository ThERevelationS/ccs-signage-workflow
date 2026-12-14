import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { ESTIMATOR_MODULES } from "../base44/shared/estimatorModules.js";

// Compile the actual bridge expressions against deterministic calculator inputs.
// No page bootstrap, staff reads, saved project fetches or external services.
const inputs = {
  cnc: `
    const result = calcCncPricing({ machine_rate_per_hour: 75, labor_rate: 45,
      setup_time_percentage: 20, fixed_setup_hours: 1.5, items: [{
        item_type: "panel", material_type: "Wood", material_thickness: "3/4",
        quantity: 2, length: 96, width: 48, cut_speed_ipm: 50, carve_speed_sqipm: 10
      }] }, { min_cnc_labor_hours: 0, cnc_cut_speed_3_4: 50, wood_cnc_cut_multiplier: 1 });
    const { totalMachine, totalLabor } = result.totals;
    const totalCost = totalMachine + totalLabor;`,
  laser: `
    const result = calcLaserPricing({ id: "fixture", machine_rate_per_hour: 100, labor_rate: 75,
      engraving_machine_rate_per_hour: 80, engraving_labor_rate: 40, parameter_handling_time_percentage: 15,
      engraving_handling_time_percentage: 20, fixed_setup_hours: 0.5, fixed_material_setup_cost: 4,
      items: [{ item_type: "panel", material_type: "Acrylic", material_thickness: "1/4",
        quantity: 2, length: 24, width: 12, total_cut_length_inches: 144, cut_speed_ipm: 20,
        engrave_area_sqin: 0, engrave_speed_sqipm: 5 }] }, { acrylic_cut_multiplier: 1, cut_speed_1_4: 20 });
    const calculated = result.calc;
    const displayTotalCost = calculated.total_machine_cost + calculated.total_supplies_cost + calculated.total_labor_cost;`,
  metal: `
    const result = calcMetalProject({ fabrication_rate: 65, welding_rate: 75, finishing_rate: 55,
      items: [{ item_type: "fabricated_letters", inventory_item_id: "al", material_length_ft: 10,
        supplies_cost: 5, quantity: 2, fabrication_hours: 1.5, welding_hours: 0.5, finishing_hours: 0.25,
        material_cost: 125, fabrication_cost: 97.5, welding_cost: 37.5, finishing_cost: 13.75 }]
    }, { inventory: [{ id: "al", cost_per_unit: 12.5, unit_type: "per_foot" }] });
    const { totalMaterialsCost, totalSuppliesCost, totalFabricationCost, totalWeldingCost, totalFinishingCost, grandTotal } = result.calc;`,
  brick_stone: `
    const result = calcBrickStoneAvailability({ selected_material_id: "brick", mortar_gap: 0.375,
      courses_high: 4, layers: 1, bricks_along_length: 8, bricks_along_width: 2, waste_factor: 1.1,
      mortar_bag_cost: 12, bricks_per_hour: 40, labor_rate_per_hour: 55, markup_percent: 15 },
      { id: "brick", length: 8, height: 2.25, width: 4, cost_per_unit: 1.25 });
    const totals = result.calc;`,
  maintenance: `
    const result = calcMaintenanceProject({ items: [{ sign_type: "flush_channel", size: "medium",
      qty: 10, installation_height_feet: 12, actions: ["clean"], materials: [] }],
      travel_miles_round_trip: 0, total_travel_cost: 0, markup_percent: 15,
      supplies_percent_of_materials: 10, extra_supplies_cost: 4 },
      { settings: { maintenance_tech_rate: 65 }, rates: [{ id: "rate", sign_type: "flush_channel",
        action: "clean", is_enabled: true, base_minutes_m: 30, base_minutes_flat: 30 }] });
    const priced = result, recalculated = result.calc.totals;`,
  painting: `
    const result = calcPaintingProject({ paint_supplies_per_sqft: 1.25, items: [{
      item_type: "panel", thickness: "1/2", length: 96, width: 48, quantity: 2, paint_sides: "one_side",
      paint_colors: ["Red"], paint_mask_sqft: 10, edge_complexity_multiplier: 1,
      fixed_waste_gallons: 0, base_supplies_cost: 0 }] }, {
      default_labor_rate: 60, min_labor_hours: 0, min_paint_cost: 0, default_paint_supplies_per_sqft: 1.25,
      paint_cost_per_unit: 200, paint_unit: "gallon", hardener_cost_per_unit: 80, hardener_unit: "quart",
      reducer_cost_per_unit: 60, reducer_unit: "gallon", paint_mix_ratio: 4, hardener_mix_ratio: 1,
      reducer_mix_ratio: 0.5, mixed_paint_coverage_sqft_per_gallon: 350, paint_waste_multiplier: 1.25,
      fixed_paint_waste_gallons: 0, paint_mask_rate_per_sqft: 0.75, paint_mask_machine_cutting_rate_per_sqft: 0.1,
      paint_mask_application_labor_rate_per_sqft: 0.5, paint_mask_cutting_labor_rate_per_sqft: 0.25,
      base_labor_hours_per_sqft: 0.05, setup_time_labor_hours: 0.5, paint_mixing_labor_hours: 0.25,
      color_change_setup_hours: 0.25, paint_gun_cleaning_hours: 0.15, one_side_paint_multiplier: 1,
      both_sides_paint_multiplier: 1.85, additional_color_multiplier: 1.1, simple_complexity_multiplier: 1,
      moderate_complexity_multiplier: 1.4, complex_complexity_multiplier: 1.8, letter_perimeter_factor: 2.5,
      panel_labor_tiers: "[]", complex_shapes_labor_tiers: "[]", lettering_labor_tiers: "[]"
    });
    const totals = result.calc.totals;`,
  channel_letters: `
    const settings = { letters_channel_flush_per_inch: 9, install_installer_rate: 65, install_labor_rate: 65,
      install_drill_rate_medium__exterior__h0_12: 50, install_prep_rate_medium__exterior__h0_12: 100,
      install_electrical_rate_medium__exterior__h0_12: 15, install_wall_eifs_multiplier: 1 };
    const result = calcChannelProject({ project: { project_scope: "full", install_environment: "exterior",
      letter_purchases: [{ id: "letters", letter_type: "channel_flush_mounted", qty: 5, size_value: 24,
        create_install_item: false, unit_cost_override: false, backer_enabled: false }],
      items: [{ installation_type: "flush_mount", qty_letters: 5, letter_size: "medium", letter_height_inches: 24,
        installation_height_feet: 12, wall_material: "eifs", materials: [] }],
      personnel: [{ role: "Installer", hourly_rate: 65, hours: 8, total_cost: 520 }],
      letters_delivery_fee: 25, letters_markup_percent: 10, travel_miles_round_trip: 0, total_travel_cost: 0,
      supplies_percent_of_materials: 10, extra_supplies_cost: 0, markup_percent: 20 }, settings });
    const pricing = result, recalculated = result.recalculated;
    if (!result.issues.length && !(recalculated.labor_cost > 0)) throw Error("Fixture must exercise competing labor bases");`,
  vinyl: `
    const workflow = { id: "job", vinyl_id: "v", printer_id: "p", apply_print: true, apply_cut: false,
      apply_laminate: false, apply_transfer_tape: false, personnel: [],
      items: [{ id: "decal", width_inches: 12, height_inches: 8, quantity: 2, bleed_inches: 0.125 }] };
    const result = calcVinylWorkflow({ workflow, index: 0, vinyls: [{ id: "v", roll_width_inches: 54,
      roll_length_yards: 50, pricing_mode: "per_sqft", cost_per_sqft: 0.5 }],
      machines: [{ id: "p", machine_type: "printer", machine_hourly_rate: 35, print_speed_sqft_per_hour: 400,
        warmup_minutes: 2, media_load_minutes: 1, calibration_minutes_per_job: 1, print_cost_per_sqin: 0.002,
        print_cost_per_sqin_high_quality: 0.003, operator_hourly_rate: 45, left_margin_inches: 0.5,
        right_margin_inches: 0.5, leading_edge_inches: 4, trailing_edge_inches: 2,
        default_gutter_horizontal_inches: 0.25, default_gutter_vertical_inches: 0.25,
        default_bleed_inches: 0.125, max_media_width_inches: 54 }] });
    const project = { workflows: [{ ...workflow, _calc: result.calc }], supplies_percent_of_materials: 5, markup_percent: 10 };
    const rollup = rollupVinylProject(project);`,
  foundation: `
    const calc = calcProject({ items: [], excavation_method: "hand_dig", selected_equipment: [{
      _id: "rental", equipment_id: "eq", rental_period: "day", rental_duration: 2,
      include_delivery: true, attachment_counts: {} }] }, [{ id: "eq", material_type: "excavation_equipment",
      material_name: "Excavator", cost_per_day: 100, cost_per_week: 500, pickup_delivery_cost: 20,
      is_spread_foot_excavation: true }], {}, { savedProject: null });
    const result = { issues: [...calc.catalogIssues, ...calc.inputIssues] };`,
  custom_items: `
    const project = { items: [{ description: "Private crate", quantity: 2, item_total_cost: 25 },
      { description: "Private fitting", quantity: 4, item_total_cost: 12.25 }] };
    const result = {};`,
};

export async function calculateFrames() {
  const cases = [];
  for (const { key, builderPath } of ESTIMATOR_MODULES) {
    const page = await readFile(`src/pages${builderPath}.jsx`, "utf8");
    const bridge = page.match(/    total: [^\n]+\n    costBreakdown:[\s\S]*? : null,/);
    assert.ok(bridge && inputs[key], `Missing bridge fixture for ${key}`);
    const label = page.match(/    totalLabel: "[^"]+",/)?.[0] || "";
    const helpers = key === "foundation" ? page.slice(page.indexOf("const frameTotals ="), page.indexOf("const { bridged } = useBuilderBridge"))
      : key === "custom_items" ? page.match(/const num = [^\n]+/)[0] + "\n" + page.match(/const sumTotal = [^\n]+/)[0] : "";
    cases.push(`${key}: (() => {
      ${inputs[key]}
      ${helpers}
      const allIssues = result.issues || [];
      const frame = (pricingBlocked, pricingUnavailable) => ({ ${bridge[0]} ${label} });
      return { issues: allIssues.map(i => i.code), held: !!(result.held || result.calc?.pricingUnavailable),
        current: frame(false, false), blocked: frame(true, true).costBreakdown };
    })()`);
  }
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { builderCostBreakdown } from "@/components/estimator/experience/builderCostBreakdown";
      import { calcCncPricing } from "@/components/estimator/cnc/cncPricingAvailability";
      import { calcLaserPricing } from "@/components/estimator/laser/laserPricingAvailability";
      import { calcMetalProject } from "@/components/estimator/metal/metalPricingAvailability";
      import { calcProject } from "@/components/estimator/foundation/foundationCalc";
      import { calcPaintingProject } from "@/components/estimator/paint/paintPricingAvailability";
      import { calcBrickStoneAvailability } from "@/components/estimator/brick/brickPricingAvailability";
      import { calcMaintenanceProject } from "@/components/signMaintenance/maintenancePricingAvailability";
      import { calcChannelProject } from "@/components/channelLetterInstall/channelLetterPricingAvailability";
      import { calcVinylWorkflow } from "@/components/vinylEstimator/vinylPricingAvailability";
      import { rollupVinylProject } from "@/components/vinylEstimator/vinylProjectHelpers";
      export default { ${cases.join(",\n")} };` },
    alias: { "@": resolve("src") }, bundle: true, write: false, platform: "node", format: "cjs",
  });
  const module = { exports: {} };
  new Function("module", bundle.outputFiles[0].text)(module);
  return module.exports.default;
}
