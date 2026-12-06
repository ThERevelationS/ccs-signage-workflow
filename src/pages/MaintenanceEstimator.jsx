import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { withStandaloneBuilderRedirect } from "@/components/estimator/aio/StandaloneBuilderRedirect";
import { MaintenanceProject, MaintenanceActionRate, Settings } from "@/api/gatedEntities";
import { useSearchParams, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FieldLabel from "@/components/estimator/experience/FieldLabel";
import { FieldLabelText } from "@/components/estimator/experience/FieldLabel";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus, ArrowLeft, Wrench, ListChecks, HardHat, Calculator, MapPin, Package, ClipboardCheck, TrendingUp } from "lucide-react";
import ServiceItemRow from "@/components/signMaintenance/ServiceItemRow";
import EquipmentSelector from "@/components/channelLetterInstall/EquipmentSelector";
import LadderSelector from "@/components/channelLetterInstall/LadderSelector";
import PersonnelSelector from "@/components/channelLetterInstall/PersonnelSelector";
import TravelCostCard from "@/components/channelLetterInstall/TravelCostCard";
import AddressAutocomplete from "@/components/channelLetterInstall/AddressAutocomplete";
import { defaultMaterialsForItem, emptyServiceItem } from "@/components/signMaintenance/maintenanceCalculator";
import {
  calcMaintenanceProject, hasMaintenanceCostSnapshot, maintenanceDraftValue,
  hasIssueFor, maintenanceItemIssueList,
} from "@/components/signMaintenance/maintenancePricingAvailability";
import { loadMaintenanceMaterialRules } from "@/components/signMaintenance/maintenanceMaterialRules";
import { recordBuilderSave } from "@/components/estimator/builder/builderService";
import { loadAllEntityRows } from "@/lib/loadAllEntityRows";
import { preflightBuilderSourceMutation, updateBuilderSourceProject } from "@/components/estimator/builder/sourceProjectPersistence";
import { ensureIdempotentEntityCreate, newCreationRequestKey } from "@/components/estimator/idempotentEntityCreate";
import ModuleActionBar from "@/components/estimator/moduleShared/ModuleActionBar";
import { useBuilderBridge } from "@/components/estimator/experience/builderBridge";
import { builderCostBreakdown } from "@/components/estimator/experience/builderCostBreakdown";
import JobDraftReview from "@/components/estimator/experience/ai/JobDraftReview";
import { canApplyMaintenanceDraft } from "@/components/estimator/experience/ai/adapters/maintenance";
import { useEstimatorMode } from "@/components/estimator/experience/useEstimatorMode";
import ModuleTemplateDialog from "@/components/estimator/moduleShared/ModuleTemplateDialog";
import { saveModuleProjectCopy } from "@/components/estimator/moduleShared/moduleProjectActions";
import CustomerPricingTab from "@/components/markup/CustomerPricingTab";
import { categorizeMaintenanceProject } from "@/components/markup/projectCategorizer";
import { calculateSavedCustomerPricing } from "@/components/markup/savedCustomerPricing";
import { staffEntities } from "@/components/staff/staffEntities";

const fmt = (v) => `$${(parseFloat(v) || 0).toFixed(2)}`;
// Held money display: a real finite number formats, anything else shows
// "Not saved" — a live-unavailable total is never rendered as $0.00.
const moneyCell = (v) => hasMaintenanceCostSnapshot(v)
  ? <span className="tabular-nums">{fmt(v)}</span>
  : <span className="text-amber-700 font-medium">Not saved</span>;
// Current pricing wins; when it is held, fall back to the acknowledged
// saved snapshot (never fabricated).
const liveOrSaved = (live, saved) => hasMaintenanceCostSnapshot(live) ? live : saved;
const hoursCell = (v) => hasMaintenanceCostSnapshot(v) ? v.toFixed(1) : "—";

const blankProject = () => ({
  project_name: "",
  client_name: "",
  estimate_number: "",
  hyperlink: "",
  site_address: "",
  install_environment: "exterior",
  items: [],
  selected_equipment: [],
  personnel: [],
  travel_miles_round_trip: 0,
  total_travel_cost: 0,
  supplies_percent_of_materials: 10,
  extra_supplies_cost: 0,
  markup_percent: 0,
  notes: "",
});

export default withStandaloneBuilderRedirect(MaintenanceEstimator, "maintenance", "MaintenanceProject");
function MaintenanceEstimator({ embedded = false, embeddedProjectId = null, embeddedEstimateId = null, onClose, onSaved, jobDraft }) {
  const [searchParams] = useSearchParams();
  const editId = embeddedProjectId || searchParams.get("edit") || searchParams.get("id");
  const estimateId = embeddedEstimateId || searchParams.get("estimateId");
  const [isEditing, setIsEditing] = useState(false);

  const [project, setProject] = useState(blankProject());
  const [settings, setSettings] = useState({});
  const [inventory, setInventory] = useState([]);
  const [equipmentInventory, setEquipmentInventory] = useState([]);
  const [rates, setRates] = useState([]);
  const [estimateContext, setEstimateContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [activeTab, setActiveTab] = useState("items");
  const persistedProjectIdRef = useRef(editId || "");
  const createAttemptRef = useRef({ signature: "", key: "" });
  const copyAttemptRef = useRef({ signature: "", key: "" });
  const [templateMode, setTemplateMode] = useState(null);

  useEffect(() => {
    persistedProjectIdRef.current = editId || "";
    createAttemptRef.current = { signature: "", key: "" };
    copyAttemptRef.current = { signature: "", key: "" };
  }, [editId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [s, inv, equipInv, r, existing, estimate] = await Promise.all([
        loadAllEntityRows({ entity: Settings, sort: "created_date", label: "Estimator Settings" }),
        loadMaintenanceMaterialRules({ includeInactive: true }).then((data) => data.rules),
        loadAllEntityRows({ entity: staffEntities.ChannelLetterInstallEquipment, sort: "sort_order", label: "Maintenance equipment" }),
        loadAllEntityRows({ entity: MaintenanceActionRate, sort: "created_date", label: "Maintenance action rates" }),
        editId ? MaintenanceProject.get(editId) : Promise.resolve(null),
        estimateId ? staffEntities.AllInOneEstimate.get(estimateId) : Promise.resolve(null),
      ]);
      const sObj = {};
      (s || []).forEach(x => { sObj[x.setting_name] = x.setting_value; });
      setSettings(sObj);
      setInventory(inv || []);
      setEquipmentInventory((equipInv || [])
        .filter((row) => row.is_active !== false && row.show_in_sign_maintenance !== false)
        .map((row) => ({ ...row, _inventory_entity: "ChannelLetterInstallEquipment" })));

      setRates(r || []);
      setEstimateContext(estimate || null);

      if (existing) {
        setProject({
          ...blankProject(),
          ...existing,
          client_name: estimate?.client_name || existing.client_name,
          customer_id: estimate?.customer_id || existing.customer_id,
          estimate_number: estimate?.estimate_number || existing.estimate_number,
          site_address: existing.site_address?.trim() ? existing.site_address : (estimate?.site_address || ""),
          items: existing.items || [],
        });
        setIsEditing(true);
      } else {
        setProject(prev => ({
          ...prev,
          client_name: estimate?.client_name || prev.client_name,
          customer_id: estimate?.customer_id,
          estimate_number: estimate?.estimate_number || prev.estimate_number,
          site_address: estimate?.site_address || prev.site_address,
        }));
        setIsEditing(false);
      }
    } catch (e) {
      console.error("Load error:", e);
      setLoadError(e?.message || "Maintenance Builder prerequisites could not be verified.");
    } finally {
      setLoading(false);
    }
  }, [editId, estimateId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Priced recalc: scans every consumed input first, then runs the real
  // calculators. Held items/totals come back null — never $0.
  const priced = useMemo(() => {
    if (!settings || Object.keys(settings).length === 0) return null;
    return calcMaintenanceProject(project, { settings, rates, inventory, equipmentInventory });
  }, [project, settings, rates, inventory, equipmentInventory]);

  const recalculated = useMemo(() => {
    if (!priced) return project;
    return { ...project, items: priced.calc.items, ...priced.calc.totals };
  }, [project, priced]);

  const allIssues = priced?.issues || [];
  const catalogIssues = priced?.catalogIssues || [];
  const pricingBlocked = allIssues.length > 0;
  const pricingUnavailable = !!priced?.calc?.pricingUnavailable;
  const itemIssues = (index) => maintenanceItemIssueList(allIssues, index);

  const updateProject = (patch) => setProject(prev => ({ ...prev, ...patch }));

  const updateItem = (idx, updated) => {
    const next = [...project.items];
    next[idx] = updated;
    // When sign_type or actions change, re-pull defaults
    if (updated.sign_type !== project.items[idx]?.sign_type || JSON.stringify(updated.actions) !== JSON.stringify(project.items[idx]?.actions) || updated.size !== project.items[idx]?.size) {
      updated.materials = defaultMaterialsForItem(updated, inventory);
      next[idx] = updated;
    }
    setProject(prev => ({ ...prev, items: next }));
  };

  const addItem = () => {
    const it = emptyServiceItem();
    it.materials = defaultMaterialsForItem(it, inventory);
    setProject(prev => ({ ...prev, items: [...prev.items, it] }));
    setActiveTab("items");
  };

  const removeItem = (idx) => {
    if (!confirm("Remove this service item and all its materials?")) return;
    const next = [...project.items];
    next.splice(idx, 1);
    setProject(prev => ({ ...prev, items: next }));
  };

  const duplicateItem = (idx) => {
    const copy = JSON.parse(JSON.stringify(project.items[idx]));
    const next = [...project.items];
    next.splice(idx + 1, 0, copy);
    setProject(prev => ({ ...prev, items: next }));
  };

  // Ctrl+S / Cmd+S saves the section without leaving the editor.
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving) saveProject();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saving]);
  // Block accidental navigation while a save is in flight.
  useEffect(() => {
    if (!saving) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);
  const saveProject = async () => {
    if (!embedded && (!project.project_name || !(estimateContext?.client_name || project.client_name))) {
      alert("Please fill in Project Name and Client Name.");
      setActiveTab("items");
      return false;
    }
    // Pricing-availability gate: an estimate with unavailable pricing is never
    // persisted — missing rates/settings are not $0.
    if (pricingBlocked) {
      setSaveError(catalogIssues.length
        ? "Save paused: a Maintenance Settings or catalog value is missing or unusable — update it in Sign Maintenance Settings, then save."
        : "Save paused: fix the flagged pricing values before saving — unavailable pricing is never written as $0.");
      return false;
    }
    setSaveError("");
    setSaving(true);
    try {
      const pricingProject = {
        ...recalculated,
        client_name: estimateContext?.client_name || project.client_name,
        customer_id: estimateContext?.customer_id || project.customer_id,
        estimate_number: estimateContext?.estimate_number || project.estimate_number,
        site_address: project.site_address || estimateContext?.site_address || "",
      };
      const customerPricing = project.customer_pricing?.applied === true
        ? await calculateSavedCustomerPricing({
            project: pricingProject,
            categorize: categorizeMaintenanceProject,
            tierNumber: project.customer_pricing?.tier_number,
          })
        : project.customer_pricing;
      const dataToSave = {
        ...pricingProject,
        customer_pricing: customerPricing,
        status: "calculated",
      };
      let saved;
      const activeProjectId = persistedProjectIdRef.current || editId || "";
      if (activeProjectId) {
        saved = await updateBuilderSourceProject({
          entity: MaintenanceProject,
          sourceId: activeProjectId,
          expectedUpdatedAt: project.updated_date,
          data: dataToSave,
          estimateId,
          label: "Maintenance project",
        });
      } else {
        await preflightBuilderSourceMutation({ estimateId });
        const signature = JSON.stringify(dataToSave);
        if (createAttemptRef.current.signature !== signature) {
          createAttemptRef.current = {
            signature,
            key: newCreationRequestKey("maintenance_project"),
          };
        }
        saved = await ensureIdempotentEntityCreate({
          entity: MaintenanceProject,
          keyField: "creation_request_key",
          key: createAttemptRef.current.key,
          data: dataToSave,
          label: "Maintenance project",
        });
        if (!saved?.id) throw new Error("Maintenance project create could not be verified.");
        persistedProjectIdRef.current = saved.id;
        setIsEditing(true);
      }
      const savedId = saved?.id || activeProjectId;

      if (estimateId && savedId) {
        const refreshed = await MaintenanceProject.get(savedId).catch(() => ({ ...dataToSave, id: savedId }));
        await recordBuilderSave({
          estimateId,
          line: { project_id: savedId, module_key: "maintenance" },
          sourceProject: refreshed,
          liveTotal: recalculated.total_cost,
        });
      }

      setProject((prev) => ({
        ...prev,
        ...dataToSave,
        id: savedId || prev.id,
        updated_date: saved?.updated_date || prev.updated_date,
      }));
      onSaved?.();
      if (!embedded) alert(isEditing ? "Estimate updated." : "Estimate saved.");
      return true;
    } catch (e) {
      console.error(e);
      setSaveError("Save failed: " + e.message);
      alert("Save failed: " + e.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // #78 — clone the current save payload into a brand-new Maintenance project.
  const handleSaveAsCopy = async () => {
    if (pricingBlocked) {
      setSaveError("Save-as-copy paused: fix the flagged pricing values first — a copy is never written with unavailable pricing.");
      return;
    }
    setSaveError("");
    setSaving(true);
    try {
      const copy = await saveModuleProjectCopy({
        entity: MaintenanceProject,
        payload: {
          ...recalculated,
          client_name: estimateContext?.client_name || project.client_name,
          customer_id: estimateContext?.customer_id || project.customer_id,
          estimate_number: estimateContext?.estimate_number || project.estimate_number,
          site_address: project.site_address || estimateContext?.site_address || "",
          customer_pricing: project.customer_pricing,
          status: "calculated",
        },
        attemptRef: copyAttemptRef,
        keyPrefix: "maintenance_project_copy",
        baseName: project.project_name || "Maintenance",
        label: "Maintenance project copy",
      });
      if (embedded) onSaved?.();
      else window.location.href = `/MaintenanceEstimator?edit=${copy.id}`;
    } catch (e) {
      console.error(e);
      alert("Save copy failed: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  // #79 — template payload = the editable setup a user would reuse.
  const buildMaintenanceTemplateData = (p) => ({
    items: p.items || [],
    selected_equipment: p.selected_equipment || [],
    personnel: p.personnel || [],
    travel_miles_round_trip: p.travel_miles_round_trip,
    supplies_percent_of_materials: p.supplies_percent_of_materials,
    extra_supplies_cost: p.extra_supplies_cost,
    markup_percent: p.markup_percent,
    install_environment: p.install_environment,
    notes: p.notes,
  });

  // Embedded builder frame (X1-03): publishes save/status/menu actions to the
  // shared BuilderFrame header. Standalone renders get bridged:false.
  const { bridged } = useBuilderBridge({
    save: saveProject,
    saving,
    saveError,
    total: recalculated?.total_cost ?? null,
    costBreakdown: priced && !pricingBlocked && !pricingUnavailable ? builderCostBreakdown(recalculated.total_cost, [
      { category: "labor", label: "Service labor", amount: recalculated.labor_cost },
      { category: "materials", label: "Materials", amount: recalculated.total_materials_cost },
      { category: "supplies", label: "Supplies", amount: recalculated.total_supplies_cost },
      { category: "equipment", label: "Equipment", amount: recalculated.total_equipment_cost },
      { category: "personnel", label: "Personnel", amount: recalculated.total_personnel_cost },
      { category: "travel", label: "Travel", amount: recalculated.total_travel_cost },
      { category: "markup", label: "Builder markup", amount: recalculated.markup_amount },
    ]) : null,
    totalLabel: "Builder cost",
    issueCount: allIssues.length,
    lastSavedAt: project?.updated_date || "",
    menu: [
      { id: "templates", label: "Templates…", onSelect: () => setTemplateMode("load") },
      { id: "save_template", label: "Save as template", onSelect: () => setTemplateMode("save") },
    ],
  });
  const { isPro } = useEstimatorMode();
  const jobDraftBlocked = saving || !canApplyMaintenanceDraft(project, editId);

  if (loading) {
    return (
      <div className="p-6 md:p-8 bg-slate-50 min-h-screen flex items-center justify-center">
        <p className="text-slate-600">Loading…</p>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="p-6 md:p-8 bg-slate-50 min-h-screen">
        <div className="max-w-2xl mx-auto rounded border border-red-200 bg-red-50 p-5 text-red-800">
          <div className="font-bold">Maintenance Builder unavailable</div>
          <div className="mt-1 text-sm">Required Settings, maintenance material rules, equipment, labor rates, project data, or estimate context could not be verified. Fallback configuration was not used.</div>
          <div className="mt-2 text-xs break-words">{loadError}</div>
          <Button variant="outline" className="mt-4" onClick={() => embedded ? onClose?.() : (window.location.href = estimateId ? `/EstimateDetail?id=${estimateId}` : '/Estimator')}><ArrowLeft className="w-4 h-4 mr-2" /> Back</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 bg-slate-50 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-3">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <Wrench className="w-8 h-8 text-cyan-600" />
              {isEditing ? "Edit" : "New"} Sign Maintenance Estimate
            </h1>
            <p className="text-slate-600">Cleaning, repaints, LED retrofits, electrical, and more.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Link to="/MasterInventory">
              <Button variant="outline" className="bg-white"><Package className="w-4 h-4 mr-2" /> Master Inventory</Button>
            </Link>
            {!(embedded && bridged) && (
            <Button variant="outline" onClick={() => embedded ? onClose?.() : (window.location.href = estimateId ? `/EstimateDetail?id=${estimateId}` : '/Estimator')}>
              <ArrowLeft className="w-4 h-4 mr-2" /> {embedded ? 'Back to Products' : 'Back to Estimator'}
            </Button>
            )}
          </div>
        </div>

        {jobDraft && (
          <div className="mb-4">
            <JobDraftReview draft={jobDraft} disabled={jobDraftBlocked}
              disabledMessage="Apply requires a loaded draft product with no service items."
              onApply={({ install_environment, items }) => {
                if (jobDraftBlocked) return false;
                updateProject({ install_environment, items: items.map((item) => ({
                  ...item, materials: defaultMaterialsForItem(item, inventory),
                })) });
                setActiveTab("items");
              }} />
          </div>
        )}
        {pricingBlocked && (
          <div id="maintenance-pricing-issues" role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="font-semibold">Pricing unavailable — save is paused</div>
            <div className="mt-1 text-xs">
              This estimate has {allIssues.length} unavailable {allIssues.length === 1 ? "value" : "values"}.{" "}
              {allIssues.slice(0, 3).map((issue, i) => <div key={i} className="mt-0.5">• {issue.message}</div>)}
              {allIssues.length > 3 && <div className="mt-0.5">• …and {allIssues.length - 3} more</div>}
            </div>
            {catalogIssues.length > 0 && (
              <div className="mt-1 text-xs">
                Fix catalog or rate-matrix values in <Link to="/MaintenanceSettings" className="underline font-medium">Sign Maintenance Settings</Link>, then save.
              </div>
            )}
          </div>
        )}
        {saveError && (
          <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {saveError}
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="sticky top-[64px] z-30 -mx-2 px-2 py-2 bg-slate-50/95 backdrop-blur-md border-b border-slate-200/60">
                <TabsList className="grid w-full grid-cols-4 bg-white shadow-md border border-slate-200 h-auto p-1 gap-1">
                  <TabsTrigger value="items" className="py-2 text-xs">
                    <ListChecks className="w-3.5 h-3.5 mr-1" />Service Items
                    {recalculated.items?.length > 0 && <span className="ml-1 text-[10px] bg-slate-100 px-1.5 rounded-full">{recalculated.items.length}</span>}
                  </TabsTrigger>
                  <TabsTrigger value="labor" className="py-2 text-xs"><HardHat className="w-3.5 h-3.5 mr-1" />Labor</TabsTrigger>
                  <TabsTrigger value="summary" className="py-2 text-xs"><Calculator className="w-3.5 h-3.5 mr-1" />Summary</TabsTrigger>
                  <TabsTrigger value="pricing" className="py-2 text-xs"><TrendingUp className="w-3.5 h-3.5 mr-1" />Pricing</TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="items" className="mt-4 space-y-3">
                <Card className="bg-white border-0 shadow-sm">
                  <CardHeader className="pb-3"><CardTitle className="text-lg">Job conditions</CardTitle></CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <FieldLabel id="maintenance.service_interval_months" value={project.service_interval_months ?? 0} defaultValue={0}>Service interval</FieldLabel>
                      <Select value={String(project.service_interval_months ?? 0)} onValueChange={(v) => updateProject({ service_interval_months: Number(v) })}>
                        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">One-time service</SelectItem>
                          <SelectItem value="3">Repeat every 3 months</SelectItem>
                          <SelectItem value="6">Repeat every 6 months</SelectItem>
                          <SelectItem value="12">Repeat every 12 months</SelectItem>
                          <SelectItem value="24">Repeat every 24 months</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <FieldLabel id="maintenance.install_environment" className="text-sm font-semibold text-slate-900" value={project.install_environment || "exterior"} defaultValue="exterior">Service Environment</FieldLabel>
                      <p className="text-xs text-slate-500 mt-1 mb-2">Interior or exterior service call — drives some labor multipliers.</p>
                      <div className="grid grid-cols-2 gap-2 max-w-md">
                        {[
                          { value: "exterior", label: "Exterior", desc: "Outdoor signs, monuments, pylons", color: "blue" },
                          { value: "interior", label: "Interior", desc: "Lobby signs, indoor wall signs", color: "amber" },
                        ].map(opt => {
                          const active = (project.install_environment || "exterior") === opt.value;
                          const ring = opt.color === "blue"
                            ? (active ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300")
                            : (active ? "border-amber-500 bg-amber-50 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300");
                          return (
                            <button key={opt.value} type="button" onClick={() => updateProject({ install_environment: opt.value })}
                              className={`text-left p-3 rounded-lg border-2 transition-all ${ring}`}>
                              <div className="text-sm font-semibold text-slate-800">{opt.label}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-tight">{opt.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <Label className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-cyan-600" />
                        <FieldLabelText id="maintenance.site_address" value={project.site_address}>Site Address</FieldLabelText>
                        <span className="text-xs font-normal text-slate-500">(used for travel mileage)</span>
                      </Label>
                      <AddressAutocomplete value={project.site_address || ""} onChange={(v) => updateProject({ site_address: v })} placeholder="e.g., 123 Main St, Cincinnati, OH 45202" className="mt-1" />
                    </div>
                  </CardContent>
                </Card>

                <div className="flex items-center justify-end gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2 shadow-sm">
                  <Button onClick={addItem} size="sm" className="bg-cyan-600 hover:bg-cyan-700 text-white">
                    <Plus className="w-4 h-4 mr-1" /> Add Service Item
                  </Button>
                </div>

                {recalculated.items.length === 0 ? (
                  <Card className="border-2 border-dashed border-slate-300 bg-white/50">
                    <CardContent className="p-12 text-center text-slate-500">
                      <ClipboardCheck className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                      <p className="mb-3 font-medium">No service items yet</p>
                      <p className="text-xs mb-4">Add a sign that needs maintenance to get started.</p>
                      <Button onClick={addItem} className="bg-cyan-600 hover:bg-cyan-700 text-white">
                        <Plus className="w-4 h-4 mr-2" /> Add Service Item
                      </Button>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {recalculated.items.map((it, idx) => (
                      <ServiceItemRow
                        key={idx}
                        item={it}
                        index={idx}
                        settings={settings}
                        rates={rates}
                        materialRules={inventory}
                        onUpdate={updateItem}
                        onRemove={removeItem}
                        onDuplicate={duplicateItem}
                        issues={itemIssues(idx)}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* LABOR TAB */}
              <TabsContent value="labor" className="mt-4 space-y-3">
                <EquipmentSelector
                  selectedEquipment={recalculated.selected_equipment || []}
                  onChange={(next) => updateProject({ selected_equipment: next })}
                  equipmentInventory={equipmentInventory}
                  items={recalculated.items}
                  projectLaborHours={recalculated.labor_hours || 0}
                />
                <LadderSelector
                  selectedEquipment={recalculated.selected_equipment || []}
                  onChange={(next) => updateProject({ selected_equipment: next })}
                  equipmentInventory={equipmentInventory}
                  projectLaborHours={recalculated.labor_hours || 0}
                  crewSize={(recalculated.personnel || []).length}
                />
                <PersonnelSelector
                  personnel={recalculated.personnel || []}
                  onChange={(next) => updateProject({ personnel: next })}
                  projectLaborHours={recalculated.labor_hours || 0}
                  roleRates={{
                    "Crew Lead": parseFloat(settings.maintenance_crew_lead_rate) || 75,
                    "Installer": parseFloat(settings.maintenance_tech_rate) || 65,
                    "Helper":    parseFloat(settings.maintenance_helper_rate) || 35,
                  }}
                  items={recalculated.items}
                />
                <TravelCostCard
                  shopAddress={settings.maintenance_shop_address || settings.install_shop_address || ""}
                  siteAddress={project.site_address || ""}
                  selectedEquipment={recalculated.selected_equipment || []}
                  equipmentInventory={equipmentInventory}
                  personnel={recalculated.personnel || []}
                  settings={{
                    ...settings,
                    install_gasoline_price_per_gallon: settings.maintenance_gasoline_price_per_gallon ?? settings.install_gasoline_price_per_gallon,
                    install_diesel_price_per_gallon: settings.maintenance_diesel_price_per_gallon ?? settings.install_diesel_price_per_gallon,
                    install_travel_labor_rate: settings.maintenance_travel_labor_rate ?? settings.install_travel_labor_rate,
                    install_travel_avg_speed_mph: settings.maintenance_travel_avg_speed_mph ?? settings.install_travel_avg_speed_mph,
                    install_travel_overhead_per_mile: settings.maintenance_travel_overhead_per_mile ?? settings.install_travel_overhead_per_mile,
                    install_min_travel_charge: settings.maintenance_min_travel_charge ?? settings.install_min_travel_charge,
                  }}
                  travelMiles={project.travel_miles_round_trip || 0}
                  onMilesChange={(m) => updateProject({ travel_miles_round_trip: m })}
                  onTotalChange={(t) => {
                    if ((project.total_travel_cost || 0) !== t) updateProject({ total_travel_cost: t });
                  }}
                  autoTriggerKey={activeTab === "labor" ? "labor" : null}
                />
                {equipmentInventory.length === 0 && (
                  <Card className="bg-amber-50 border-amber-200">
                    <CardContent className="p-3 text-xs text-amber-900">
                      Your equipment inventory is empty.{" "}
                      <Link to="/MasterInventory" className="underline font-medium">
                        Add equipment in Master Inventory
                      </Link>{" "}
                      to enable selection.
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* SUMMARY TAB */}
              <TabsContent value="summary" className="mt-4 space-y-3">
                <Card className="bg-white border-0 shadow-sm">
                  <CardHeader className="pb-3"><CardTitle className="text-lg">Notes</CardTitle></CardHeader>
                  <CardContent><Textarea value={project.notes} onChange={(e) => updateProject({ notes: e.target.value })} placeholder="Service notes, customer history, special considerations…" className="h-32" /></CardContent>
                </Card>
                <Card className="bg-white border-0 shadow-sm">
                  <CardHeader className="pb-3"><CardTitle className="text-lg">Cost Breakdown</CardTitle></CardHeader>
                  <CardContent>
                    {pricingUnavailable && (
                      <div className="mb-3 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                        Saved amounts shown — current pricing unavailable (not $0).
                      </div>
                    )}
                    <div className="space-y-2 text-sm">
                      <Row label="Labor"             value={liveOrSaved(recalculated.labor_cost, project.labor_cost)} />
                      <Row label="Materials"         value={liveOrSaved(recalculated.total_materials_cost, project.total_materials_cost)} />
                      <Row label="Supplies"          value={liveOrSaved(recalculated.total_supplies_cost, project.total_supplies_cost)} />
                      <Row label="Equipment"         value={liveOrSaved(recalculated.total_equipment_cost, project.total_equipment_cost)} />
                      <Row label="Personnel"         value={liveOrSaved(recalculated.total_personnel_cost, project.total_personnel_cost)} />
                      <Row label="Travel"            value={liveOrSaved(recalculated.total_travel_cost, project.total_travel_cost)} />
                      <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between font-semibold">
                        <span>Subtotal</span><span className="tabular-nums">{moneyCell(liveOrSaved(recalculated.subtotal, project.subtotal))}</span>
                      </div>
                      <Row label={`Markup (${project.markup_percent || 0}%)`} value={liveOrSaved(recalculated.markup_amount, project.markup_amount)} />
                      <div className="border-t-2 border-slate-300 pt-2 mt-2 flex justify-between text-base font-bold text-cyan-700">
                        <span>Total</span><span className="tabular-nums">{moneyCell(liveOrSaved(recalculated.total_cost, project.total_cost))}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* CUSTOMER PRICING TAB */}
              <TabsContent value="pricing" className="mt-4 space-y-3">
                <CustomerPricingTab
                  project={recalculated}
                  categorize={categorizeMaintenanceProject}
                  accentColor="cyan"
                  onApplyTier={(tier) => updateProject({
                    customer_pricing: { ...(project.customer_pricing || {}), applied: true, tier_number: tier },
                  })}
                />
              </TabsContent>
            </Tabs>
          </div>

          {/* Sticky summary card — embedded: the frame total replaces it in
              Guided mode; Pro keeps it. */}
          <div className="space-y-3">
            {(!bridged || isPro) && (
            <Card className="bg-white border-0 shadow-md sticky top-24">
              <CardHeader className="pb-3"><CardTitle className="text-base">Estimate Summary</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {pricingUnavailable && (
                  <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-800">
                    Saved amounts (not current pricing)
                  </div>
                )}
                <Row label="Items" value={recalculated.items?.length || 0} isMoney={false} />
                <Row label="Labor hours" value={hoursCell(liveOrSaved(recalculated.labor_hours, project.labor_hours))} isMoney={false} />
                <Row label="Labor" value={liveOrSaved(recalculated.labor_cost, project.labor_cost)} />
                <Row label="Materials" value={liveOrSaved(recalculated.total_materials_cost, project.total_materials_cost)} />
                <Row label="Equipment" value={liveOrSaved(recalculated.total_equipment_cost, project.total_equipment_cost)} />
                <Row label="Travel" value={liveOrSaved(recalculated.total_travel_cost, project.total_travel_cost)} />
                <div className="border-t pt-2 mt-2">
                  <FieldLabel id="maintenance.markup_percent" className="text-xs" value={project.markup_percent ?? 0} defaultValue={0}>Markup %</FieldLabel>
                  <Input
                    type="number"
                    step="1"
                    value={project.markup_percent ?? ""}
                    onChange={(e) => updateProject({
                      markup_percent: maintenanceDraftValue(e.target.value),
                      customer_pricing: { ...(project.customer_pricing || {}), applied: false },
                    })}
                    className="h-8 text-sm tabular-nums"
                    aria-describedby={hasIssueFor(allIssues, "markup_percent") ? "maintenance-pricing-issues" : undefined}
                    aria-invalid={hasIssueFor(allIssues, "markup_percent") || undefined}
                  />
                </div>
                <div className="border-t-2 border-cyan-200 pt-2 mt-2 flex justify-between text-lg font-bold text-cyan-700">
                  <span>Total</span><span className="tabular-nums">{moneyCell(liveOrSaved(recalculated.total_cost, project.total_cost))}</span>
                </div>
                {project?.updated_date && (<div className="mt-1 text-[10px] text-gray-400">Last saved {new Date(project.updated_date).toLocaleString()}</div>)}
                {/* Embedded + bridged: save/templates live in the shared frame header. */}
                {!bridged && (
                <Button onClick={saveProject} disabled={saving} className="w-full bg-cyan-600 hover:bg-cyan-700 text-white mt-2">
                  {saving ? "Saving…" : (isEditing ? "Save Changes" : "Save Estimate")}
                </Button>
                )}
                {!bridged && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <ModuleActionBar
                    onTemplates={() => setTemplateMode("load")}
                    onSaveAsTemplate={() => setTemplateMode("save")}
                    onSaveAsCopy={embedded ? undefined : handleSaveAsCopy}
                    estimateId={embedded ? undefined : estimateId}
                    saving={saving}
                  />
                </div>
                )}
              </CardContent>
            </Card>
            )}
          </div>
        </div>
      </div>

      <ModuleTemplateDialog
        open={!!templateMode}
        mode={templateMode}
        onClose={() => setTemplateMode(null)}
        project={project}
        onApply={(data) => setProject((prev) => ({ ...prev, ...data }))}
        moduleKey="maintenance"
        title="Maintenance"
        buildTemplateData={buildMaintenanceTemplateData}
        describeTemplate={(t) => `${(t.project_data?.items || []).length} items`}
      />
    </div>
  );
}

function Row({ label, value, isMoney = true }) {
  const display = isMoney ? moneyCell(value) : String(value ?? 0);
  return (
    <div className="flex justify-between">
      <span className="text-slate-600">{label}</span>
      <span className="tabular-nums">{display}</span>
    </div>
  );
}