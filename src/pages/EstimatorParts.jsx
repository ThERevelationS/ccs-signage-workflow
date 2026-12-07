import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, Boxes, Download, Edit3, Layers3, Package, Search, ShieldCheck, UserRound } from "lucide-react";
import { getSessionUser } from "@/components/auth/EmailGate";
import { canEditLibraryItem, isLibraryOwner, ownerOf } from "@/components/estimator/products/libraryOwnership";
import { listPartTemplates, instantiatePartTemplate } from "@/components/estimator/parts/partTemplateService";
import { ImportPartsLibraryButton } from "@/components/importer/ImportExportButtons";
import { money } from "@/components/estimator/aioPricing";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { expectedEntityFields, replaceEntityFieldsIfUnchanged } from "@/components/estimator/builder/builderEntityPersistence";
import { staffEntities } from "@/components/staff/staffEntities";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { InventoryPartRequestActions } from "@/components/estimator/parts/InventoryPartRequests";

const csvCell = (value) => {
  const text = value === undefined || value === null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadCsv = (filename, headers, rows) => {
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

function EditTemplateDialog({ template, user, open, onClose, onSaved }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saveRef = useRef(false);
  const canEdit = !!template && canEditLibraryItem(template, user);

  useEffect(() => {
    if (!open || !template) return;
    setDraft({
      template_name: template.template_name || "",
      product_group: template.product_group === "global" ? "global" : "my",
      category: template.category || "",
      tags_text: (template.tags || []).join(", "),
      description: template.description || "",
      notes: template.notes || "",
      is_active: template.is_active !== false,
    });
    setSaving(false);
    setError("");
  }, [open, template?.id]);

  if (!template || !draft) return null;
  const patch = (changes) => setDraft((current) => ({ ...current, ...changes }));

  const save = async (event) => {
    event.preventDefault();
    if (!canEdit || saveRef.current || !draft.template_name.trim()) return;
    saveRef.current = true;
    setSaving(true);
    setError("");
    try {
      const live = await staffEntities.PartTemplate.get(template.id);
      if (!live) throw new Error("This Saved Part no longer exists. Reload the Part Library before editing it again.");
      const liveCanEdit = canEditLibraryItem(live, user);
      if (!liveCanEdit) throw new Error("You no longer have permission to edit this Saved Part.");
      if (template.updated_date && live.updated_date && template.updated_date !== live.updated_date) {
        onSaved?.(live);
        throw new Error("This Saved Part changed in another session. Close and reopen it to review the latest metadata before saving again.");
      }
      const tags = [...new Set(draft.tags_text.split(",").map((value) => value.trim()).filter(Boolean))];
      const snapshotParts = template.template_type === "part_group"
        ? (template.parts_snapshot || [])
        : [template.part_snapshot || {}];
      const payload = {
        template_name: draft.template_name.trim(),
        product_group: draft.product_group === "global" ? "global" : "my",
        category: draft.category.trim(),
        tags,
        description: draft.description,
        notes: draft.notes,
        is_active: draft.is_active,
        search_text: [
          draft.template_name,
          draft.category,
          tags,
          draft.description,
          draft.notes,
          template.source_module_key,
          template.source_part_type,
          template.source_part_subtype,
          snapshotParts.map((part) => [part.part_name, part.client_label, part.part_type, part.part_subtype, part.inventory_item_name]),
        ].flat(3).filter(Boolean).join(" ").toLowerCase(),
      };
      const refreshed = await replaceEntityFieldsIfUnchanged({
        entity: staffEntities.PartTemplate,
        id: template.id,
        expectedUpdatedAt: live.updated_date || "",
        expectedFields: expectedEntityFields(live, payload),
        nextFields: payload,
        label: "Saved Part metadata",
      });
      onSaved?.({ ...template, ...payload, ...(refreshed || {}) });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Saved Part could not be updated.");
    } finally {
      saveRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !saving && onClose?.()}>
      <DialogContent className="sm:max-w-[680px] p-0 overflow-hidden border-gray-300 shadow-2xl">
        <DialogHeader className="px-5 py-4 bg-[#3f3f3f] text-white border-b-4 border-lime-300"><DialogTitle className="text-white text-[17px] flex items-center gap-2"><Edit3 className="w-5 h-5 text-lime-300" /> Edit Saved Part</DialogTitle><p className="text-[10px] text-gray-300 mt-1">Metadata only. Saved Part/Group snapshots, inventory references and frozen pricing are not rewritten.</p></DialogHeader>
        <form onSubmit={save} className="p-5 bg-white space-y-4">
          {!canEdit && <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-800">Saved by {ownerOf(template)}. Only the owner or an admin can edit it.</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 text-[10px] font-bold tracking-wide text-gray-500">SAVED PART NAME<input disabled={!canEdit} autoFocus value={draft.template_name} onChange={(event) => patch({ template_name: event.target.value })} className="mt-1 w-full h-[34px] px-3 border border-gray-300 rounded text-[12px] disabled:bg-gray-100" /></label>
            <label className="text-[10px] font-bold tracking-wide text-gray-500">LIBRARY<select disabled={!canEdit} value={draft.product_group} onChange={(event) => patch({ product_group: event.target.value })} className="mt-1 w-full h-[34px] px-2 border border-gray-300 rounded bg-white text-[12px] disabled:bg-gray-100"><option value="my">Only visible to me</option><option value="global">Visible to everyone</option></select></label>
            <label className="text-[10px] font-bold tracking-wide text-gray-500">CATEGORY<input disabled={!canEdit} value={draft.category} onChange={(event) => patch({ category: event.target.value })} className="mt-1 w-full h-[34px] px-3 border border-gray-300 rounded text-[12px] disabled:bg-gray-100" /></label>
            <label className="sm:col-span-2 text-[10px] font-bold tracking-wide text-gray-500">SEARCH TAGS<input disabled={!canEdit} value={draft.tags_text} onChange={(event) => patch({ tags_text: event.target.value })} className="mt-1 w-full h-[34px] px-3 border border-gray-300 rounded text-[12px] disabled:bg-gray-100" /></label>
            <label className="sm:col-span-2 text-[10px] font-bold tracking-wide text-gray-500">DESCRIPTION<textarea disabled={!canEdit} value={draft.description} onChange={(event) => patch({ description: event.target.value })} rows={2} className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-[12px] resize-y disabled:bg-gray-100" /></label>
            <label className="sm:col-span-2 text-[10px] font-bold tracking-wide text-gray-500">INTERNAL NOTES<textarea disabled={!canEdit} value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} rows={2} className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-[12px] resize-y disabled:bg-gray-100" /></label>
          </div>
          <label className="flex items-center justify-between gap-4 rounded border border-gray-200 bg-gray-50 px-3 py-2.5"><div><div className="text-[11px] font-bold text-gray-800">Active Saved Part</div><div className="text-[9px] text-gray-500">Inactive records stay preserved but are hidden from Add Saved Part.</div></div><input disabled={!canEdit} type="checkbox" checked={draft.is_active} onChange={(event) => patch({ is_active: event.target.checked })} className="w-4 h-4 accent-lime-600" /></label>
          {error && <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</div>}
          <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={onClose} className="h-[32px] px-4 rounded border border-gray-300 bg-white text-[11px] font-semibold text-gray-600">Close</button>{canEdit && <button type="submit" disabled={saving || !draft.template_name.trim()} className="h-[32px] px-4 rounded border border-lime-400 bg-lime-200 text-[11px] font-bold text-gray-900 hover:bg-lime-300 disabled:opacity-50">{saving ? "Saving…" : "Save Changes"}</button>}</div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function EstimatorParts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [templates, setTemplates] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [scope, setScope] = useState(() => searchParams.get("scope") || "all");
  const [type, setType] = useState(() => searchParams.get("type") || "all");
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get("category") || "all");
  const [status, setStatus] = useState(() => searchParams.get("status") || "active");
  const writeParam = (key, value, defaultValue = "all") => {
    const next = new URLSearchParams(searchParams);
    if (value && value !== defaultValue) next.set(key, value); else next.delete(key);
    setSearchParams(next, { replace: true });
  };
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [libraryError, setLibraryError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const toggleRef = useRef(new Set());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLibraryError("");
    Promise.all([listPartTemplates({ includeInactive: true }), Promise.resolve(getSessionUser())])
      .then(([rows, me]) => { if (!active) return; setTemplates(rows || []); setUser(me); })
      .catch((err) => { if (!active) return; setTemplates([]); setLibraryError(err?.message || "Part Library could not be verified."); })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [reloadKey]);

  const categories = useMemo(() => [...new Set(templates.map((template) => template.category).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b))), [templates]);

  const [visibleCount, setVisibleCount] = useState(50);
  const PAGE = 50;
  // Incremental render-window (#421): big catalogs render the first PAGE rows
  // and grow on "Load more" — resets whenever the filters change.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter((template) => {
      const group = template.product_group === "global" ? "global" : "my";
      if (scope !== "all" && group !== scope) return false;
      if (type !== "all" && template.template_type !== type) return false;
      if (categoryFilter !== "all" && (template.category || "") !== categoryFilter) return false;
      if (status === "active" && template.is_active === false) return false;
      if (status === "inactive" && template.is_active !== false) return false;
      if (!q) return true;
      const haystack = [template.template_name, template.category, template.description, template.notes, template.search_text, template.source_module_key, template.source_part_type, template.source_part_subtype, ...(template.tags || [])].filter(Boolean).join(" ").toLowerCase();
      return q.split(/\s+/).every((term) => haystack.includes(term));
    });
  }, [templates, query, scope, type, categoryFilter, status]);
  useEffect(() => { setVisibleCount(PAGE); }, [query, scope, type, categoryFilter, status]);

  const updateLocal = (updated) => setTemplates((current) => current.map((row) => row.id === updated.id ? { ...row, ...updated } : row));
  // Insert a kit/part-group template into a target estimate+product (#118):
  // prompts for ids, calls instantiatePartTemplate, reports parts added.
  const insertKit = async (template) => {
    const estimateId = window.prompt("Target estimate id?", "");
    if (!estimateId) return;
    const productId = window.prompt("Target builder product id?", "");
    if (!productId) return;
    try {
      const out = await instantiatePartTemplate({ estimateId: estimateId.trim(), targetBuilderProductId: productId.trim(), template });
      window.alert(out?.inserted ? `Inserted ${out.inserted} part(s) into the product.` : "Kit inserted.");
    } catch (e) { window.alert(e?.message || "Insert failed."); }
  };
  const active = templates.filter((row) => row.is_active !== false);
  const myCount = active.filter((row) => row.product_group !== "global").length;
  const globalCount = active.filter((row) => row.product_group === "global").length;
  const groupCount = active.filter((row) => row.template_type === "part_group").length;

  const exportCsv = () => {
    downloadCsv("part-library.csv",
      ["Saved Part", "Category", "Type", "Parts", "Source", "Source Part Type", "Frozen Cost", "Current Cost", "Library", "Status"],
      visible.map((template) => [
        template.template_name,
        template.category || (template.tags || []).join(" · "),
        template.template_type === "part_group" ? "Part Group" : "Part",
        Number(template.part_count || 1),
        template.source_module_key || "Custom / Manual",
        template.source_part_type ? String(template.source_part_type).replaceAll("_", " ") : "component",
        Number(template.frozen_cost || 0).toFixed(2),
        Number(template.current_cost || 0).toFixed(2),
        template.product_group === "global" ? "Everyone" : "Only me",
        template.is_active === false ? "Inactive" : "Active",
      ]));
  };

  const toggleActive = async (template) => {
    const canEdit = canEditLibraryItem(template, user);
    if (!canEdit) return setEditing(template);
    if (!template?.id || libraryError || toggleRef.current.has(template.id)) return;
    toggleRef.current.add(template.id);
    setError("");
    try {
      const live = await staffEntities.PartTemplate.get(template.id);
      if (!live) throw new Error("This Saved Part no longer exists. Reload the Part Library.");
      const liveCanEdit = canEditLibraryItem(live, user);
      if (!liveCanEdit) { updateLocal(live); throw new Error("You no longer have permission to change this Saved Part."); }
      if ((live.is_active !== false) !== (template.is_active !== false)) {
        updateLocal(live);
        throw new Error("This Saved Part status changed in another session. The latest status has been restored; review it before changing again.");
      }
      const next = template.is_active === false;
      const statusPatch = { is_active: next };
      const refreshed = await replaceEntityFieldsIfUnchanged({
        entity: staffEntities.PartTemplate,
        id: template.id,
        expectedFields: expectedEntityFields(live, statusPatch),
        nextFields: statusPatch,
        label: "Saved Part status",
      });
      updateLocal({ ...template, is_active: next, ...(refreshed || {}) });
    } catch (err) {
      setError(err?.message || "Saved Part status could not be changed.");
    } finally {
      toggleRef.current.delete(template.id);
    }
  };

  return (
    <div className="min-h-full bg-gray-50">
      <div className="max-w-[1280px] mx-auto p-4 sm:p-5 space-y-4">
        <div className="bg-white border border-gray-200 rounded-md px-4 py-3 flex flex-wrap items-center gap-3"><div className="w-9 h-9 rounded bg-violet-50 text-violet-700 flex items-center justify-center"><Layers3 className="w-5 h-5" /></div><div className="min-w-0 flex-1"><h1 className="text-[18px] font-bold text-gray-900">Parts</h1><p className="text-[10px] text-gray-500">Permanent reusable Part and Part Group templates. Parts are Product components; Master Inventory remains the underlying material, labor, equipment and supply resource library.</p></div><Link to="/EstimatorProducts"><Button variant="outline" className="h-[31px] text-[11px]"><Package className="w-3.5 h-3.5 mr-1.5" /> Products</Button></Link><Link to="/MasterInventory"><Button variant="outline" className="h-[31px] text-[11px]"><Boxes className="w-3.5 h-3.5 mr-1.5" /> Master Inventory</Button></Link></div>
        <div className="flex flex-wrap gap-2"><InventoryPartRequestActions /></div>
        {error && <div role="alert" className="px-3 py-2 rounded border border-red-200 bg-red-50 text-[11px] text-red-700">{error}</div>}

        <div className="grid grid-cols-3 gap-2"><div className="bg-white border border-gray-200 rounded px-3 py-2"><div className="text-[9px] font-bold tracking-wider text-gray-400">MY PARTS</div><div className="text-[18px] font-bold text-gray-900">{myCount}</div></div><div className="bg-white border border-gray-200 rounded px-3 py-2"><div className="text-[9px] font-bold tracking-wider text-gray-400">GLOBAL PARTS</div><div className="text-[18px] font-bold text-gray-900">{globalCount}</div></div><div className="bg-white border border-gray-200 rounded px-3 py-2"><div className="text-[9px] font-bold tracking-wider text-gray-400">COMPONENT ASSEMBLIES</div><div className="text-[18px] font-bold text-gray-900">{groupCount}</div></div></div>

        <section className="bg-white border border-gray-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 flex flex-col xl:flex-row xl:items-center gap-3"><div className="min-w-0 xl:flex-1"><h2 className="text-[13px] font-bold text-gray-900">Part Library</h2><p className="text-[10px] text-gray-500">Save a Part or Part Group from any estimate Product. Reusing it creates a new independent copy and never changes the saved template or source Product.</p></div><div className="flex flex-wrap items-center gap-1.5"><div className="relative w-[240px]"><Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" /><input value={query} onChange={(event) => { const v = event.target.value; setQuery(v); const next = new URLSearchParams(searchParams); if (v) next.set("q", v); else next.delete("q"); setSearchParams(next, { replace: true }); }} aria-label="Search saved parts" placeholder="Search saved Parts..." className="w-full h-[30px] pl-8 pr-2 border border-gray-300 rounded text-[11px]" /></div><select value={scope} onChange={(event) => { const v = event.target.value; setScope(v); writeParam("scope", v); }} aria-label="Library scope filter" className="h-[30px] px-2 border border-gray-300 rounded bg-white text-[10px]"><option value="all">All visible</option><option value="my">Only me</option><option value="global">Everyone</option></select><select value={type} onChange={(event) => { const v = event.target.value; setType(v); writeParam("type", v); }} aria-label="Part type filter" className="h-[30px] px-2 border border-gray-300 rounded bg-white text-[10px]"><option value="all">Parts + Groups</option><option value="part">Single Parts</option><option value="part_group">Part Groups</option></select><select value={categoryFilter} onChange={(event) => { const v = event.target.value; setCategoryFilter(v); writeParam("category", v); }} aria-label="Category filter" className="h-[30px] px-2 border border-gray-300 rounded bg-white text-[10px]"><option value="all">All Categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select><select value={status} onChange={(event) => { const v = event.target.value; setStatus(v); writeParam("status", v, "active"); }} aria-label="Active status filter" className="h-[30px] px-2 border border-gray-300 rounded bg-white text-[10px]"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All Statuses</option></select><button type="button" onClick={exportCsv} disabled={visible.length === 0} className="h-[30px] px-2.5 rounded border border-gray-300 bg-white text-[10px] font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-50 inline-flex items-center gap-1"><Download className="w-3 h-3" aria-hidden="true" /> CSV</button><ImportPartsLibraryButton onComplete={() => setReloadKey((k) => k + 1)} /></div></div>
          <div className="px-4 py-2 border-b border-gray-100 bg-gray-50 text-[9px] text-gray-500">{visible.length} matching saved component{visible.length === 1 ? "" : "s"}</div>

          {loading ? <TableSkeleton columns={7} rows={6} /> : libraryError ? <div role="alert" className="py-12 px-6 text-center bg-red-50 border-t border-red-200"><div className="text-[12px] font-bold text-red-800">Part Library could not be verified.</div><div className="mt-1 text-[10px] text-red-600">{libraryError}</div><Button variant="outline" className="mt-3 h-[30px] text-[10px]" onClick={() => setReloadKey((value) => value + 1)}>Retry</Button></div> : visible.length === 0 ? <div className="py-14 text-center"><Layers3 className="w-9 h-9 text-gray-300 mx-auto" aria-hidden="true" /><div className="mt-2 text-[12px] font-bold text-gray-700">No saved Parts found</div><div className="mt-1 text-[10px] text-gray-400">Inside an estimate, expand a Product Part or Part Group and choose Save to Library.</div></div> : <div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-gray-50 border-b border-gray-200"><tr className="text-[9px] tracking-wide text-gray-500"><th className="px-4 py-2 font-bold">SAVED PART</th><th className="px-3 py-2 font-bold">TYPE</th><th className="px-3 py-2 font-bold">SOURCE</th><th className="px-3 py-2 font-bold text-right">FROZEN COST</th><th className="px-3 py-2 font-bold">LIBRARY</th><th className="px-3 py-2 font-bold">STATUS</th><th className="px-4 py-2 font-bold text-right">ACTIONS</th></tr></thead><tbody className="divide-y divide-gray-100">{visible.slice(0, visibleCount).map((template) => {
            const isGroup = template.template_type === "part_group";
            const global = template.product_group === "global";
            const changed = Math.abs(Number(template.current_cost || 0) - Number(template.frozen_cost || 0)) > 0.005;
            return <tr key={template.id} className="hover:bg-gray-50/70"><td className="px-4 py-2.5 min-w-[230px]"><div className="text-[11px] font-bold text-gray-900">{template.template_name}</div><div className="mt-0.5 text-[9px] text-gray-400 truncate max-w-[340px]">{template.category || (template.tags || []).join(" · ") || "Uncategorized"}</div></td><td className="px-3 py-2.5 text-[10px] text-gray-700 whitespace-nowrap">{isGroup ? <span className="inline-flex items-center gap-1"><Layers3 className="w-3 h-3 text-violet-600" aria-hidden="true" /> Part Group</span> : "Part"}<div className="text-[8px] text-gray-400">{template.part_count || 1} Part{Number(template.part_count || 1) === 1 ? "" : "s"}</div></td><td className="px-3 py-2.5 text-[10px] text-gray-600"><div>{template.source_module_key || "Custom / Manual"}</div><div className="text-[8px] text-gray-400">{template.source_part_type ? String(template.source_part_type).replaceAll("_", " ") : "component"}</div></td><td className="px-3 py-2.5 text-right whitespace-nowrap"><div className="text-[11px] font-bold text-gray-900">{money(template.frozen_cost)}</div>{changed && <div className="text-[8px] text-amber-600">saved current {money(template.current_cost)}</div>}</td><td className="px-3 py-2.5"><span className={`inline-flex items-center gap-1 h-[22px] px-2 rounded border text-[9px] font-bold ${global ? "border-blue-200 bg-blue-50 text-blue-700" : "border-violet-200 bg-violet-50 text-violet-700"}`}>{global ? <ShieldCheck className="w-3 h-3" aria-hidden="true" /> : <UserRound className="w-3 h-3" aria-hidden="true" />}{global ? "Everyone" : "Only me"}</span>{global && ownerOf(template) && !isLibraryOwner(template, user) && <div className="mt-1 text-[9px] text-gray-400">{ownerOf(template)}</div>}{template.contains_detached_parts && <div className="mt-1 text-[8px] text-amber-600 inline-flex items-center gap-0.5"><AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" /> detached snapshot</div>}</td><td className="px-3 py-2.5 text-[9px] font-semibold"><span className={template.is_active === false ? "text-gray-400" : "text-emerald-700"}>{template.is_active === false ? "Inactive" : "Active"}</span></td><td className="px-4 py-2.5"><div className="flex justify-end gap-1">{isGroup && <button type="button" onClick={() => insertKit(template)} className="h-[27px] px-2.5 rounded border border-emerald-300 bg-emerald-50 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100">Insert</button>}<button type="button" onClick={() => setEditing(template)} className="h-[27px] px-2.5 rounded border border-gray-300 bg-white text-[9px] font-bold text-gray-700 hover:bg-gray-50">Edit</button><button type="button" onClick={() => toggleActive(template)} className="h-[27px] px-2.5 rounded border border-gray-300 bg-white text-[9px] font-bold text-gray-600 hover:bg-gray-50">{template.is_active === false ? "Activate" : "Deactivate"}</button></div></td></tr>;
          })}</tbody></table></div>}
          {!loading && !libraryError && visibleCount < visible.length && (
            <div className="border-t border-gray-100 py-2 text-center">
              <button type="button" onClick={() => setVisibleCount((c) => c + PAGE)} className="h-[30px] px-3 rounded border border-gray-300 bg-white text-[10px] font-bold text-gray-600 hover:bg-gray-50">Show {Math.min(PAGE, visible.length - visibleCount)} more ({visible.length - visibleCount} remaining)</button>
            </div>
          )}
        </section>
      </div>
      <EditTemplateDialog template={editing} user={user} open={!!editing} onClose={() => setEditing(null)} onSaved={updateLocal} />
    </div>
  );
}