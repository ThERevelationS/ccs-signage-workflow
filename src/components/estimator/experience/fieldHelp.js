// Field-help registry for Guided mode (X1-02).
// Entry shape: { plain, what, typical, typicalSource?, safeDefault }.
//   plain:         the field's plain-language label (<= 5 words) — replaces the
//                  expert label in Guided mode.
//   what:          one sentence: what the value does to the estimate, derived
//                  from how the builder/calculator actually uses the field.
//   typical:       a real default that exists in code or settings — never
//                  invented. "" when there is none.
//   typicalSource: "file:line" pointing at the default's source. Required
//                  whenever `typical` is set (enforced by test-field-help).
//   safeDefault:   true only when the code default is safe for a novice to
//                  leave alone.
export const FIELD_HELP = {
  // ---- CNC (src/pages/CNCEstimator.jsx) ----
  "cnc.description": {
    plain: "Description",
    what: "What this line is — shown on the estimate.",
    typical: "",
  },
  "cnc.fixed_setup_hours": {
    plain: "Fixed setup hours",
    what: "Adds this many hours of setup labor once to the whole job, on top of the per-item setup percentage.",
    typical: "0 — no fixed setup", typicalSource: "CNCEstimator.jsx:78", safeDefault: true,
  },
  "cnc.setup_time_percentage": {
    plain: "Setup time percent",
    what: "Adds this percent of each item's machine time as setup labor.",
    typical: "20", typicalSource: "CNCEstimator.jsx:77", safeDefault: true,
  },
  "cnc.item_type": {
    plain: "Job type",
    what: "Panel, lettering or 3D carving — decides which size inputs this line shows and how it is priced.",
    typical: "panel", typicalSource: "CNCEstimator.jsx:169", safeDefault: true,
  },
  "cnc.material_type": {
    plain: "Material",
    what: "Picks which sheet material the part is cut from — sets its cost.",
    typical: "",
  },
  "cnc.material_thickness": {
    plain: "Material thickness",
    what: "Sets the thickness, which auto-fills the cut speed from CNC settings.",
    typical: "",
  },
  "cnc.quantity": {
    plain: "Quantity",
    what: "How many of this piece to cut — multiplies its time and material.",
    typical: "1", typicalSource: "CNCEstimator.jsx:173", safeDefault: true,
  },
  "cnc.length": {
    plain: "Length",
    what: "Panel length in inches — feeds the cut distance and material area.",
    typical: "",
  },
  "cnc.width": {
    plain: "Height",
    what: "Panel height in inches — feeds the cut distance and material area.",
    typical: "",
  },
  "cnc.letter_height": {
    plain: "Letter height",
    what: "Size of each letter in a lettering cut — drives cut distance.",
    typical: "",
  },
  "cnc.num_letters": {
    plain: "Number of letters",
    what: "How many letters to cut — multiplies the letter cut distance.",
    typical: "",
  },
  "cnc.cut_speed_ipm": {
    plain: "Cut speed",
    what: "Inches per minute the machine cuts; auto-set from the thickness and can be overridden.",
    typical: "50 on a new item (auto-recalculated from thickness)", typicalSource: "CNCEstimator.jsx:180", safeDefault: true,
  },

  // ---- Laser (src/pages/LaserEstimator.jsx) ----
  "laser.description": {
    plain: "Description",
    what: "What this line is — shown on the estimate.",
    typical: "",
  },
  "laser.item_type": {
    plain: "Item type",
    what: "Panel, lettering or engraving — decides which size inputs this line shows and how it is priced.",
    typical: "panel", typicalSource: "LaserEstimator.jsx:249", safeDefault: true,
  },
  "laser.material_type": {
    plain: "Material",
    what: "Picks which material the part is made from — sets its cost.",
    typical: "",
  },
  "laser.material_thickness": {
    plain: "Material thickness",
    what: "Sets the thickness used for material cost and cut settings.",
    typical: "",
  },
  "laser.quantity": {
    plain: "Quantity",
    what: "How many of this piece — multiplies its time and material.",
    typical: "1", typicalSource: "LaserEstimator.jsx:253", safeDefault: true,
  },
  "laser.length": {
    plain: "Length",
    what: "Piece length in inches — feeds area and machine time.",
    typical: "",
  },
  "laser.width": {
    plain: "Width",
    what: "Piece width in inches — feeds area and machine time.",
    typical: "",
  },
  "laser.letter_height": {
    plain: "Letter height",
    what: "Size of each letter — drives engraving/cut time.",
    typical: "",
  },
  "laser.num_letters": {
    plain: "Number of letters",
    what: "How many letters — multiplies the letter work time.",
    typical: "",
  },
  "laser.engrave_area_sqin": {
    plain: "Engraving area",
    what: "Square inches of engraving — prices engraving machine time.",
    typical: "",
  },
  "laser.fixed_setup_hours": {
    plain: "Fixed setup hours",
    what: "Flat setup labor hours added once to the whole job.",
    typical: "0.5", typicalSource: "LaserEstimator.jsx:94", safeDefault: true,
  },
  "laser.fixed_material_setup_cost": {
    plain: "Material setup cost",
    what: "Flat material-prep cost added once to the job.",
    typical: "0", typicalSource: "LaserEstimator.jsx:95", safeDefault: true,
  },

  // ---- Metal (src/pages/MetalEstimator.jsx) ----
  "metal.description": {
    plain: "Description",
    what: "What this line is — shown on the estimate.",
    typical: "",
  },
  "metal.item_type": {
    plain: "Item type",
    what: "Classifies the part so the right labor rates apply.",
    typical: "fabricated_letters", typicalSource: "MetalEstimator.jsx:152", safeDefault: true,
  },
  "metal.inventory_item_id": {
    plain: "Material",
    what: "Picks the stock metal — its cost per unit prices the length used.",
    typical: "",
  },
  "metal.material_length_ft": {
    plain: "Material length",
    what: "Feet of stock this piece needs — multiplied by the material's cost per unit.",
    typical: "",
  },
  "metal.supplies_cost": {
    plain: "Supplies cost",
    what: "Consumables cost added per piece.",
    typical: "0", typicalSource: "MetalEstimator.jsx:161", safeDefault: true,
  },
  "metal.quantity": {
    plain: "Quantity",
    what: "How many of this piece — multiplies its cost and labor.",
    typical: "1", typicalSource: "MetalEstimator.jsx:156", safeDefault: true,
  },
  "metal.fabrication_hours": {
    plain: "Fabrication hours",
    what: "Hours of fabrication labor, charged at the fabrication rate.",
    typical: "",
  },
  "metal.welding_hours": {
    plain: "Welding hours",
    what: "Hours of welding labor, charged at the welding rate.",
    typical: "",
  },
  "metal.finishing_hours": {
    plain: "Finishing hours",
    what: "Hours of finishing labor, charged at the finishing rate.",
    typical: "",
  },
  "metal.stock_length_ft": {
    plain: "Stock length",
    what: "Length of raw stock pieces — used for cut/utilization math.",
    typical: "20 ft", typicalSource: "MetalEstimator.jsx:1245", safeDefault: true,
  },

  // ---- Custom items (src/pages/CustomItemsEstimator.jsx) ----
  "custom_items.description": {
    plain: "Description",
    what: "What the line is — shown on the estimate.",
    typical: "",
  },
  "custom_items.quantity": {
    plain: "Quantity",
    what: "How many — multiplies the line cost.",
    typical: "1", typicalSource: "CustomItemsEstimator.jsx:15", safeDefault: true,
  },
  "custom_items.item_total_cost": {
    plain: "Line cost",
    what: "Total extended cost for this line before markup.",
    typical: "0", typicalSource: "CustomItemsEstimator.jsx:15", safeDefault: true,
  },
  "custom_items.item_type": {
    plain: "Type",
    what: "Groups the line for pricing and reporting.",
    typical: "fabrication", typicalSource: "CustomItemsEstimator.jsx:15", safeDefault: true,
  },
  "custom_items.unit": {
    plain: "Unit",
    what: "What one 'quantity' means — each, foot, hour and so on.",
    typical: "item", typicalSource: "CustomItemsEstimator.jsx:15", safeDefault: true,
  },

  // ---- Vinyl (src/pages/VinylEstimator.jsx + src/components/vinylEstimator/VinylWorkflowCard.jsx) ----
  "vinyl.install_environment": {
    plain: "Where it goes",
    what: "Interior or exterior — drives default site conditions on the install tab.",
    typical: "exterior", typicalSource: "VinylEstimator.jsx:653", safeDefault: true,
  },
  "vinyl.site_address": {
    plain: "Site address",
    what: "Where the work happens — used to figure travel mileage to the job.",
    typical: "",
  },
  "vinyl.spoilage_buffer_percent": {
    plain: "Waste buffer percent",
    what: "Adds this percent extra material to every part before nesting.",
    typical: "0", typicalSource: "VinylWorkflowCard.jsx:304", safeDefault: true,
  },
  "vinyl.setup_fee_floor": {
    plain: "Minimum charge",
    what: "Workflow minimum charge — raises the workflow total to this floor when the computed price is lower.",
    typical: "0 — no floor", typicalSource: "VinylWorkflowCard.jsx:317", safeDefault: true,
  },
  "vinyl.gutter_h_override": {
    plain: "Horizontal gutter",
    what: "Horizontal space left between nested parts on the roll.",
    typical: "auto — uses the calculated gutter (shown as the input placeholder)", typicalSource: "VinylWorkflowCard.jsx:393", safeDefault: true,
  },
  "vinyl.gutter_v_override": {
    plain: "Vertical gutter",
    what: "Vertical space left between nested parts on the roll.",
    typical: "auto — uses the calculated gutter (shown as the input placeholder)", typicalSource: "VinylWorkflowCard.jsx:403", safeDefault: true,
  },

  // ---- Channel letters (src/pages/ChannelLetterEstimator.jsx) ----
  "channel_letters.install_environment": {
    plain: "Where it goes",
    what: "Interior or exterior default for every line's drill and prep times — can be overridden per line.",
    typical: "exterior", typicalSource: "ChannelLetterEstimator.jsx:827", safeDefault: true,
  },
  "channel_letters.project_scope": {
    plain: "What this covers",
    what: "Letters + install, install only, or letters only — hidden tabs are excluded from totals.",
    typical: "full (letters + install)", typicalSource: "ChannelLetterEstimator.jsx:849", safeDefault: true,
  },
  "channel_letters.site_address": {
    plain: "Site address",
    what: "Where the install happens — travel cost is calculated from the shop to this address.",
    typical: "",
  },

  // ---- Maintenance (src/pages/MaintenanceEstimator.jsx + src/components/signMaintenance/ServiceItemRow.jsx) ----
  "maintenance.service_interval_months": {
    plain: "Service interval",
    what: "One-time visit or a repeat cycle — sets how often this service recurs.",
    typical: "0 (one-time service)", typicalSource: "MaintenanceEstimator.jsx:468", safeDefault: true,
  },
  "maintenance.install_environment": {
    plain: "Where the sign is",
    what: "Interior or exterior service call — drives some labor multipliers.",
    typical: "exterior", typicalSource: "MaintenanceEstimator.jsx:489", safeDefault: true,
  },
  "maintenance.site_address": {
    plain: "Site address",
    what: "Where the work happens — used for travel mileage.",
    typical: "",
  },
  "maintenance.markup_percent": {
    plain: "Markup percent",
    what: "Markup applied on top of the service cost.",
    typical: "0", typicalSource: "MaintenanceEstimator.jsx:64", safeDefault: true,
  },
  "maintenance.description": {
    plain: "Description",
    what: "What this service line is — shown on the estimate.",
    typical: "",
  },
  "maintenance.install_height_ft": {
    plain: "Install height",
    what: "Feet up where the work happens — drives equipment and labor time.",
    typical: "",
  },
  "maintenance.face_sqft": {
    plain: "Work area",
    what: "Square feet of face or work area — sizes material and time.",
    typical: "",
  },
  "maintenance.linear_feet": {
    plain: "Linear feet",
    what: "Length of run to service — sizes material and time.",
    typical: "",
  },

  // ---- Painting (src/pages/PaintingEstimator.jsx) ----
  "painting.paint_supplies_per_sqft": {
    plain: "Supplies per sq ft",
    what: "Supplies dollars added per square foot per paint color on the job.",
    typical: "1.25 (the Painting Settings default)", typicalSource: "PaintingEstimator.jsx:88", safeDefault: true,
  },
  "painting.item_type": {
    plain: "Type",
    what: "What shape is being painted — picks the size inputs for the line.",
    typical: "panel", typicalSource: "PaintingEstimator.jsx:488", safeDefault: true,
  },
  "painting.thickness": {
    plain: "Thickness",
    what: "Piece thickness — feeds the paintable edge area.",
    typical: "",
  },
  "painting.quantity": {
    plain: "Quantity",
    what: "How many of this piece — multiplies its paint and labor.",
    typical: "",
  },
  "painting.paint_sides": {
    plain: "Paint sides",
    what: "One or both faces get paint and mask area.",
    typical: "one_side", typicalSource: "PaintingEstimator.jsx:524", safeDefault: true,
  },
  "painting.length": {
    plain: "Length",
    what: "Piece length in inches — feeds the paintable face area.",
    typical: "",
  },
  "painting.width": {
    plain: "Width",
    what: "Piece width in inches — feeds the paintable face area.",
    typical: "",
  },
  "painting.letter_height": {
    plain: "Letter height",
    what: "Letter size — feeds the paintable area for letter items.",
    typical: "",
  },
  "painting.num_letters": {
    plain: "Number of letters",
    what: "How many letters — multiplies the paintable letter area.",
    typical: "",
  },
  "painting.paint_mask_sqft": {
    plain: "Mask area",
    what: "Square feet of masking for this item — auto-filled from its size.",
    typical: "",
  },
  "painting.fixed_waste_gallons": {
    plain: "Extra waste",
    what: "Extra paint waste added for this item, in gallons.",
    typical: "",
  },
  "painting.base_supplies_cost": {
    plain: "Item supplies cost",
    what: "Flat supplies cost added to this item.",
    typical: "",
  },
  "painting.edge_complexity_multiplier": {
    plain: "Edge complexity",
    what: "Multiplier for intricate edges on complex shapes — raises labor time.",
    typical: "",
  },

  // ---- Brick & stone (src/components/estimator/brick/BrickGeometryPanel.jsx) ----
  "brick_stone.selected_material_id": {
    plain: "Material",
    what: "Which catalog brick or stone this structure is built from — sets the unit cost.",
    typical: "",
  },
  "brick_stone.bricks_along_length": {
    plain: "Bricks long",
    what: "Bricks per row along the wall's length — sets the wall size.",
    typical: "6", typicalSource: "BrickGeometryPanel.jsx:12", safeDefault: true,
  },
  "brick_stone.bricks_along_width": {
    plain: "Bricks wide",
    what: "Bricks per row across the wall's width — sets the wall size.",
    typical: "9", typicalSource: "BrickGeometryPanel.jsx:13", safeDefault: true,
  },
  "brick_stone.courses_high": {
    plain: "Rows high",
    what: "How many brick courses tall the wall is — sets its height.",
    typical: "5", typicalSource: "BrickGeometryPanel.jsx:14", safeDefault: true,
  },
  "brick_stone.layers": {
    plain: "Layers deep",
    what: "How many brick layers deep the wall is — multiplies material.",
    typical: "1", typicalSource: "BrickGeometryPanel.jsx:15", safeDefault: true,
  },
  "brick_stone.mortar_gap": {
    plain: "Mortar gap",
    what: "Inches of mortar between bricks — sizes the finished wall.",
    typical: "0.375 in", typicalSource: "BrickGeometryPanel.jsx:16", safeDefault: true,
  },
  "brick_stone.waste_factor": {
    plain: "Waste factor",
    what: "Multiplier for cutting loss — 1.1 orders 10% extra material.",
    typical: "1.1", typicalSource: "BrickGeometryPanel.jsx:17", safeDefault: true,
  },

  // ---- Foundation (src/components/estimator/foundation/FoundationItemCard.jsx) ----
  "foundation.description": {
    plain: "Description",
    what: "What this footing or item is — shown on the estimate and field sheet.",
    typical: "",
  },
  "foundation.quantity": {
    plain: "Quantity",
    what: "How many of this footing — multiplies its concrete and labor.",
    typical: "1", typicalSource: "FoundationItemCard.jsx:218", safeDefault: true,
  },
  "foundation.depth_inches": {
    plain: "Depth",
    what: "How deep the footing digs — drives concrete volume and labor.",
    typical: "",
  },
  "foundation.grade_offset_inches": {
    plain: "Height above grade",
    what: "How far the footing top sits above or below grade — affects forming.",
    typical: "",
  },
  "foundation.rotation_degrees": {
    plain: "Rotation",
    what: "Rotates the footing on the layout canvas — placement only.",
    typical: "",
  },
  "foundation.length_inches": {
    plain: "Length",
    what: "Footing length in inches — drives concrete volume.",
    typical: "",
  },
  "foundation.width_inches": {
    plain: "Width",
    what: "Footing width in inches — drives concrete volume.",
    typical: "",
  },
  "foundation.diameter": {
    plain: "Diameter",
    what: "Round footing diameter in inches — drives concrete volume.",
    typical: "",
  },
  "foundation.selected_concrete_id": {
    plain: "Concrete",
    what: "Which concrete mix to price — blank uses the project rate.",
    typical: "",
  },
  "foundation.excavation_method": {
    plain: "Excavation method",
    what: "How the hole is dug — picks the excavation labor rate.",
    typical: "",
  },
  "foundation.selected_forming_id": {
    plain: "Forming material",
    what: "What the above-grade part is formed with — sets forming cost.",
    typical: "",
  },
  "foundation.custom_concrete_cost_per_cy": {
    plain: "Concrete cost override",
    what: "Your own $/yard for this item — overrides the project concrete rate.",
    typical: "",
  },
  "foundation.include_rebar": {
    plain: "Rebar",
    what: "Turn on steel reinforcement — adds rebar material and labor to this item.",
    typical: "",
  },
  "foundation.include_forming": {
    plain: "Forming",
    what: "Charge for above-grade forming on this item.",
    typical: "",
  },
  "foundation.include_finishing": {
    plain: "Finishing",
    what: "Charge finishing labor on this item.",
    typical: "",
  },
  "foundation.is_new_sign_location": {
    plain: "New sign location",
    what: "Marks this footing as a new install rather than a reuse — affects the labor included.",
    typical: "",
  },
};

export function getFieldHelp(id) {
  const entry = FIELD_HELP[id];
  return entry ? { id, ...entry } : null;
}
