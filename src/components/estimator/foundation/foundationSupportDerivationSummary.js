import { prepareFoundationReinforcementDraft } from "./foundationReinforcementDraft";
import { calculateFoundationReinforcementModel } from "./foundationReinforcementModel";

// Editor readout projection (CMP-B09/B10 surfacing): what the current draft's
// support selection will derive, in the same prepared shape the proposal seam
// computes — never the raw draft strings, never a crash. This is display-only
// feedback; it prices nothing and authorizes nothing.
export function foundationSupportDerivationSummary(item, draft) {
  const none = state => ({ state, count: null, perMat: [], spacingInches: null, spacingDerived: false });
  try {
    const mode = draft?.design?.supports?.mode;
    if (!["auto", "manual"].includes(mode)) return none(mode === "off" ? "off" : "unconfigured");
    const preparation = prepareFoundationReinforcementDraft(draft);
    if (!preparation?.prepared || (preparation.issues ?? []).some(i => i.severity === "error")) return none("incomplete");
    const model = calculateFoundationReinforcementModel(item, preparation.prepared.design, {});
    if (model?.status !== "valid") return none("incomplete");
    const supports = model.supports ?? {};
    if (supports.status !== "modeled") {
      // Pillar cages and incomplete inputs derive nothing — report honestly.
      return none(supports.status === "unconfigured" ? "unconfigured" : "incomplete");
    }
    const spacing = draft?.design?.supports?.spacing_inches;
    const parsed = typeof spacing === "number" ? spacing : parseFloat(spacing);
    const authored = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    return {
      state: "modeled",
      count: supports.count,
      perMat: (supports.requirements ?? []).map(r => ({
        mat_id: r.mat_id, count: r.count, height_inches: r.required_height_inches,
      })),
      spacingInches: authored,
      spacingDerived: (model.issues ?? []).some(i => i.code === "reinforcement_support_spacing_derived"),
    };
  } catch {
    return none("incomplete");
  }
}
