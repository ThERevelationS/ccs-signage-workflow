import { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Loader2, Plus, Search } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadMasterPartCatalog, typeDetails } from "./partCatalog";
import { money } from "@/components/estimator/aioPricing";
import { staffEntities } from "@/components/staff/staffEntities";
import { createInventoryRecordWithRecovery } from "@/components/masterInventory/inventoryPersistence";
import { INVENTORY_SOURCES } from "@/components/masterInventory/inventorySources";

const ONE_OFF_FIELDS = [
  ["name", "Part name", 120, true], ["description", "Description", 500],
  ["unit_type", "Unit (e.g. each)", 40, true], ["quantity", "Quantity", 32, true, "number"],
  ["cost_per_unit", "Unit cost (USD)", 32, true, "number"], ["supplier", "Supplier", 120],
  ["vendor_url", "Vendor URL", 1000, false, "url"], ["mfg_part_number", "Manufacturer part number", 120],
  ["notes", "Notes", 1000], ["image_url", "Image URL (optional)", 1000, false, "url"],
];

export default function MasterPartPickerModal({ open, onClose, onAdd, onAddOneOff, mode = "add", initialQuantity = 1, catalogFilter = null, suggestQuery = "" }) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [quickForm, setQuickForm] = useState({ material_type: "", product_type: "", size: "", unit_type: "per_piece", cost_per_unit: "", supplier: "" });
  const addRef = useRef(false);
  const [oneOff, setOneOff] = useState(null);
  const [oneOffError, setOneOffError] = useState("");

  async function addOneOff(event) {
    event.preventDefault();
    if (!oneOff || !onAddOneOff || addRef.current) return;
    addRef.current = true;
    setAdding(true);
    setOneOffError("");
    try {
      await onAddOneOff(oneOff);
      onClose?.();
    } catch (error) {
      setOneOffError(error?.message || "The one-off Part could not be added.");
    } finally {
      addRef.current = false;
      setAdding(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    setQuantity(initialQuantity);
    if (mode === "switch" && suggestQuery) setQuery(String(suggestQuery).trim());
    setLoading(true);
    setLoadError("");
    setItems([]);
    setSelectedId("");
    loadMasterPartCatalog()
      .then((rows) => {
        if (!active) return;
        const scopedRows = typeof catalogFilter === "function" ? rows.filter(catalogFilter) : rows;
        setItems(scopedRows);
        setSelectedId(scopedRows[0]?.id || "");
      })
      .catch((error) => active && setLoadError(error?.message || "Master Inventory could not be verified."))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [open, initialQuantity, catalogFilter]);

  useEffect(() => {
    if (!open) {
      setOneOff(null);
      setOneOffError("");
      setQuery("");
      setCategory("all");
      setQuantity(1);
      setSelectedId("");
      setAdding(false);
      setLoadError("");
      setQuickOpen(false);
      setQuickBusy(false);
      setQuickError("");
      setQuickForm({ material_type: "", product_type: "", size: "", unit_type: "per_piece", cost_per_unit: "", supplier: "" });
      addRef.current = false;
    }
  }, [open]);

  const categories = useMemo(() => {
    const map = new Map();
    items.forEach((item) => (item.categories || [{ key: item.categoryKey, label: item.categoryLabel }]).forEach((entry) => map.set(entry.key, entry.label)));
    return [...map.entries()].map(([key, label]) => ({ key, label }));
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== "all" && !(item.categories || [{ key: item.categoryKey }]).some((entry) => entry.key === category)) return false;
      if (!q) return true;
      return q.split(/\s+/).every((term) => item.searchText.includes(term));
    });
  }, [items, query, category]);

  const selected = items.find((item) => item.id === selectedId) || filtered[0] || null;
  const details = selected ? typeDetails(selected.entity, selected.row) : [];
  const requestedQty = Math.max(0, Number(mode === "switch" ? initialQuantity : quantity || 0));
  const onHand = Number(selected?.row?.quantity_on_hand);
  const stockShortfall = mode !== "select" && Number.isFinite(onHand) && onHand >= 0 && requestedQty > onHand;

  const quickAddSave = async () => {
    const data = {
      material_type: String(quickForm.material_type || "").trim(),
      product_type: String(quickForm.product_type || "").trim(),
      size: String(quickForm.size || "").trim(),
      unit_type: String(quickForm.unit_type || "per_piece").trim(),
      cost_per_unit: Math.max(0, Number(quickForm.cost_per_unit) || 0),
      supplier: String(quickForm.supplier || "").trim(),
      quantity_on_hand: 0,
    };
    if (quickBusy || !data.material_type || !data.product_type || !data.size) {
      setQuickError("Material type, product type, and size are required.");
      return;
    }
    setQuickBusy(true);
    setQuickError("");
    try {
      const { record } = await createInventoryRecordWithRecovery({
        entity: staffEntities.Inventory,
        data,
        nameField: "size",
        label: "Quick-added inventory item",
      });
      const rows = await loadMasterPartCatalog();
      const scopedRows = typeof catalogFilter === "function" ? rows.filter(catalogFilter) : rows;
      setItems(scopedRows);
      const match = scopedRows.find((item) => item.entity === "Inventory" && item.row?.id === record?.id);
      if (match) setSelectedId(match.id);
      setQuickOpen(false);
      setQuery("");
      setCategory("all");
    } catch (err) {
      setQuickError(err?.message || "The item could not be created.");
    } finally {
      setQuickBusy(false);
    }
  };

  const add = async () => {
    if (!selected || loadError || addRef.current) return;
    addRef.current = true;
    setAdding(true);
    try {
      await onAdd?.(selected, mode === "switch" ? Math.max(0, Number(initialQuantity || 0)) : mode === "select" ? 1 : Math.max(0, Number(quantity || 0)));
      onClose?.();
    } finally {
      addRef.current = false;
      setAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !adding && onClose?.()}>
      <DialogContent className="sm:max-w-[1050px] p-0 overflow-hidden gap-0 border-gray-300 shadow-2xl">
        <DialogHeader className="px-5 pt-5 pb-4 bg-[#3f3f3f] text-white border-b-4 border-lime-300">
          <div className="flex items-center gap-3 pr-8">
            <div className="w-10 h-10 rounded bg-lime-300 text-gray-900 flex items-center justify-center"><Boxes className="w-5 h-5" aria-hidden="true" /></div>
            <div>
              <DialogTitle className="text-white text-[17px]">{mode === "switch" ? "Switch Part from Master Inventory" : mode === "select" ? "Select Master Inventory Resource" : "Add Part from Master Inventory"}</DialogTitle>
              <p className="text-[11px] text-gray-300 mt-1">{mode === "switch" ? "Choose the replacement inventory record. The current Part quantity is preserved while the inventory link and frozen inventory/pricing snapshot are explicitly replaced." : mode === "select" ? "Choose the authoritative Master Inventory resource. This selection creates a reference only; it does not copy or change the inventory record." : "Choose the exact inventory record. The complete Master Inventory row and current pricing are frozen into the estimate Part."}</p>
            </div>
          </div>
        </DialogHeader>

        {oneOff ? (
          <form onSubmit={addOneOff} className="max-h-[70vh] overflow-y-auto p-4 space-y-3 text-sm">
            <p>This Part is added only to this product. It does not create a Master Inventory record.</p>
            <fieldset disabled={adding} className="grid gap-3 sm:grid-cols-2">
              <label>Inventory category
                <select required value={oneOff.target_source_key} onChange={(e) => setOneOff({ ...oneOff, target_source_key: e.target.value })} className="mt-1 block w-full rounded border p-2">
                  <option value="">Choose a category</option>
                  {INVENTORY_SOURCES.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              {ONE_OFF_FIELDS.map(([key, label, max, required, type]) => (
                <label key={key}>{label}
                  <input value={oneOff[key] ?? ""} required={required} type={type || "text"} maxLength={max}
                    min={type === "number" ? "0" : undefined} step={type === "number" ? "any" : undefined}
                    onChange={(e) => setOneOff({ ...oneOff, [key]: e.target.value })} className="mt-1 block w-full rounded border p-2" />
                </label>
              ))}
            </fieldset>
            {oneOffError && <p role="alert" className="text-red-700">{oneOffError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={adding} onClick={() => setOneOff(null)} className="rounded border px-3 py-2">Back to inventory</button>
              <button type="submit" disabled={adding} className="rounded border border-lime-400 bg-lime-200 px-3 py-2 font-bold">{adding ? "Adding..." : "Add one-off Part"}</button>
            </div>
          </form>
        ) : <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.8fr] min-h-[590px] bg-white">
          <section className="border-r border-gray-200 min-w-0 flex flex-col">
            <div className="p-3 border-b border-gray-200 space-y-2 bg-gray-50">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search inventory" placeholder="Search inventory by name, type, supplier, size, manufacturer..." className="w-full h-[36px] pl-9 pr-3 border border-gray-300 rounded text-[12px] bg-white" />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button type="button" onClick={() => setCategory("all")} aria-pressed={category === "all"} className={`h-[27px] px-2.5 rounded border text-[10px] font-semibold whitespace-nowrap ${category === "all" ? "bg-gray-800 text-white border-gray-800" : "bg-white text-gray-600 border-gray-300"}`}>All Parts</button>
                {categories.map((cat) => (
                  <button key={cat.key} type="button" onClick={() => setCategory(cat.key)} aria-pressed={category === cat.key} className={`h-[27px] px-2.5 rounded border text-[10px] font-semibold whitespace-nowrap ${category === cat.key ? "bg-gray-800 text-white border-gray-800" : "bg-white text-gray-600 border-gray-300"}`}>{cat.label}</button>
                ))}
              </div>
            </div>
            <div className="px-3 py-2 border-b border-gray-100 text-[10px] text-gray-500 flex items-center justify-between">
              <span>{filtered.length} matching Master Inventory Part{filtered.length === 1 ? "" : "s"}</span>
              <button type="button" onClick={() => { setQuickOpen(!quickOpen); setQuickError(""); }} aria-expanded={quickOpen} className="text-[10px] font-bold text-gray-600 hover:text-gray-900 underline">
                {quickOpen ? "Cancel quick add" : "+ Quick add item"}
              </button>
            </div>
            {mode === "add" && onAddOneOff && (
              <button type="button" disabled={adding || quickBusy} onClick={() => {
                setOneOffError("");
                setOneOff({ target_source_key: category === "all" ? "" : category, quantity: String(initialQuantity), unit_type: "each" });
              }} className="px-3 py-2 text-left text-xs font-semibold underline">
                Can't find it? Create a one-off part
              </button>
            )}
            {quickOpen && (
              <div className="px-3 py-2 border-b border-gray-200 bg-white space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5">
                  <input value={quickForm.material_type} onChange={(e) => setQuickForm((f) => ({ ...f, material_type: e.target.value }))} aria-label="Material type" placeholder="Material type *" className="h-[28px] px-2 border border-gray-300 rounded text-[11px]" />
                  <input value={quickForm.product_type} onChange={(e) => setQuickForm((f) => ({ ...f, product_type: e.target.value }))} aria-label="Product type" placeholder="Product type *" className="h-[28px] px-2 border border-gray-300 rounded text-[11px]" />
                  <input value={quickForm.size} onChange={(e) => setQuickForm((f) => ({ ...f, size: e.target.value }))} aria-label="Size" placeholder="Size *" className="h-[28px] px-2 border border-gray-300 rounded text-[11px]" />
                  <select value={quickForm.unit_type} onChange={(e) => setQuickForm((f) => ({ ...f, unit_type: e.target.value }))} aria-label="Unit type" className="h-[28px] px-1.5 border border-gray-300 rounded text-[11px] bg-white">
                    {["per_piece", "per_foot", "per_pound", "per_sqft"].map((u) => <option key={u} value={u}>{u.replace(/_/g, " ")}</option>)}
                  </select>
                  <input type="number" min="0" step="any" value={quickForm.cost_per_unit} onChange={(e) => setQuickForm((f) => ({ ...f, cost_per_unit: e.target.value }))} aria-label="Cost per unit" placeholder="Cost per unit" className="h-[28px] px-2 border border-gray-300 rounded text-[11px]" />
                  <input value={quickForm.supplier} onChange={(e) => setQuickForm((f) => ({ ...f, supplier: e.target.value }))} aria-label="Supplier" placeholder="Supplier" className="h-[28px] px-2 border border-gray-300 rounded text-[11px]" />
                </div>
                {quickError && <div role="alert" className="text-[10px] font-semibold text-red-600">{quickError}</div>}
                <div className="flex items-center justify-between">
                  <span className="text-[9px] text-gray-400">Creates a Master Inventory row (stock starts at 0), then selects it here.</span>
                  <button type="button" disabled={quickBusy} onClick={quickAddSave} className="h-[26px] px-3 rounded bg-lime-200 border border-lime-400 text-[10px] font-bold text-gray-900 hover:bg-lime-300 disabled:opacity-50 inline-flex items-center gap-1">
                    {quickBusy ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : null}Create & select
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto max-h-[480px] p-2 space-y-1">
              {loading ? (
                <div className="py-16 flex items-center justify-center gap-2 text-[12px] text-gray-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading Master Inventory…</div>
              ) : loadError ? (
                <div className="py-16 text-center"><div className="text-[12px] font-semibold text-red-700">Master Inventory could not be verified.</div><div className="text-[10px] text-red-500 mt-1">{loadError}</div><div className="text-[10px] text-gray-400 mt-1">Close and reopen the picker to retry. No Part can be selected from a partial catalog.</div></div>
              ) : filtered.length === 0 ? (
                <div className="py-16 text-center text-[12px] text-gray-400">No inventory Parts match this search.</div>
              ) : filtered.map((item) => (
                <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} aria-pressed={selected?.id === item.id} className={`w-full text-left p-3 rounded border transition-colors ${selected?.id === item.id ? "border-lime-400 bg-lime-50" : "border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold text-gray-900 truncate">{item.name}</div>
                      <div className="text-[10px] text-gray-500 mt-0.5">{item.categoryLabel} · {String(item.subtype || "").replace(/_/g, " ")}{item.supplier ? ` · ${item.supplier}` : ""}</div>
                      {Number.isFinite(Number(item.row?.quantity_on_hand)) && Number(item.row?.reorder_point) > 0 && Number(item.row.quantity_on_hand) <= Number(item.row.reorder_point) && (
                        <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold" title={`On-hand ${Number(item.row.quantity_on_hand)} is at or below reorder point ${Number(item.row.reorder_point)}`}>LOW STOCK · {Number(item.row.quantity_on_hand)} on hand</span>
                      )}
                    </div>
                    <div className="text-right flex-shrink-0"><div className="text-[11px] font-bold text-gray-800">{money(item.unitCost)}</div><div className="text-[9px] text-gray-400">per {item.unit}</div></div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <aside className="p-4 bg-gray-50 flex flex-col">
            {loadError ? (
              <div className="flex-1 flex items-center justify-center text-center px-5"><div><div className="text-[12px] font-semibold text-red-700">Inventory unavailable</div><div className="text-[10px] text-gray-500 mt-1">Part creation and switching are disabled until the complete Master Inventory catalog can be read.</div></div></div>
            ) : selected ? (
              <>
                <div className="text-[9px] font-bold tracking-widest text-gray-400">SELECTED PART</div>
                <div className="text-[16px] font-bold text-gray-900 mt-1">{selected.name}</div>
                <div className="text-[10px] text-gray-500 mt-1">{selected.categoryLabel} · {String(selected.subtype || "").replace(/_/g, " ")}</div>

                <div className="mt-4 rounded border border-gray-200 bg-white p-3">
                  <div className="text-[9px] font-bold tracking-widest text-gray-400 mb-2">PRICING INFORMATION</div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-3"><span className="text-gray-500">Pricing mode</span><strong>{String(selected.pricingMode).replace(/_/g, " ")}</strong></div>
                    <div className="flex justify-between gap-3"><span className="text-gray-500">Master cost</span><strong>{money(selected.unitCost)} / {selected.unit}</strong></div>
                    {selected.supplier && <div className="flex justify-between gap-3"><span className="text-gray-500">Supplier</span><strong className="text-right">{selected.supplier}</strong></div>}
                  </div>
                </div>

                {details.length > 0 && (
                  <div className="mt-3 rounded border border-gray-200 bg-white p-3 max-h-[245px] overflow-y-auto">
                    <div className="text-[9px] font-bold tracking-widest text-gray-400 mb-2">PART DETAILS</div>
                    <div className="space-y-1.5 text-[11px]">
                      {details.map((detail) => <div key={detail.field} className="flex justify-between gap-3"><span className="text-gray-500">{detail.label}</span><strong className="text-right">{Array.isArray(detail.value) ? detail.value.join(", ") : String(detail.value).replace(/_/g, " ")}</strong></div>)}
                    </div>
                  </div>
                )}

                <div className="mt-auto pt-4 space-y-3">
                  {mode === "switch" ? (
                    <div className="rounded border border-gray-200 bg-white px-3 py-2 flex justify-between"><span className="text-[10px] font-bold text-gray-500">PRESERVED QUANTITY</span><strong className="text-[12px]">{Number(initialQuantity || 0).toLocaleString()}</strong></div>
                  ) : mode !== "select" ? (
                    <label className="text-[10px] font-bold tracking-wide text-gray-500 block">QUANTITY<input type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 w-full h-[34px] px-2 border border-gray-300 rounded bg-white text-[12px]" /></label>
                  ) : null}
                  {mode !== "select" && <div className="rounded border border-lime-300 bg-lime-50 px-3 py-2 flex justify-between"><span className="text-[10px] font-bold text-gray-600">FROZEN EXTENDED COST</span><strong className="text-[13px]">{money(Number(mode === "switch" ? initialQuantity : quantity || 0) * selected.unitCost)}</strong></div>}
                  {stockShortfall && (
                    <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] font-semibold text-amber-800">
                      Requested {requestedQty.toLocaleString()} {selected.unit || "units"} but only {onHand.toLocaleString()} on hand in Master Inventory. The Part can still be added — purchasing must cover the difference.
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" disabled={adding} onClick={onClose} className="h-[32px] px-4 rounded border border-gray-300 bg-white text-[11px] font-semibold text-gray-600">Cancel</button>
                    <button type="button" disabled={adding} onClick={add} className="h-[32px] px-4 rounded border border-lime-400 bg-lime-200 text-[11px] font-bold text-gray-900 hover:bg-lime-300 disabled:opacity-50 inline-flex items-center gap-1.5">{adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5" aria-hidden="true" />}{adding ? (mode === "switch" ? "Switching…" : mode === "select" ? "Selecting…" : "Adding…") : (mode === "switch" ? "Switch Part" : mode === "select" ? "Select Resource" : "Add Part")}</button>
                  </div>
                </div>
              </>
            ) : <div className="flex-1 flex items-center justify-center text-[12px] text-gray-400">Select an inventory Part.</div>}
          </aside>
        </div>}
      </DialogContent>
    </Dialog>
  );
}