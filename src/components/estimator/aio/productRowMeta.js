import { AlertTriangle, CheckCircle2, LockKeyhole, Percent } from "lucide-react";
import { acceptedCustomerUnitPrice, liveCustomerUnitPrice } from "@/components/estimator/customerPricing";

// Shared display derivation for the estimate product price/status chip.
// Precedence is deliberate and pinned by scripts/test-product-row-meta.mjs:
// detached parts/reattach review > recalculation required > legacy frozen >
// manual sell > changed/differs > unchecked > current.
export const priceMeta = (line) => {
  const frozen = Number(line.total_snapshot || 0);
  const live = Number(line.live_total_snapshot ?? frozen);
  const customer = acceptedCustomerUnitPrice(line);
  const liveCustomer = liveCustomerUnitPrice(line);
  const differs = Math.abs(live - frozen) > 0.005 || Math.abs(liveCustomer - customer) > 0.005;

  if (line.needs_reattach_review || line.price_state === "detached_parts") {
    return {
      label: "Parts need reattach",
      className: "bg-amber-50 text-amber-700 border-amber-200",
      icon: AlertTriangle,
      differs,
    };
  }
  if (line.price_recalc_required) {
    return {
      label: "Price changed · recalculate Builder",
      className: "bg-amber-50 text-amber-700 border-amber-200",
      icon: AlertTriangle,
      differs: true,
    };
  }
  if (line.price_state === "legacy_frozen") {
    return {
      label: differs ? "Legacy price frozen · update available" : "Legacy price frozen",
      className: "bg-slate-100 text-slate-600 border-slate-200",
      icon: LockKeyhole,
      differs,
    };
  }
  if (line.price_state === "manual") {
    return {
      label: differs ? "Manual sell price · Builder price differs" : "Manual sell price",
      className: "bg-blue-50 text-blue-700 border-blue-200",
      icon: Percent,
      differs,
    };
  }
  if (line.price_state === "changed" || differs) {
    return {
      label: "Price changed",
      className: "bg-amber-50 text-amber-700 border-amber-200",
      icon: AlertTriangle,
      differs: true,
    };
  }
  if (line.price_state === "unchecked") {
    return {
      label: "Not priced yet",
      className: "bg-gray-50 text-gray-500 border-gray-200",
      icon: LockKeyhole,
      differs: false,
    };
  }
  return {
    label: "Price current",
    className: "bg-green-50 text-green-700 border-green-200",
    icon: CheckCircle2,
    differs: false,
  };
};

// Recovery-button labels/titles are display derivations too. They live here so
// the dense table can expose the same primary price action without copying the
// long kind matrix out of the card row.
export const pendingPriceAcceptanceLabel = (pendingPriceAcceptance) =>
  pendingPriceAcceptance?.kind === "builder_initial_freeze"
    ? "Resume Initial Price"
    : pendingPriceAcceptance?.kind === "builder_detach_override"
      ? "Resume Part Detach"
      : pendingPriceAcceptance?.kind === "builder_detached_override_update"
        ? "Resume Part Change"
        : pendingPriceAcceptance?.kind === "builder_reattach_parts"
          ? "Resume Reattach"
          : pendingPriceAcceptance?.kind === "builder_manual_part_add"
            ? "Resume Part Add"
            : pendingPriceAcceptance?.kind === "builder_manual_part_edit"
              ? "Resume Part Edit"
              : pendingPriceAcceptance?.kind === "builder_manual_part_switch"
                ? "Resume Part Switch"
                : pendingPriceAcceptance?.kind === "builder_manual_part_remove"
                  ? "Resume Part Remove"
                  : pendingPriceAcceptance?.kind === "builder_part_package_add"
                    ? "Resume Part Insert"
                    : pendingPriceAcceptance?.kind === "builder_manual_product_price"
                      ? "Resume Product Price"
                      : pendingPriceAcceptance?.kind === "builder_part_group_clone"
                        ? "Resume Group Clone"
                        : pendingPriceAcceptance?.kind === "builder_part_group_move"
                          ? "Resume Group Move"
                          : pendingPriceAcceptance?.kind === "builder_part_group_create"
                            ? "Resume Group Create"
                            : pendingPriceAcceptance?.kind === "builder_part_group_dissolve"
                              ? "Resume Group Dissolve"
                              : pendingPriceAcceptance?.kind === "builder_blank_product_insert"
                                ? "Resume Product Add"
                                : pendingPriceAcceptance?.kind === "builder_product_remove"
                                  ? "Resume Product Remove"
                                  : pendingPriceAcceptance?.kind === "builder_quick_product_insert"
                        ? ["product_clone", "estimate_section_copy"].includes(pendingPriceAcceptance?.source_type) ? "Resume Product Clone" : "Resume Quick Product"
                        : "Resume Price Update";

export const pendingPriceAcceptanceTitle = (pendingPriceAcceptance) =>
  pendingPriceAcceptance?.kind === "builder_initial_freeze"
    ? "Resume the previously started initial Builder price freeze from its saved recovery marker."
    : pendingPriceAcceptance?.kind === "builder_detach_override"
      ? "Resume the previously started detached-Part operation from its saved recovery marker."
      : pendingPriceAcceptance?.kind === "builder_detached_override_update"
        ? "Resume the previously started detached-Part override change from its saved recovery marker."
        : pendingPriceAcceptance?.kind === "builder_reattach_parts"
          ? "Resume the previously started Part reattachment from its saved recovery marker."
          : pendingPriceAcceptance?.kind === "builder_manual_part_add"
            ? "Resume the previously started manual Part add from its saved recovery marker."
            : pendingPriceAcceptance?.kind === "builder_manual_part_edit"
              ? "Resume the previously started manual Part edit from its saved recovery marker."
              : pendingPriceAcceptance?.kind === "builder_manual_part_switch"
                ? "Resume the previously started manual Part switch from its saved recovery marker."
                : pendingPriceAcceptance?.kind === "builder_manual_part_remove"
                  ? "Resume the previously started manual Part removal from its saved recovery marker."
                  : pendingPriceAcceptance?.kind === "builder_part_package_add"
                    ? "Resume the previously started Saved Part / clipboard insertion from its saved recovery marker."
                    : pendingPriceAcceptance?.kind === "builder_manual_product_price"
                      ? "Resume the previously started manual Product customer-price adjustment from its saved recovery marker."
                      : pendingPriceAcceptance?.kind === "builder_part_group_clone"
                        ? "Resume the previously started Part Group clone from its saved recovery marker."
                        : pendingPriceAcceptance?.kind === "builder_part_group_move"
                          ? "Resume the previously started two-Product Part Group move from its saved recovery marker."
                          : pendingPriceAcceptance?.kind === "builder_part_group_create"
                            ? "Resume the previously started Part Group creation from its saved recovery marker."
                            : pendingPriceAcceptance?.kind === "builder_part_group_dissolve"
                              ? "Resume the previously started Part Group dissolve from its saved recovery marker."
                              : pendingPriceAcceptance?.kind === "builder_blank_product_insert"
                                ? "Resume the previously started blank Product creation from its saved recovery marker."
                                : pendingPriceAcceptance?.kind === "builder_product_remove"
                                  ? "Resume the previously started Product removal from its saved recovery marker."
                                  : pendingPriceAcceptance?.kind === "builder_quick_product_insert"
                                    ? ["product_clone", "estimate_section_copy"].includes(pendingPriceAcceptance?.source_type)
                                      ? "Resume the previously started Product clone from its saved recovery marker."
                                      : "Resume the previously started Quick Product insertion from its saved recovery marker."
                                    : "Resume the previously started Update Price operation from its saved recovery marker.";
