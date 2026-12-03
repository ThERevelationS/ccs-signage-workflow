import { pricePermitFeeProject } from "./permitFeeModel.mjs";

export function copyPermitFeeProject(source, newId = () => crypto.randomUUID()) {
  const fee_sections = (source.fee_sections || [])
    .filter((section) => section?.status !== "removed" && section?.locality_id && section.locality_office_id)
    .map(({ locality_id, locality_name, locality_office_id, office_name, office_type, permit_type }) => ({
      id: newId(), locality_id, locality_name, locality_office_id, office_name, office_type, permit_type,
      status: "placeholder",
    }));
  const localityIds = new Set(fee_sections.map((section) => section.locality_id));
  const jurisdictions = (source.jurisdictions || [])
    .filter((row) => localityIds.has(row?.locality_id))
    .map(({ locality_id, locality_name }) => ({ locality_id, locality_name }));
  const { enabled, mode, rate, taxable } = source.service_section || {};
  const service_section = { enabled, mode, rate, taxable };
  const { quoteCost, serviceQuantity } = pricePermitFeeProject({ fee_sections, service_section });
  return {
    project_name: source.project_name,
    site_address: source.site_address,
    jurisdictions,
    fee_sections,
    service_section: { ...service_section, quantity: serviceQuantity, total: quoteCost },
    total_cost: quoteCost,
    actual_fees_total: 0,
  };
}
