import { useState, useEffect, useRef } from "react";
import { withStandaloneBuilderRedirect } from "@/components/estimator/aio/StandaloneBuilderRedirect";
import { useSearchParams, Link } from "react-router-dom";
import { staffEntities } from "@/components/staff/staffEntities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FieldLabel from "@/components/estimator/experience/FieldLabel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Upload, ArrowLeft, ListChecks } from "lucide-react";
import { recordBuilderSave } from "@/components/estimator/builder/builderService";
import { preflightBuilderSourceMutation } from "@/components/estimator/builder/sourceProjectPersistence";
import { useBuilderBridge } from "@/components/estimator/experience/builderBridge";
import { builderCostBreakdown } from "@/components/estimator/experience/builderCostBreakdown";
import JobDraftReview from "@/components/estimator/experience/ai/JobDraftReview";
import PriceEvidencePanel from "@/components/estimator/experience/ai/PriceEvidencePanel";
import SavedPriceEvidence from "@/components/estimator/experience/ai/SavedPriceEvidence";
import { stageCustomItemPrice } from "@/components/estimator/customItems/customItemsPriceEvidence";
import { canApplyCustomItemsDraft, CUSTOM_ITEM_TYPES, hasUnpricedCustomItems } from "@/components/estimator/experience/ai/adapters/customItems";

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const newItem = () => ({ description: "", quantity: 1, item_total_cost: 0, item_type: "fabrication", unit: "item" });
const sumTotal = (items) => (items || []).reduce((s, i) => s + num(i.item_total_cost), 0);

export default withStandaloneBuilderRedirect(CustomItemsEstimator, "custom_items", "CustomItemsProject");
function CustomItemsEstimator({ embedded = false, embeddedProjectId, embeddedEstimateId, onClose, onSaved, jobDraft } = {}) {
  const [searchParams] = useSearchParams();
  const editId = embeddedProjectId || searchParams.get("edit") || searchParams.get("id");
  const estimateId = embeddedEstimateId || searchParams.get("estimateId");
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [appliedDraftId, setAppliedDraftId] = useState(null);
  const [evidenceReset, setEvidenceReset] = useState(0);
  const csvRef = useRef(null);
  const intakeApplied = !!editId && appliedDraftId === editId && project?.id === editId;
  const pricingBlocked = intakeApplied && hasUnpricedCustomItems(project.items);
  const pricingMessage = "Enter a nonnegative extended cost for each line before saving. Enter 0 only for a no-cost line.";
  const jobDraftBlocked = saving || !canApplyCustomItemsDraft(project, editId);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const proj = editId ? await staffEntities.CustomItemsProject.get(editId) : null;
        if (cancelled) return;
        setProject(proj || { project_name: "Custom items", client_name: "", items: [newItem()], total_cost: 0 });
        setLoading(false);
      } catch (e) { if (!cancelled) { setError(e?.message || "Could not load project."); setLoading(false); } }
    };
    load();
    return () => { cancelled = true; };
  }, [editId]);

  const updateItem = (i, field, value) => setProject((p) => {
    const items = p.items.map((it, j) => {
      if (j !== i || it[field] === value) return it;
      const { price_evidence, ...rest } = it;
      return { ...rest, [field]: value };
    });
    return { ...p, items, total_cost: sumTotal(items) };
  });
  const addItem = () => setProject((p) => ({ ...p, items: [...(p.items || []), newItem()] }));
  const removeItem = (i) => {
    setEvidenceReset((value) => value + 1);
    setProject((p) => { const items = p.items.filter((_, j) => j !== i); return { ...p, items, total_cost: sumTotal(items) }; });
  };

  const importCsv = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/[\n\r]+/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
      const rows = [];
      for (const line of lines) {
        const [desc, qty, cost, type] = line.split(",").map((s) => s.trim());
        if (!desc || desc.toLowerCase() === "description") continue;
        rows.push({ description: desc, quantity: num(qty, 1), item_total_cost: num(cost), item_type: type || "fabrication", unit: "item" });
      }
      if (!rows.length) throw new Error("No item rows — expected `description, quantity, item_total_cost` per line.");
      setProject((p) => { const items = [...(p.items || []), ...rows]; return { ...p, items, total_cost: sumTotal(items) }; });
      window.alert(`Imported ${rows.length} line item(s).`);
    } catch (e) { window.alert(e?.message || "CSV import failed."); }
    finally { if (csvRef.current) csvRef.current.value = ""; }
  };

  const saveProject = async () => {
    if (pricingBlocked) {
      setSaveError(pricingMessage);
      return false;
    }
    setSaving(true);
    setSaveError("");
    try {
      const payload = { ...project, total_cost: sumTotal(project.items) };
      let saved;
      if (project.id) {
        const fresh = await staffEntities.CustomItemsProject.get(project.id);
        if (fresh?.updated_date && fresh.updated_date !== project.updated_date) throw new Error("This section changed — reload before saving.");
        saved = await staffEntities.CustomItemsProject.update(project.id, payload);
      } else {
        await preflightBuilderSourceMutation?.({ estimateId }).catch(() => {});
        saved = await staffEntities.CustomItemsProject.create(payload);
      }
      setProject(saved || payload);
      if (estimateId) {
        // Standard migrated-builder handoff (brick_stone/cnc/channel_letter pattern):
        // the save flows through the crash-safe line-sync machinery, which is also
        // where custom-items auto-acceptance freezes the typed amounts (X-decision
        // 2026-12-22 — a custom amount is accepted at entry, no Update Price step).
        await recordBuilderSave({
          estimateId,
          line: { project_id: saved?.id || project.id, module_key: "custom_items" },
          sourceProject: saved || payload,
          liveTotal: sumTotal(project.items),
        });
      }
      onSaved?.(saved);
      if (!bridgedRef.current) window.alert("Section saved.");
      return true;
    } catch (e) {
      const message = e?.message || "Save failed.";
      if (bridgedRef.current) setSaveError(message); else window.alert(message);
      return false;
    } finally { setSaving(false); }
  };

  // bridged state is needed inside saveProject before the bridge hook result
  // exists; keep a ref in sync so the alert/error branch reads the latest.
  const bridgedRef = useRef(false);
  const { bridged } = useBuilderBridge({
    save: saveProject,
    saving,
    saveError,
    total: pricingBlocked ? null : sumTotal(project?.items),
    costBreakdown: !pricingBlocked ? builderCostBreakdown(sumTotal(project?.items), (project?.items || []).map((item, index) => ({
      category: "line_cost", label: item.description || `Line ${index + 1}`,
      amount: item.item_total_cost == null || item.item_total_cost === "" ? null : num(item.item_total_cost, NaN),
    }))) : null,
    issueCount: pricingBlocked ? 1 : 0,
    totalLabel: "Section total",
    lastSavedAt: project?.updated_date || "",
    menu: [
      { id: "csv_import", label: "Import CSV…", onSelect: () => csvRef.current?.click() },
    ],
  });
  bridgedRef.current = bridged;

  if (loading) return <div className="p-10 text-center text-[12px] text-gray-400">Loading custom items…</div>;
  if (error) return <div className="p-10 text-center text-[12px] text-red-600">{error}</div>;
  if (!project) return null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-5">
      <div className="flex items-center gap-3 mb-4">
        {embedded ? (!bridged && <Button variant="outline" onClick={onClose} className="h-[30px] text-[11px]"><ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Products</Button>) : <Link to="/Estimator"><Button variant="outline" className="h-[30px] text-[11px]"><ArrowLeft className="w-3.5 h-3.5 mr-1" /> Estimator</Button></Link>}
        <div className="w-9 h-9 rounded bg-violet-50 text-violet-700 flex items-center justify-center"><ListChecks className="w-5 h-5" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] font-bold text-gray-900">Custom line items</h1>
          <p className="text-[10px] text-gray-500">A flat list of priced items — hand-entered or CSV-imported. Feeds the section total via `extractManualItems`.</p>
        </div>
        <button type="button" onClick={() => csvRef.current?.click()} className="h-[30px] px-2.5 rounded border border-emerald-300 bg-emerald-50 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"><Upload className="w-3 h-3" /> Import CSV</button>
        <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => importCsv(e.target.files?.[0])} />
        {!bridged && <Button onClick={saveProject} disabled={saving} className="h-[30px] text-[11px]">{saving ? "Saving…" : "Save section"}</Button>}
      </div>
      {jobDraft && (
        <div className="mb-4">
          <JobDraftReview draft={jobDraft} disabled={jobDraftBlocked}
            disabledMessage="Apply requires a loaded draft product with no custom lines."
            onApply={({ items }) => {
              if (jobDraftBlocked) return false;
              setProject((prev) => ({ ...prev, items: items.map((item) => ({ ...item, item_total_cost: null })) }));
              setAppliedDraftId(editId);
            }} />
        </div>
      )}
      {pricingBlocked && <p role="status" className="mb-3 text-xs text-amber-800">{pricingMessage}</p>}
      <div className="bg-white border border-gray-200 rounded-md">
        <div className="divide-y divide-gray-100">
          {(project.items || []).map((item, i) => (
            <div key={i} className="px-4 py-2.5 grid grid-cols-12 items-end gap-2">
              <div className="col-span-5"><FieldLabel id="custom_items.description" className="text-[9px]">Description</FieldLabel><Input value={item.description || ""} onChange={(e) => updateItem(i, "description", e.target.value)} className="h-[28px] text-[11px] mt-0.5" /></div>
              <div className="col-span-2"><FieldLabel id="custom_items.quantity" className="text-[9px]" value={item.quantity ?? 1} defaultValue={1}>Qty</FieldLabel><Input type="number" min="0" value={item.quantity ?? 1} onChange={(e) => updateItem(i, "quantity", num(e.target.value, 1))} className="h-[28px] text-[11px] mt-0.5" /></div>
              <div className="col-span-2"><FieldLabel id="custom_items.item_total_cost" className="text-[9px]" value={item.item_total_cost ?? (intakeApplied ? "" : 0)} defaultValue={0}>Cost (extended)</FieldLabel><Input type="number" min="0" step="0.01" value={item.item_total_cost ?? (intakeApplied ? "" : 0)} onChange={(e) => {
                const value = e.target.valueAsNumber;
                updateItem(i, "item_total_cost", intakeApplied ? (Number.isFinite(value) ? value : null) : num(e.target.value));
                if (intakeApplied) setSaveError("");
              }} className="h-[28px] text-[11px] mt-0.5" /></div>
              <div className="col-span-2"><FieldLabel id="custom_items.item_type" className="text-[9px]" value={item.item_type || "fabrication"} defaultValue="fabrication">Type</FieldLabel>
                <Select value={item.item_type || "fabrication"} onValueChange={(v) => updateItem(i, "item_type", v)}>
                  <SelectTrigger className="h-[28px] text-[11px] mt-0.5"><SelectValue /></SelectTrigger>
                  <SelectContent>{CUSTOM_ITEM_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <button type="button" onClick={() => removeItem(i)} className="col-span-1 justify-self-end text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              <div className="col-span-12">
                <PriceEvidencePanel key={JSON.stringify([editId, evidenceReset, item.description, item.unit, item.quantity, item.item_type])}
                  description={item.description} partUnit={item.unit || "item"} estimateId={estimateId}
                  disabled={saving || !(Number(item.quantity) > 0)}
                  onUsePrice={(unitCost, rows) => {
                    try {
                      const priced = stageCustomItemPrice(item, unitCost, rows);
                      setProject((current) => {
                        if (current.items[i] !== item) return current;
                        const items = current.items.map((line, j) => j === i ? priced : line);
                        return { ...current, items, total_cost: sumTotal(items) };
                      });
                      setSaveError("");
                    } catch (err) {
                      setSaveError(err.message);
                    }
                  }} />
                <SavedPriceEvidence rows={item.price_evidence} title={`Evidence for this line cost (${item.price_evidence?.length || 0})`} />
              </div>
            </div>
          ))}
        </div>
        <div className="px-4 py-2.5 border-t border-gray-200 flex items-center justify-between">
          <button type="button" onClick={addItem} className="h-[28px] px-2.5 rounded border border-gray-300 bg-white text-[10px] font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"><Plus className="w-3 h-3" /> Add item</button>
          {saveError && <span role="alert" className="text-[10px] font-semibold text-red-700">{saveError}</span>}
          <div className="text-[12px] font-bold text-gray-900">Section total: {pricingBlocked ? "Not priced" : `$${sumTotal(project.items).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</div>
        </div>
      </div>
    </div>
  );
}