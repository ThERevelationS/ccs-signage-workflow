// zzCleanupModel — pure detection and link-chain logic for zzCleanupAction,
// extracted so the contract is directly testable. The X5/X7 validation programs
// left QA artifacts in entities the original L-09 sweep never covered: inventory
// part requests, approved catalog rows, Builder parts/products and price-evidence
// rows. Detection stays deliberately conservative — a row only self-flags on an
// unambiguous ZZ marker (or the legacy e2e creation key), and chain propagation
// only follows exact id equality through known link fields.
//
// Flag reasons: "name:<field>" self-markers, "key" creation-key markers,
// "link:<field>" chain propagation. The delete path re-verifies on load and
// never deletes a row that no longer matches its reason.

export const ZZ_NAME_FIELDS = [
  'company_name', 'name', 'project_name', 'estimate_number', 'work_order_number',
  'invoice_number', 'po_number', 'subject', 'title', 'description', 'text', 'summary',
  'vendor_name', 'contact_name', 'request_number', 'reference', 'notes',
  // X5/X7 artifact chain additions
  'part_name', 'material_name', 'item_name', 'equipment_name', 'service_name',
  'hardware_name', 'material_description',
] as const;

// Nested single-level fields also scanned for the ZZ prefix — InventoryPartRequest
// carries the submitted name at proposed.name, never top-level.
export const ZZ_NESTED_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ['proposed', 'name'],
] as const;

const zzPrefix = (value: unknown): boolean =>
  typeof value === 'string' && /^ZZ(\b|\s)/.test(value.trim());

export function zzMarker(row: any): string | null {
  for (const field of ZZ_NAME_FIELDS) {
    if (zzPrefix(row?.[field])) return `name:${field}`;
  }
  for (const [outer, inner] of ZZ_NESTED_FIELDS) {
    if (zzPrefix(row?.[outer]?.[inner])) return `name:${outer}.${inner}`;
  }
  if (typeof row?.creation_request_key === 'string' && /e2e/i.test(row.creation_request_key)) return 'key';
  return null;
}

// Static link fields — value is an id into a fixed entity.
export const LINK_ENTITY: Record<string, string> = {
  customer_id: 'Customer', estimate_id: 'AllInOneEstimate', work_order_id: 'WorkOrder',
  opportunity_id: 'Opportunity', invoice_id: 'Invoice', intake_id: 'OpportunityIntake',
  estimating_request_id: 'EstimatingRequest', contact_id: 'CustomerContact',
  location_id: 'CustomerLocation', payment_id: 'Payment', purchase_order_id: 'PurchaseOrder',
  change_order_id: 'ChangeOrder', acceptance_id: 'EstimateAcceptance', parent_estimate_id: 'AllInOneEstimate',
  // X5/X7 chain additions
  builder_product_id: 'BuilderProduct', source_builder_part_id: 'BuilderPart',
};

// Polymorphic link pairs — the target entity lives on the row itself
// (BuilderPart.inventory_item_id+inventory_entity; InventoryPartRequest
// .created_inventory_id+created_inventory_entity).
export const POLY_LINKS: ReadonlyArray<readonly [string, string]> = [
  ['inventory_item_id', 'inventory_entity'],
  ['created_inventory_id', 'created_inventory_entity'],
] as const;

// Dependency order — children before parents (Z-04 runbook). The X5/X7 chain is
// leaf-most: requests reference parts + created catalog rows, parts reference
// products + catalog rows, evidence rows stand alone, so they sweep first.
export const CLEANUP_ORDER = [
  'InventoryPartRequest', 'EstimatePriceEvidence', 'BuilderPart', 'BuilderProduct',
  // All ten evidence-scan catalogs — X7 approvals can mint QA rows in any of them.
  // Parts sweep first because they reference these rows polymorphically.
  'SignHardwareInventory', 'FoundationInventory', 'SignPartsSuppliesInventory', 'SignLightingInventory',
  'LaborServiceInventory', 'DimensionalLetterMaterial', 'VinylInventory',
  'ChannelLetterInstallInventory', 'ChannelLetterInstallEquipment', 'Inventory',
  'Payment', 'Invoice', 'ChangeOrder', 'PurchaseOrder', 'PermitLineItem', 'WorkOrder',
  'EstimateAcceptance', 'AllInOneEstimate', 'EstimatingRequest', 'OpportunityIntake', 'Opportunity',
  'CustomerContact', 'CustomerLocation', 'Customer', 'OpportunityActivity', 'GeneralTask',
  'FoundationProject',
] as const;

// Propagate flags through exact-id link matches until fixed point. Mutates the
// `flagged` set and `reason` map; returns the number of propagation rounds run.
export function propagateZzFlags(
  loaded: Record<string, any[]>,
  flagged: Set<string>,
  reason: Record<string, string>,
): number {
  let rounds = 0;
  let grew = true;
  while (grew) {
    grew = false;
    rounds += 1;
    for (const ent of Object.keys(loaded)) {
      for (const row of loaded[ent] || []) {
        const key = `${ent}:${row?.id}`;
        if (!row?.id || flagged.has(key)) continue;
        for (const [field, target] of Object.entries(LINK_ENTITY)) {
          const value = row?.[field];
          if (typeof value === 'string' && value && flagged.has(`${target}:${value}`)) {
            flagged.add(key); reason[key] = `link:${field}`; grew = true; break;
          }
        }
        if (flagged.has(key)) continue;
        for (const [idField, entityField] of POLY_LINKS) {
          const id = row?.[idField];
          const target = row?.[entityField];
          if (typeof id === 'string' && id && typeof target === 'string' && target
            && flagged.has(`${target}:${id}`)) {
            flagged.add(key); reason[key] = `link:${idField}`; grew = true; break;
          }
        }
      }
    }
  }
  return rounds;
}

// Scan every entity in the cleanup order with the injected loader and return the
// flagged set + reasons. The loader is async (entity) => rows[] — failures must
// be tolerated by the caller, not here.
export function flagZzRows(loaded: Record<string, any[]>): { flagged: Set<string>; reason: Record<string, string> } {
  const flagged = new Set<string>();
  const reason: Record<string, string> = {};
  for (const [ent, rows] of Object.entries(loaded)) {
    for (const row of rows || []) {
      const hit = zzMarker(row);
      if (hit && row?.id) { flagged.add(`${ent}:${row.id}`); reason[`${ent}:${row.id}`] = hit; }
    }
  }
  propagateZzFlags(loaded, flagged, reason);
  return { flagged, reason };
}
