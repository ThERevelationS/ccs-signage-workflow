import { ESTIMATOR_MODULES as SHARED_MODULES, PERMITTING_MODULE as SHARED_PERMITTING_MODULE } from "../../../base44/shared/estimatorModules.js";

export const ESTIMATOR_MODULES = SHARED_MODULES.map(({ key, label, projectEntity, builderPath }) => ({
  key, label, entity: projectEntity, page: builderPath.slice(1),
}));

export const PERMITTING_MODULE = {
  key: SHARED_PERMITTING_MODULE.key,
  label: SHARED_PERMITTING_MODULE.label,
  entity: SHARED_PERMITTING_MODULE.projectEntity,
  page: SHARED_PERMITTING_MODULE.builderPath.slice(1),
};

// Field on the sub-estimate record holding its grand total. Foundation projects
// keep their totals split across several fields, so their snapshot is written by
// the Foundation estimator itself and is not refreshed here.
// Modules absent from this map have no single total field. sourceProjectTotal
// handles them explicitly (e.g. painting sums its mask/supplies/labor totals,
// foundation derives its total from grand_total or its known cost fields).
export const MODULE_TOTAL_FIELD = {
  channel_letters: "total_cost",
  vinyl: "total_cost",
  cnc: "total_cost",
  laser: "total_cost",
  metal: "total_cost",
  brick_stone: "total_cost",
  maintenance: "total_cost",
  custom_items: "total_cost",
};

// Project-backed lookups must stay exact: a "custom" parts-only line is not a
// CustomItemsProject, and a missing key must not guess a source entity.
export const getModule = (key) => ESTIMATOR_MODULES.find((m) => m.key === key);

export const getModuleLabel = (key) => getModule(key)?.label || key;