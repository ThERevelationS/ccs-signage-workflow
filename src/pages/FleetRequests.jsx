import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FleetModuleNav from "@/components/fleet/FleetModuleNav";
import FleetRequestDialog from "@/components/fleet/FleetRequestDialog";
import FleetConfirmDialog from "@/components/fleet/FleetConfirmDialog";
import { listAllFleetRows } from "@/components/fleet/fleetEntityLoaders";
import { ShoppingCart, Search, Loader2, ExternalLink, ShieldCheck, Plus, Pencil, PackageCheck, Truck, XCircle, Clock3, CheckCircle2 } from "lucide-react";
import { invokeFleet } from "@/components/fleet/fleetInvoke";
import { getSessionUser } from "@/components/auth/EmailGate";
import { ListSkeleton } from "@/components/ui/list-skeleton";

export default function FleetRequests() {
  const [requests, setRequests] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [parts, setParts] = useState([]);
  const [fluids, setFluids] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(null);
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(null);
  const loadSequenceRef = useRef(0);

  const loadData = useCallback(async () => {
    const requestSequence = ++loadSequenceRef.current;
    setLoading(true);
    try {
      const user = await Promise.resolve(getSessionUser());
      const [r, e, p, f] = await Promise.all([
        listAllFleetRows("FleetPartFluidRequest", "-created_date", { label: "Fleet requests" }),
        listAllFleetRows("FleetEquipment", "name", { label: "Fleet equipment" }),
        listAllFleetRows("FleetPart", "part_name", { label: "Fleet parts" }),
        listAllFleetRows("FleetFluid", "fluid_name", { label: "Fleet fluids" }),
      ]);
      if (requestSequence !== loadSequenceRef.current) return;
      const admin = user?.role === "admin";
      if (requestSequence !== loadSequenceRef.current) return;
      setCurrentUser(user);
      setIsAdmin(admin);
      setRequests(r || []);
      setEquipment(e || []);
      setParts(p || []);
      setFluids(f || []);
    } catch (error) {
      if (requestSequence === loadSequenceRef.current) setActionError(error?.message || "Failed to load fleet requests.");
    } finally {
      if (requestSequence === loadSequenceRef.current) setLoading(false);
    }
  }, []);

  const openCreateDialog = useCallback((request = null) => {
    setDialog({ mode: "create", request, createKey: crypto.randomUUID() });
  }, []);
  const clearCreateLaunch = () => {
    const url = new URL(window.location.href);
    for (const key of ["new","type","inventoryItem","name","partNumber","brand","equipment","quantity","reason"]) url.searchParams.delete(key);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  };
  const closeDialog = () => { setDialog(null); clearCreateLaunch(); };

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedStatus = params.get("status") || "";
    const requestedSearch = params.get("search") || "";
    if (["active", "all", "pending", "ordered", "received", "cancelled"].includes(requestedStatus)) setStatus(requestedStatus);
    if (requestedSearch) setSearch(requestedSearch);
    if (params.get("new") !== "1") return;
    openCreateDialog({
      item_type: params.get("type") === "fluid" ? "fluid" : "part",
      inventory_item_id: params.get("inventoryItem") || "",
      item_name: params.get("name") || "",
      part_number: params.get("partNumber") || "",
      manufacturer_brand: params.get("brand") || "",
      equipment_id: params.get("equipment") || "",
      quantity_needed: Number(params.get("quantity") || 1) || 1,
      justification: params.get("reason") || "",
    });
  }, [openCreateDialog]);

  const names = useMemo(() => Object.fromEntries(equipment.map(e => [e.id, e.name])), [equipment]);
  const activeEquipment = useMemo(() => equipment.filter(e => e.status !== "retired"), [equipment]);
  const metrics = useMemo(() => ({
    pending: requests.filter(r => r.status === "pending").length,
    ordered: requests.filter(r => r.status === "ordered").length,
    received: requests.filter(r => r.status === "received").length,
    cancelled: requests.filter(r => r.status === "cancelled").length,
  }), [requests]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter(r => ((status === "all") || (status === "active" && ["pending","ordered"].includes(r.status)) || r.status === status) && (!q || [r.item_name, r.part_number, r.manufacturer_brand, r.requested_by_person, r.justification, names[r.equipment_id]].some(v => String(v || "").toLowerCase().includes(q))));
  }, [requests, search, status, names]);

  const owns = (request) => String(request.requester_email || "").toLowerCase() === String(currentUser?.email || "").toLowerCase();

  const submitDialog = async (form) => {
    if (!dialog) return;
    const action = dialog.mode;
    const payload = action === "create"
      ? { action: "create", creation_key: dialog.createKey || "", request: form }
      : action === "edit"
        ? { action: "update", id: dialog.request.id, expected_updated_date: dialog.request.updated_date || "", request: form }
        : { action, id: dialog.request.id, expected_updated_date: dialog.request.updated_date || "", ...form };
    const response = await invokeFleet("fleetRequestAction", payload);
    if (response?.data?.error) throw new Error(response.data.error);
    await loadData();
    closeDialog();
    setActionError("");
  };

  const cancelRequest = async (request) => {
    if (!request) return;
    setBusyId(request.id);
    setActionError("");
    try {
      const response = await invokeFleet("fleetRequestAction", { action: "cancel", id: request.id, expected_updated_date: request.updated_date || "" });
      if (response?.data?.error) throw new Error(response.data.error);
      await loadData();
    } catch (error) {
      setActionError(error?.message || "Failed to cancel Fleet request.");
    } finally {
      setBusyId("");
      setConfirmCancel(null);
    }
  };

  return <div className="min-h-full bg-gray-50 dark:bg-slate-950"><FleetModuleNav /><div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Fleet Requests</h1><p className="text-sm text-gray-500 dark:text-slate-400">Parts/fluids requests are Fleet-only. Migrated received records are protected from being received twice.</p></div><button type="button" onClick={()=>openCreateDialog()} className="min-h-11 px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"><Plus className="w-4 h-4"/>New Request</button></div>
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-200 px-3 py-2 text-xs">Fleet requests are live. Receiving uses a durable receipt and exact inventory matching, and request/received notifications are queued through the Fleet notification worker.</div>
    {actionError&&<div className="rounded-lg border border-red-200 bg-red-50 text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300 px-3 py-2 text-sm">{actionError}</div>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3"><RequestMetric icon={Clock3} label="Pending" value={metrics.pending} attention={metrics.pending>0} onClick={()=>setStatus("pending")}/><RequestMetric icon={Truck} label="Ordered" value={metrics.ordered} attention={metrics.ordered>0} onClick={()=>setStatus("ordered")}/><RequestMetric icon={CheckCircle2} label="Received" value={metrics.received} onClick={()=>setStatus("received")}/><RequestMetric icon={XCircle} label="Cancelled" value={metrics.cancelled} onClick={()=>setStatus("cancelled")}/></div>
    <div className="flex flex-col sm:flex-row gap-3"><div className="relative flex-1"><Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" /><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search requests..." className="w-full min-h-11 pl-9 pr-3 py-2 rounded-lg border border-gray-300 bg-white dark:bg-slate-900 dark:border-slate-700" /></div><select value={status} onChange={e=>setStatus(e.target.value)} className="min-h-11 px-3 py-2 rounded-lg border border-gray-300 bg-white dark:bg-slate-900 dark:border-slate-700"><option value="active">Needs action (pending + ordered)</option><option value="all">All statuses</option><option value="pending">Pending</option><option value="ordered">Ordered</option><option value="received">Received</option><option value="cancelled">Cancelled</option></select></div>
    {loading ? <div className="py-6"><ListSkeleton rows={6} /></div> : <div className="space-y-3">{rows.map(r=>{
      const canEdit = r.status === "pending" && (isAdmin || owns(r));
      const canCancel = (isAdmin && ["pending","ordered"].includes(r.status)) || (!isAdmin && owns(r) && r.status === "pending");
      return <div key={r.id} className="rounded-xl border border-gray-200 bg-white dark:bg-slate-900 dark:border-slate-800 p-4 shadow-sm"><div className="flex items-start gap-3"><ShoppingCart className="w-5 h-5 mt-0.5 text-indigo-500 shrink-0"/><div className="flex-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-gray-900 dark:text-slate-100">{r.item_name}</h2><span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-slate-800 capitalize">{r.status}</span>{r.receipt_applied_at&&<span className="text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5"/>receipt applied</span>}</div><div className="text-xs text-gray-500 dark:text-slate-400 mt-1">{r.item_type} · qty {r.quantity_needed} · {names[r.equipment_id] || "No equipment"}</div>
      <div className="flex flex-wrap gap-2 mt-3">{canEdit&&<button type="button" onClick={()=>setDialog({mode:"edit",request:r})} className="min-h-11 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 flex items-center gap-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"><Pencil className="w-4 h-4"/>Edit</button>}{isAdmin&&r.status==="pending"&&<button type="button" onClick={()=>setDialog({mode:"order",request:r})} className="min-h-11 px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 flex items-center gap-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"><Truck className="w-4 h-4"/>Mark Ordered</button>}{isAdmin&&r.status==="ordered"&&<><button type="button" onClick={()=>setDialog({mode:"order",request:r})} className="min-h-11 px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 flex items-center gap-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"><Truck className="w-4 h-4"/>Order Details</button><button type="button" onClick={()=>setDialog({mode:"receive",request:r})} className="min-h-11 px-3 py-1.5 rounded-lg bg-emerald-600 text-white flex items-center gap-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"><PackageCheck className="w-4 h-4"/>Receive</button></>}{canCancel&&<button type="button" onClick={()=>setConfirmCancel(r)} disabled={busyId===r.id} className="min-h-11 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 dark:text-red-300 flex items-center gap-1.5 text-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900">{busyId===r.id?<Loader2 className="w-4 h-4 animate-spin"/>:<XCircle className="w-4 h-4"/>}Cancel</button>}</div>
      <div className="grid sm:grid-cols-3 gap-3 mt-3 text-sm"><Info label="Requested by" value={r.requested_by_person||r.requester_email||"—"}/><Info label="Brand / Part #" value={[r.manufacturer_brand,r.part_number].filter(Boolean).join(" · ")||"—"}/><Info label="Est. delivery" value={r.estimated_delivery_date||"—"}/></div>{r.justification&&<div className="mt-3 text-sm text-gray-600 dark:text-slate-300 whitespace-pre-wrap">{r.justification}</div>}{r.photo_urls?.length>0&&<div className="mt-3 grid grid-cols-3 sm:grid-cols-5 gap-2">{r.photo_urls.map((url,index)=><a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" className="aspect-square rounded-lg overflow-hidden bg-gray-100 dark:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"><img src={url} alt={`Request ${r.item_name} ${index+1}`} className="w-full h-full object-cover"/></a>)}</div>}{r.vendor_link&&<a href={r.vendor_link} target="_blank" rel="noreferrer" className="mt-3 min-h-11 px-2 rounded-lg inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900">Vendor link <ExternalLink className="w-3.5 h-3.5"/></a>}{r.received_at&&<div className="mt-3 text-xs text-gray-500">Received {r.quantity_received ?? "—"} {r.received_unit || ""} on {String(r.received_at).slice(0,10)} · inventory link {r.inventory_item_id || "unresolved historical item"}</div>}</div></div></div>})}{rows.length===0&&<div className="rounded-xl border border-gray-200 bg-white dark:bg-slate-900 dark:border-slate-800 py-12 text-center text-gray-500">No requests found.</div>}</div>}
  </div><FleetRequestDialog open={!!dialog} mode={dialog?.mode} request={dialog?.request} equipment={dialog?.mode === "create" ? activeEquipment : equipment} parts={parts} fluids={fluids} onClose={closeDialog} onSubmit={submitDialog}/><FleetConfirmDialog open={!!confirmCancel} title="Cancel Fleet request?" description={`Cancel the request for ${confirmCancel?.item_name || "this item"}? No inventory will be changed.`} confirmLabel="Cancel Request" tone="danger" busy={!!busyId} onCancel={()=>setConfirmCancel(null)} onConfirm={()=>cancelRequest(confirmCancel)}/></div>;
}
function Info({label,value}){return <div><div className="text-xs text-gray-400">{label}</div><div className="text-gray-800 dark:text-slate-200 mt-0.5">{value}</div></div>}
function RequestMetric({icon:Icon,label,value,attention=false,onClick}){return <button type="button" onClick={onClick} className={`min-h-11 text-left rounded-xl border p-3 transition hover:border-indigo-300 dark:hover:border-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${attention?"border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20":"border-gray-200 bg-white dark:border-slate-800 dark:bg-slate-900"}`}><div className="flex items-center justify-between gap-2"><div className="text-xs text-gray-400">{label}</div><Icon className="w-4 h-4 text-gray-400"/></div><div className={`text-2xl font-bold mt-1 ${attention?"text-amber-700 dark:text-amber-300":"text-gray-900 dark:text-slate-100"}`}>{value}</div></button>}