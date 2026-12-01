import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, ClipboardCopy, Copy, History, Layers3, MoreHorizontal, PackagePlus, Pencil, Percent, Plus, RefreshCw, StickyNote, Trash2 } from "lucide-react";
import { getModuleLabel } from "@/components/estimator/moduleRegistry";
import { money } from "@/components/estimator/aioPricing";
import { acceptedCustomerUnitPrice, liveCustomerUnitPrice } from "@/components/estimator/customerPricing";
import { pendingPriceAcceptanceLabel, pendingPriceAcceptanceTitle, priceMeta } from "./productRowMeta";
import BuilderPartsPanel from "./BuilderPartsPanel";
import ProductRow from "./ProductRow";
import ProductNotesModal from "./ProductNotesModal";
import ProductPriceHistoryModal from "./ProductPriceHistoryModal";
import CreateQuickProductModal from "./CreateQuickProductModal";
import { copyProductToClipboard } from "@/components/estimator/products/clipboardService";
import MasterPartPickerModal from "@/components/estimator/parts/MasterPartPickerModal";
import { addCatalogPartToProduct } from "@/components/estimator/parts/customProductService";
import { pendingBuilderMutationIsStale } from "@/components/estimator/builder/builderMutationRecovery";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const COLSPAN = 7;

// Compact read-only presentation of one estimate product row. The row itself
// never re-creates the card's inline qty/unit editing inputs; the same price
// derivations, chips, callbacks, modals, parts panel and recovery actions are
// reused. Product Settings opens the real card row inside an expansion so the
// less-common custom-product settings path remains behavior-identical rather
// than duplicated here.
export default function DenseProductRow({
  line,
  index,
  percentOfTotal,
  onChange,
  onRemove,
  onEdit,
  onUpdatePrice,
  onProductRefresh,
  onClone,
  onSaveNotes,
  onCreateQuickProduct,
  onPersistSettings,
  productionProductTypes = [],
  readOnly = false,
  allLines = [],
  splitMode = false,
  splitChecked = false,
  splitDisabled = false,
  onToggleSplit,
  rowRef,
}) {
  const [partsOpen, setPartsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [partCount, setPartCount] = useState(null);
  const [updatingPrice, setUpdatingPrice] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [priceHistoryOpen, setPriceHistoryOpen] = useState(false);
  const [quickProductOpen, setQuickProductOpen] = useState(false);
  const [copyingClipboard, setCopyingClipboard] = useState(false);
  const [copiedClipboard, setCopiedClipboard] = useState(false);
  const [partPickerOpen, setPartPickerOpen] = useState(false);

  const frozen = Number(line.total_snapshot || 0);
  const live = Number(line.live_total_snapshot ?? frozen);
  const customerPrice = acceptedCustomerUnitPrice(line);
  const liveCustomerPrice = liveCustomerUnitPrice(line);
  const productQuantity = Math.max(0, Number(line.customer_quantity ?? 1) || 0);
  const amount = customerPrice * productQuantity * (1 + Number(line.adjustment_percent || 0) / 100);
  const meta = priceMeta(line);
  const pendingPriceAcceptance = line.price_acceptance_pending?.key ? line.price_acceptance_pending : null;
  const priceAcceptancePending = !!pendingPriceAcceptance;
  const pendingStale = pendingBuilderMutationIsStale(line);
  const pendingPriceLabel = pendingPriceAcceptanceLabel(pendingPriceAcceptance);
  const isCustom = line.module_key === "custom";
  const StatusIcon = meta.icon;
  const productName = line.client_product_name || line.project_name || getModuleLabel(line.module_key) || "product";

  const handleUpdatePrice = async () => {
    if (readOnly || !onUpdatePrice || updatingPrice) return;
    setUpdatingPrice(true);
    try {
      await onUpdatePrice(line, index);
    } finally {
      setUpdatingPrice(false);
    }
  };

  const handleClone = async () => {
    if (readOnly || !onClone || cloning) return;
    const name = line.client_product_name || line.project_name || "Product";
    if (!window.confirm(`Clone "${name}"?\n\nThe copy will preserve its Builder configuration, Parts, Part Groups, detached overrides and frozen pricing as a new independent Product.`)) return;
    setCloning(true);
    try {
      await onClone(line, index);
    } finally {
      setCloning(false);
    }
  };

  const handleCopyToClipboard = async () => {
    if (!line.estimate_id || copyingClipboard) return;
    setCopyingClipboard(true);
    try {
      await copyProductToClipboard({ estimateId: line.estimate_id, line });
      setCopiedClipboard(true);
      setTimeout(() => setCopiedClipboard(false), 1500);
    } catch (error) {
      window.alert(error?.message || "Product could not be copied to the estimator clipboard.");
    } finally {
      setCopyingClipboard(false);
    }
  };

  const handleRemove = () => {
    const name = line.client_product_name || line.project_name || "Product";
    if (!window.confirm(`Remove "${name}" from this estimate?`)) return;
    onRemove(index);
  };

  const handlePrimaryEdit = () => {
    if (isCustom) setSettingsOpen((value) => !value);
    else onEdit?.(line, index);
  };

  const priceAction = (meta.differs || priceAcceptancePending) && (line.builder_product_id || ["builder_quick_product_insert", "builder_blank_product_insert", "builder_product_remove"].includes(pendingPriceAcceptance?.kind)) ? (
    priceAcceptancePending ? (
      <button
        type="button"
        onClick={handleUpdatePrice}
        disabled={updatingPrice || readOnly}
        className={`h-[26px] px-2 border rounded flex items-center gap-1 text-[11px] font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${pendingStale ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100" : "border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100"}`}
        title={pendingPriceAcceptanceTitle(pendingPriceAcceptance)}
      >
        <RefreshCw className={`w-3 h-3 ${updatingPrice ? "animate-spin" : ""}`} aria-hidden="true" />
        <span className="hidden xl:inline">{updatingPrice ? "Recovering…" : pendingPriceLabel}{pendingStale ? " · stale >24h" : ""}</span>
      </button>
    ) : line.needs_reattach_review || line.price_state === "detached_parts" ? (
      <button
        type="button"
        disabled
        className="h-[26px] px-2 border border-amber-300 bg-amber-50 rounded flex items-center gap-1 text-[11px] font-semibold text-amber-700 cursor-not-allowed"
        title="Resolve or reattach detached Parts before updating this product's price."
      >
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        <span className="hidden xl:inline">Resolve Parts First</span>
      </button>
    ) : line.price_recalc_required ? (
      <button
        type="button"
        onClick={() => onEdit?.(line, index)}
        disabled={readOnly}
        className="h-[26px] px-2 border border-amber-300 bg-amber-50 rounded flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        title={line.price_recalc_reason || "Open this Builder, recalculate with current Master Inventory, then save it before accepting Update Price."}
      >
        <RefreshCw className="w-3 h-3" aria-hidden="true" />
        <span className="hidden xl:inline">Recalculate Builder</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleUpdatePrice}
        disabled={updatingPrice || readOnly}
        className="h-[26px] px-2 border border-lime-400 bg-lime-200 rounded flex items-center gap-1 text-[11px] font-semibold text-gray-800 hover:bg-lime-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500"
        title={`Accept current customer price ${money(liveCustomerPrice)} (internal cost ${money(live)})`}
      >
        <RefreshCw className={`w-3 h-3 ${updatingPrice ? "animate-spin" : ""}`} aria-hidden="true" />
        <span className="hidden xl:inline">{updatingPrice ? "Updating…" : "Update Price"}</span>
      </button>
    )
  ) : null;

  return (
    <>
      <tr ref={rowRef} className="bg-white hover:bg-gray-50 transition-colors">
        <td className="w-[58px] px-1.5 py-1.5 border-b border-l-4 border-lime-300 border-gray-200 align-middle">
          <div className="flex items-center gap-1">
            {splitMode && (
              <input
                type="checkbox"
                disabled={splitDisabled}
                checked={splitChecked}
                onChange={() => onToggleSplit?.()}
                className="w-3.5 h-3.5 accent-indigo-600"
                aria-label={`Select ${line.client_product_name || line.project_name || line.description || `product ${index + 1}`} to split`}
              />
            )}
            <button
              type="button"
              onClick={() => setPartsOpen((value) => !value)}
              aria-expanded={partsOpen}
              aria-label={partsOpen ? `Collapse parts for ${line.client_product_name || line.project_name || "product"}` : `Expand parts for ${line.client_product_name || line.project_name || "product"}`}
              className="w-[22px] h-[22px] rounded border border-gray-200 bg-white flex items-center justify-center text-gray-600 hover:bg-gray-100 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500"
              title={partsOpen ? "Collapse Product Parts" : "Expand Product Parts"}
            >
              {partsOpen ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </div>
        </td>
        <td className="min-w-[280px] px-2 py-1.5 border-b border-gray-200 align-middle">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handlePrimaryEdit}
              disabled={readOnly && !isCustom}
              aria-expanded={isCustom ? settingsOpen : undefined}
              aria-label={isCustom ? `Product settings for ${productName}` : `Edit ${productName}`}
              title={isCustom ? "Product Settings" : "Edit Product"}
              className="max-w-[260px] truncate text-left text-[12px] font-bold text-gray-900 hover:text-blue-700 hover:underline disabled:text-gray-500 disabled:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500 rounded-sm"
            >
              {productName}
            </button>
            {isCustom ? (
              <span className="text-[9px] px-1.5 py-0.5 rounded-sm bg-lime-100 text-gray-800 border border-lime-300 inline-flex items-center gap-1 whitespace-nowrap">
                <Layers3 className="w-3 h-3 text-lime-700" aria-hidden="true" /> CUSTOM PRODUCT
              </span>
            ) : (
              <span className="text-[9px] px-1.5 py-0.5 rounded-sm bg-[#454545] text-white border border-gray-700 inline-flex items-center gap-1 whitespace-nowrap">
                <Layers3 className="w-3 h-3 text-lime-300" aria-hidden="true" /> BUILDER · {line.builder_name || getModuleLabel(line.module_key)}
              </span>
            )}
            {line.owned && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 whitespace-nowrap">
                ⚡ Built here
              </span>
            )}
          </div>
          <div className="text-[9px] text-gray-400 mt-0.5 truncate">
            {line.project_name && line.project_name !== line.client_product_name ? `Source: ${line.project_name} · ` : ""}
            {line.section_status === "complete" ? "complete" : "in progress"}
            {line.product_category ? ` · ${line.product_category}` : ""}
            {line.production_product_type ? ` · Production: ${line.production_product_type}` : ""}
            {partCount != null ? ` · ${partCount} Part${partCount === 1 ? "" : "s"}` : ""}
            {line.linked_date ? ` · added ${new Date(line.linked_date).toLocaleDateString()}` : ""}
          </div>
        </td>
        <td className="w-[170px] px-2 py-1.5 border-b border-gray-200 align-middle">
          <span className={`text-[9px] px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 whitespace-nowrap ${meta.className}`}>
            <StatusIcon className="w-3 h-3" aria-hidden="true" /> {meta.label}
          </span>
        </td>
        <td className="w-[64px] px-2 py-1.5 border-b border-gray-200 align-middle text-right">
          <span className="text-[11px] font-semibold tabular-nums text-gray-800" title="Customer quantity — read only in dense view">{line.customer_quantity ?? 1}</span>
        </td>
        <td className="w-[105px] px-2 py-1.5 border-b border-gray-200 align-middle text-right">
          <span className="block text-[11px] font-semibold tabular-nums text-gray-800" title="Accepted customer selling price per unit — read only in dense view">{money(customerPrice)}</span>
          {meta.differs && (
            <span className="block text-[8px] leading-3 text-amber-600 truncate" title={`Current Builder customer price ${money(liveCustomerPrice)}`}>
              live {money(liveCustomerPrice)}
            </span>
          )}
        </td>
        <td className="w-[110px] px-2 py-1.5 border-b border-gray-200 align-middle text-right">
          <span className="block text-[12px] font-bold tabular-nums text-gray-900">{money(amount)}</span>
          <span className="block text-[8px] leading-3 text-gray-400 whitespace-nowrap">
            {Number(line.adjustment_percent || 0) !== 0 ? `${Number(line.adjustment_percent || 0) > 0 ? "+" : ""}${Number(line.adjustment_percent || 0)}% adj · ` : ""}
            {percentOfTotal != null ? `${percentOfTotal.toFixed(0)}% of estimate` : ""}
          </span>
        </td>
        <td className="min-w-[210px] px-2 py-1.5 border-b border-gray-200 align-middle">
          <div className="flex items-center justify-end gap-1">
            {priceAction}
            <button
              type="button"
              onClick={handlePrimaryEdit}
              disabled={readOnly && !isCustom}
              aria-expanded={isCustom ? settingsOpen : undefined}
              aria-label={isCustom ? `Product settings for ${productName}` : `Edit ${productName}`}
              title={isCustom ? "Product Settings" : "Edit Product"}
              className="h-[26px] px-2 border border-gray-200 rounded flex items-center gap-1 text-[11px] text-gray-700 hover:bg-gray-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" /> <span className="hidden xl:inline">{isCustom ? "Settings" : "Edit"}</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`More actions for ${productName}`}
                  title="More product actions"
                  className="w-[26px] h-[26px] border border-gray-200 rounded flex items-center justify-center text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {line.builder_product_id && (
                  <DropdownMenuItem onSelect={() => setPartPickerOpen(true)} disabled={readOnly} className="text-[12px]">
                    <Plus className="w-3.5 h-3.5 text-lime-700" aria-hidden="true" />
                    {isCustom ? "Add Part from Master Inventory" : "Add independent Part from Master Inventory"}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setNotesOpen(true)} disabled={readOnly} className="text-[12px]">
                  <StickyNote className="w-3.5 h-3.5" aria-hidden="true" /> Manage Product Notes
                </DropdownMenuItem>
                {line.builder_product_id && (
                  <DropdownMenuItem onSelect={() => setPriceHistoryOpen(true)} className="text-[12px]">
                    <History className="w-3.5 h-3.5" aria-hidden="true" /> View Product Price History
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setQuickProductOpen(true)} className="text-[12px]">
                  <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" /> Create Quick Product
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleCopyToClipboard} disabled={copyingClipboard || !line.estimate_id} className="text-[12px]">
                  <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" /> {copiedClipboard ? "Copied to Clipboard" : "Copy Product to 30-day Clipboard"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleClone} disabled={cloning || readOnly} className="text-[12px]">
                  <Copy className={`w-3.5 h-3.5 ${cloning ? "animate-pulse" : ""}`} aria-hidden="true" /> {cloning ? "Cloning…" : "Clone Product"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSettingsOpen((value) => !value)} className="text-[12px]">
                  <Percent className="w-3.5 h-3.5" aria-hidden="true" /> Product settings & pricing options
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={handleRemove}
                  disabled={readOnly || priceAcceptancePending}
                  title={priceAcceptancePending ? "Resume the pending Product operation before removing this Product." : "Remove product"}
                  className="text-[12px] text-red-700 focus:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove product
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <MasterPartPickerModal
              open={partPickerOpen}
              onClose={() => setPartPickerOpen(false)}
              onAdd={async (item, quantity) => {
                try {
                  await addCatalogPartToProduct({ builderProductId: line.builder_product_id, catalogItem: item, quantity, expectedEstimateUpdatedAt: line.estimate_updated_date || "" });
                  setPartPickerOpen(false);
                  await onProductRefresh?.();
                } catch (error) {
                  window.alert(error?.message || "Part could not be added to this Product.");
                }
              }}
            />
            <CreateQuickProductModal
              open={quickProductOpen}
              line={line}
              partCount={partCount ?? 0}
              onClose={() => setQuickProductOpen(false)}
              onSave={async (options) => {
                await onCreateQuickProduct?.(line, options, index);
              }}
            />
            <ProductNotesModal
              open={notesOpen}
              line={line}
              onClose={() => setNotesOpen(false)}
              onSave={async (notes) => {
                await onSaveNotes?.(line, notes, index);
              }}
            />
            <ProductPriceHistoryModal
              open={priceHistoryOpen}
              line={line}
              onClose={() => setPriceHistoryOpen(false)}
            />
          </div>
        </td>
      </tr>

      {partsOpen && (
        <tr className="bg-gray-50">
          <td colSpan={COLSPAN} className="px-2 py-2 border-b border-gray-200">
            <BuilderPartsPanel
              builderProductId={line.builder_product_id}
              refreshKey={`${line.last_price_check_at || ""}:${line.last_price_update_at || ""}:${line.price_state || ""}`}
              onLoaded={setPartCount}
              onEditBuilder={() => onEdit?.(line, index)}
              onProductRefresh={onProductRefresh}
              allowAddParts={true}
              estimateId={line.estimate_id}
              expectedEstimateUpdatedAt={line.estimate_updated_date || ""}
              availableProducts={allLines}
              readOnly={readOnly}
            />
          </td>
        </tr>
      )}

      {settingsOpen && (
        <tr className="bg-gray-50">
          <td colSpan={COLSPAN} className="px-2 py-2 border-b border-gray-200">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[9px] font-extrabold tracking-widest text-gray-500">CARD EDIT CONTROLS — {productName}</span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label={`Close card edit controls for ${productName}`}
                className="text-[10px] font-semibold text-gray-500 hover:text-gray-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-500 rounded-sm"
              >
                Close
              </button>
            </div>
            <ProductRow
              line={line}
              index={index}
              percentOfTotal={percentOfTotal}
              onChange={onChange}
              onRemove={onRemove}
              onEdit={onEdit}
              onUpdatePrice={onUpdatePrice}
              onProductRefresh={onProductRefresh}
              onClone={onClone}
              onSaveNotes={onSaveNotes}
              onCreateQuickProduct={onCreateQuickProduct}
              onPersistSettings={onPersistSettings}
              productionProductTypes={productionProductTypes}
              readOnly={readOnly}
              allLines={allLines}
              initialOpen={true}
              initialPartsOpen={false}
            />
          </td>
        </tr>
      )}
    </>
  );
}
