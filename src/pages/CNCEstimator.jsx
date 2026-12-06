import { useState, useEffect, useMemo, useRef } from "react";
import { withStandaloneBuilderRedirect } from "@/components/estimator/aio/StandaloneBuilderRedirect";
import { CNCProject, Settings } from "@/api/gatedEntities";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FieldLabel from "@/components/estimator/experience/FieldLabel";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, ArrowLeft, Plus, Trash2, Save, Router, ListChecks, Calculator, TrendingUp } from "lucide-react";
import { Tabs, TabsList, TabsContent } from "@/components/ui/tabs";
import { Link, useNavigate } from "react-router-dom";
import TabBadgeTrigger from "@/components/channelLetterInstall/TabBadgeTrigger";
import CustomerPricingTab from "@/components/markup/CustomerPricingTab";
import { categorizeCNCProject } from "@/components/markup/projectCategorizer";
import { calculateSavedCustomerPricing } from "@/components/markup/savedCustomerPricing";
import HoldDownAdvisor from "@/components/cnc/HoldDownAdvisor";
import { recordBuilderSave } from "@/components/estimator/builder/builderService";
import { loadAllEntityRows } from "@/lib/loadAllEntityRows";
import { preflightBuilderSourceMutation, updateBuilderSourceProject } from "@/components/estimator/builder/sourceProjectPersistence";
import { newBuilderItemId, seedBuilderItemIds } from "@/components/estimator/builder/itemIdentity";
import { ensureIdempotentEntityCreate, newCreationRequestKey } from "@/components/estimator/idempotentEntityCreate";
import ModuleActionBar from "@/components/estimator/moduleShared/ModuleActionBar";
import { useBuilderBridge } from "@/components/estimator/experience/builderBridge";
import { builderCostBreakdown } from "@/components/estimator/experience/builderCostBreakdown";
import JobDraftReview from "@/components/estimator/experience/ai/JobDraftReview";
import { canApplyCncDraft } from "@/components/estimator/experience/ai/adapters/cnc";
import { useEstimatorMode } from "@/components/estimator/experience/useEstimatorMode";
import ModuleTemplateDialog from "@/components/estimator/moduleShared/ModuleTemplateDialog";
import { saveModuleProjectCopy } from "@/components/estimator/moduleShared/moduleProjectActions";
import { staffEntities } from "@/components/staff/staffEntities";
import {
  calcCncPricing,
  cncDraftValue,
  cncSettingNumber,
  cncSettingRecorded,
  hasCncCostSnapshot,
  hasIssueFor,
} from "@/components/estimator/cnc/cncPricingAvailability";

const imperialSizes = ["1/16", "1/8", "3/16", "1/4", "3/8", "1/2", "5/8", "3/4", "7/8", "1", "1-1/4", "1-1/2", "2", "2-1/2", "3", "3-1/2", "4"];
const materials = ["Acrylic", "Wood", "MDF", "Plywood", "PVC", "HDPE", "Aluminum", "Corian"];
const MATERIAL_THICKNESS_PRESETS = {
  Acrylic: ["1/8", "1/4", "3/8", "1/2"],
  Wood: ["1/2", "3/4", "1", "1-1/2"],
  MDF: ["1/4", "1/2", "3/4", "1"],
  Plywood: ["1/4", "1/2", "3/4", "1"],
  PVC: ["1/4", "1/2", "3/4", "1"],
  HDPE: ["1/4", "1/2", "3/4", "1"],
  Aluminum: ["1/16", "1/8", "3/16", "1/4"],
  Corian: ["1/4", "1/2", "3/4"],
};

const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Pricing-availability display helpers. A non-finite live value is either the
// saved acknowledged snapshot (shown plainly) or genuinely unsaved
// ("Not saved") — never an invented $0. "—" marks a held derived field.
const moneyCell = (v) => hasCncCostSnapshot(v)
  ? `$${v.toFixed(2)}`
  : <span className="text-amber-700 font-medium">Not saved</span>;
const heldMoney = (v) => (Number.isFinite(v) ? `$${v.toFixed(2)}` : "—");
const heldNum = (v, digits = 1, suffix = "") => (Number.isFinite(v) ? `${v.toFixed(digits)}${suffix}` : "—");

export default withStandaloneBuilderRedirect(CNCEstimator, "cnc", "CNCProject");
function CNCEstimator({ embedded = false, embeddedProjectId = null, embeddedEstimateId = null, onClose, onSaved, jobDraft }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Embedded All-In-One context wins over standalone query parameters.
  const editId = embeddedProjectId || searchParams.get("edit") || searchParams.get("id");
  const estimateId = embeddedEstimateId || searchParams.get("estimateId");
  const [isEditing, setIsEditing] = useState(false);
  const [project, setProject] = useState({
    project_name: "",
    client_name: "",
    items: [],
    machine_rate_per_hour: 75,
    labor_rate: 45,
    setup_time_percentage: 20, // New field
    fixed_setup_hours: 0, // New field
    notes: ""
  });
  const [globalSettings, setGlobalSettings] = useState({});
  const [estimateContext, setEstimateContext] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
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
    loadPrerequisites();
     
  }, [editId, estimateId]);

  const loadPrerequisites = async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const [settingsData, existing, estimate] = await Promise.all([
        loadAllEntityRows({ entity: Settings, sort: "created_date", label: "Estimator Settings" }),
        editId ? CNCProject.get(editId) : Promise.resolve(null),
        estimateId ? staffEntities.AllInOneEstimate.get(estimateId) : Promise.resolve(null),
      ]);
      const settingsObj = {};
      (settingsData || []).forEach(s => { settingsObj[s.setting_name] = s.setting_value; });
      setGlobalSettings(settingsObj);
      setEstimateContext(estimate || null);

      // Strict settings seed: absent rows fall back to the documented module
      // defaults by design; a recorded-but-unusable value lands as null so the
      // project-field scan flags it instead of silently resurrecting a default
      // (remote `parseFloat(x) || dflt` laundered both "abc" and authored 0).
      const strictSeed = (key, dflt) => cncSettingRecorded(settingsObj, key)
        ? cncSettingNumber(settingsObj, key)
        : dflt;
      const sourceDefaults = {
        machine_rate_per_hour: strictSeed("cnc_machine_rate", 75),
        labor_rate: strictSeed("cnc_labor_rate", 45),
        setup_time_percentage: strictSeed("cnc_setup_time_percentage", 20),
        fixed_setup_hours: strictSeed("min_cnc_setup_hours", 0),
        notes: settingsObj.default_notes_template || "",
      };

      if (existing) {
        // CCS creates the section record before the embedded editor opens. Missing
        // CNC-specific values get the same Settings defaults as a source "new" estimate.
        setProject(prev => ({
          ...prev,
          ...sourceDefaults,
          ...existing,
          client_name: estimate?.client_name || existing.client_name || prev.client_name,
          customer_id: estimate?.customer_id || existing.customer_id,
          estimate_number: estimate?.estimate_number || existing.estimate_number,
          items: seedBuilderItemIds(existing.items || []),
          machine_rate_per_hour: existing.machine_rate_per_hour ?? sourceDefaults.machine_rate_per_hour,
          labor_rate: existing.labor_rate ?? sourceDefaults.labor_rate,
          setup_time_percentage: existing.setup_time_percentage ?? sourceDefaults.setup_time_percentage,
          fixed_setup_hours: existing.fixed_setup_hours ?? sourceDefaults.fixed_setup_hours,
        }));
        setIsEditing(true);
      } else {
        setProject(prev => ({
          ...prev,
          ...sourceDefaults,
          client_name: estimate?.client_name || prev.client_name,
          customer_id: estimate?.customer_id,
          estimate_number: estimate?.estimate_number,
        }));
      }
    } catch (error) {
      console.error('Error loading prerequisites:', error);
      setLoadError(error?.message || "CNC Builder prerequisites could not be verified.");
    }
    setIsLoading(false);
  };

  const addItem = () => {
    setTimeout(() => document.querySelector(`input[data-item-desc="${(project.items || []).length}"]`)?.focus(), 60);
    setProject(prev => ({
      ...prev,
      items: [...prev.items, {
        builder_item_id: newBuilderItemId("cnc-item"),
        item_type: "panel",
        description: "",
        material_type: "Wood",
        material_thickness: "3/4",
        quantity: 1,
        length: 0,
        width: 0,
        letter_height: 0,
        num_letters: 0,
        carve_area_sqin: 0,
        carve_depth: 0.125,
        cut_speed_ipm: 50,
        carve_speed_sqipm: 10,
        machine_time_hours: 0,
        setup_time_hours: 0,
        machine_cost: 0,
        labor_cost: 0,
        force_enhanced: false,
        cutter_diameter_in: 0,
        smallest_detail_in: 0,
        workholding_method: "",
        creates_loose_pieces: false,
      }]
    }));
  };

  const removeItem = (index) => {
    if (!window.confirm("Remove this item?")) return;
    setProject(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const updateItem = (index, field, value) => {
    setProject(prev => {
      const newItems = [...prev.items];
      let item = { ...newItems[index], [field]: value };

      // For lettering items, "Number of Letters" IS the quantity — keep qty=1
      // so the per-item math (which multiplies by quantity) doesn't double-count.
      if (field === 'item_type' && value === 'lettering') {
        item.quantity = 1;
      }
      if (item.item_type === 'lettering') {
        item.quantity = 1;
      }

      // Auto-set cut speed based on thickness for CNC. Strict: an absent
      // setting uses the documented 50 ipm default; a recorded-but-unusable
      // value lands null so the item scan flags it (remote silently wrote 50).
      if (field === 'material_thickness') {
        const speedSettingKey = `cnc_cut_speed_${value.replace('/', '_').replace('-', '_')}`;
        item.cut_speed_ipm = cncSettingRecorded(globalSettings, speedSettingKey)
          ? cncSettingNumber(globalSettings, speedSettingKey)
          : 50;
      }
      
      // Calculate cut length based on item type
      const letterPerimFactor = parseFloat(globalSettings.cnc_letter_perimeter_factor) || 3.5;
      
      let cutLength = 0;
      if (item.item_type === 'panel') {
        cutLength = (item.length + item.width) * 2;
      } else if (item.item_type === 'lettering') {
        cutLength = item.letter_height * letterPerimFactor * item.num_letters;
      }
      
      // Machine Time calculation
      const materialCutMultiplierKey = `${item.material_type.toLowerCase()}_cnc_cut_multiplier`;
      const cutMultiplier = parseFloat(globalSettings[materialCutMultiplierKey]) || 1.0;
      const cutTimeMinutes = cutLength > 0 && item.cut_speed_ipm > 0 
        ? (cutLength / item.cut_speed_ipm) * cutMultiplier : 0;
      
      const carveTimeMinutes = item.carve_area_sqin > 0 && item.carve_speed_sqipm > 0 
        ? item.carve_area_sqin / item.carve_speed_sqipm : 0;
      
      const machineTimeHours = ((cutTimeMinutes + carveTimeMinutes) * item.quantity) / 60;
      item.machine_time_hours = machineTimeHours;

      // Setup time calculation - use project's setup_time_percentage
      const setupTimePercentage = prev.setup_time_percentage; 
      const setupTimeHours = machineTimeHours * (setupTimePercentage / 100);
      item.setup_time_hours = setupTimeHours;

      // Costs
      item.machine_cost = machineTimeHours * prev.machine_rate_per_hour;
      item.labor_cost = setupTimeHours * prev.labor_rate;
      
      newItems[index] = { ...item };
      return { ...prev, items: newItems };
    });
  };

  // Pricing-availability: one strict derived pass shared by the banner, the
  // totals panel, the per-field diagnostics, the save guard, and the exports.
  // Totals re-derive from the CURRENT raw inputs every render — the remote
  // reprice-staleness defect (project-rate edits left stored item snapshots
  // stale) cannot persist stale totals as current.
  const priced = useMemo(() => calcCncPricing(project, globalSettings), [project, globalSettings]);
  const pricedItems = priced.items;
  const allIssues = priced.issues;
  // Any settings-side unavailability → stronger save message; any issue at
  // all blocks the save — unavailable pricing is never written as $0.
  const catalogBlocked = allIssues.some((i) => i.kind === "cnc_catalog");
  const pricingBlocked = allIssues.length > 0;
  const pricingUnavailable = priced.held;
  const itemIssues = (index) => allIssues.filter((i) => i.itemIndex === index);

  // calculateTotals keeps its remote shape ({ totalMachine, totalLabor,
  // totalSetupHours, dynamicLaborFromItems, fixedSetupCost, minLaborHours,
  // minimumDynamicLaborAdjustment }) but returns the derived pass — identical
  // values on the valid path; null fields when pricing is held (callers guard).
  const calculateTotals = () => priced.totals;

  // Ctrl+S / Cmd+S saves the section without leaving the editor.
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!isSaving) saveProject();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isSaving]);
  // Block accidental navigation while a save is in flight.
  useEffect(() => {
    if (!isSaving) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isSaving]);
  const saveProject = async () => {
    // Pricing-availability guard: a malformed or unavailable pricing input
    // must never be persisted as $0 or an inferred default. Block the write
    // (recordBuilderSave included) and point the user at the flagged values.
    if (pricingBlocked) {
      setSaveError(catalogBlocked
        ? "Save paused: a CNC Settings value is missing or unusable — update it in CNC Settings, then save."
        : "Save paused: fix the flagged pricing values before saving — unavailable pricing is never written as $0.");
      return false;
    }
    if (!embedded && (!project.project_name || !(estimateContext?.client_name || project.client_name))) {
      alert('Please fill in project name and client name');
      return false;
    }

    setIsSaving(true);
    setSaveError("");
    try {
      const totals = calculateTotals();
      const totalCost = totals.totalMachine + totals.totalLabor;
      const pricingProject = {
        ...project,
        // Persist the derived-fresh item costs so the acknowledged snapshot is
        // always current pricing (reprice-on-save; never a stale snapshot).
        items: pricedItems,
        client_name: estimateContext?.client_name || project.client_name,
        customer_id: estimateContext?.customer_id || project.customer_id,
        estimate_number: estimateContext?.estimate_number || project.estimate_number,
        total_machine_cost: totals.totalMachine,
        total_labor_cost: totals.totalLabor,
      };
      const customerPricing = await calculateSavedCustomerPricing({
        project: pricingProject,
        categorize: categorizeCNCProject,
        tierNumber: project.customer_pricing?.tier_number,
      });
      const finalProject = {
        ...pricingProject,
        customer_pricing: customerPricing || project.customer_pricing,
        total_cost: totalCost,
        status: 'calculated',
      };

      let saved;
      const activeProjectId = persistedProjectIdRef.current || editId || "";
      if (activeProjectId) {
        saved = await updateBuilderSourceProject({
          entity: CNCProject,
          sourceId: activeProjectId,
          expectedUpdatedAt: project.updated_date,
          data: finalProject,
          estimateId,
          label: "CNC project",
        });
      } else {
        await preflightBuilderSourceMutation({ estimateId });
        const signature = JSON.stringify(finalProject);
        if (createAttemptRef.current.signature !== signature) {
          createAttemptRef.current = {
            signature,
            key: newCreationRequestKey("cnc_project"),
          };
        }
        saved = await ensureIdempotentEntityCreate({
          entity: CNCProject,
          keyField: "creation_request_key",
          key: createAttemptRef.current.key,
          data: finalProject,
          label: "CNC project",
        });
        if (!saved?.id) throw new Error("CNC project create could not be verified.");
        persistedProjectIdRef.current = saved.id;
        setIsEditing(true);
      }
      const savedId = saved?.id || activeProjectId;

      if (estimateId && savedId) {
        const refreshed = await CNCProject.get(savedId).catch(() => ({ ...finalProject, id: savedId }));
        await recordBuilderSave({
          estimateId,
          line: { project_id: savedId, module_key: "cnc" },
          sourceProject: {
            ...refreshed,
            builder_calculation: {
              totals: {
                total_machine_cost: totals.totalMachine,
                total_labor_cost: totals.totalLabor,
                total_setup_hours: totals.totalSetupHours,
                dynamic_labor_from_items: totals.dynamicLaborFromItems,
                fixed_setup_cost: totals.fixedSetupCost,
                min_labor_hours: totals.minLaborHours,
                minimum_dynamic_labor_adjustment: totals.minimumDynamicLaborAdjustment,
                total_cost: totalCost,
              },
            },
          },
          liveTotal: totalCost,
        });
      }

      setProject((prev) => ({
        ...prev,
        ...finalProject,
        id: savedId || prev.id,
        updated_date: saved?.updated_date || prev.updated_date,
      }));
      onSaved?.();
      if (!embedded) navigate('/Estimator');
    } catch (error) {
      console.error('Error saving project:', error);
      setSaveError('Error saving project. Please try again.');
      alert('Error saving project. Please try again.');
      setIsSaving(false);
      return false;
    }
    setIsSaving(false);
    return true;
  };

  // #78 — clone the current save payload into a brand-new CNC project.
  const handleSaveAsCopy = async () => {
    if (pricingBlocked) {
      setSaveError("Save paused: fix the flagged pricing values before saving a copy — unavailable pricing is never written as $0.");
      return;
    }
    setIsSaving(true);
    setSaveError("");
    try {
      const totals = calculateTotals();
      const copy = await saveModuleProjectCopy({
        entity: CNCProject,
        payload: {
          ...project,
          items: pricedItems,
          client_name: estimateContext?.client_name || project.client_name,
          customer_id: estimateContext?.customer_id || project.customer_id,
          estimate_number: estimateContext?.estimate_number || project.estimate_number,
          total_machine_cost: totals.totalMachine,
          total_labor_cost: totals.totalLabor,
          total_cost: totals.totalMachine + totals.totalLabor,
          status: 'calculated',
        },
        attemptRef: copyAttemptRef,
        keyPrefix: "cnc_project_copy",
        baseName: project.project_name || "CNC",
        label: "CNC project copy",
      });
      if (embedded) onSaved?.();
      else navigate(`/CNCEstimator?edit=${copy.id}`);
    } catch (e) {
      console.error(e);
      alert("Save copy failed: " + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  // #79 — template payload = the editable setup a user would reuse.
  const buildCncTemplateData = (p) => ({
    items: p.items || [],
    machine_rate_per_hour: p.machine_rate_per_hour,
    labor_rate: p.labor_rate,
    setup_time_percentage: p.setup_time_percentage,
    fixed_setup_hours: p.fixed_setup_hours,
    notes: p.notes,
  });

  const downloadEstimate = () => {
    // Held pricing must not export as $0/junk — same gate as the save path.
    if (pricingBlocked) {
      setSaveError("Fix the flagged pricing values before downloading — unavailable pricing is never exported as $0.");
      return;
    }
    const { totalMachine, totalLabor } = calculateTotals();
    const totalCost = totalMachine + totalLabor;
    
    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <title>CNC Estimate - ${escHtml(project.project_name)}</title>
  <meta charset="UTF-8">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    
    * { margin: 0; padding: 0; box-sizing: border-box; }
    
    body { 
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      margin: 0;
      padding: 40px;
      color: #1e293b;
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      min-height: 100vh;
    }
    
    .container {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      border-radius: 20px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.3);
      overflow: hidden;
    }
    
    .header {
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: white;
      padding: 40px;
      text-align: center;
    }
    
    .header h1 {
      font-size: 32px;
      font-weight: 700;
      margin-bottom: 10px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    
    .header .subtitle {
      font-size: 16px;
      opacity: 0.95;
      font-weight: 500;
    }
    
    .project-info {
      padding: 30px 40px;
      background: #f8fafc;
      border-bottom: 3px solid #e2e8f0;
    }
    
    .project-info h2 {
      color: #475569;
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 15px;
      font-weight: 600;
    }
    
    .info-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }
    
    .info-item {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    
    .info-label {
      font-weight: 600;
      color: #64748b;
      font-size: 13px;
    }
    
    .info-value {
      color: #1e293b;
      font-size: 13px;
    }
    
    .content {
      padding: 40px;
    }
    
    .section-title {
      font-size: 20px;
      font-weight: 700;
      color: #1e293b;
      margin-bottom: 25px;
      padding-bottom: 10px;
      border-bottom: 3px solid #10b981;
      display: inline-block;
    }
    
    .item {
      background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
      border: 2px solid #e2e8f0;
      border-radius: 12px;
      padding: 25px;
      margin-bottom: 20px;
    }
    
    .item-header {
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      margin: -25px -25px 20px -25px;
      font-weight: 600;
      font-size: 16px;
    }
    
    .item-details {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
      margin-bottom: 15px;
    }
    
    .detail-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
    }
    
    .detail-label {
      font-weight: 600;
      color: #64748b;
      font-size: 13px;
    }
    
    .detail-value {
      color: #1e293b;
      font-weight: 500;
      font-size: 13px;
    }
    
    .item-costs {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 15px;
      margin-top: 20px;
      padding-top: 20px;
      border-top: 2px dashed #cbd5e1;
    }
    
    .cost-box {
      background: white;
      padding: 15px;
      border-radius: 8px;
      border: 2px solid #e2e8f0;
    }
    
    .cost-box.machine {
      border-color: #10b981;
      background: linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%);
    }
    
    .cost-box.labor {
      border-color: #3b82f6;
      background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%);
    }
    
    .cost-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #64748b;
      font-weight: 600;
      margin-bottom: 5px;
    }
    
    .cost-value {
      font-size: 20px;
      font-weight: 700;
      color: #1e293b;
    }
    
    .summary {
      background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
      border: 3px solid #e2e8f0;
      border-radius: 16px;
      padding: 30px;
      margin-top: 40px;
    }
    
    .summary-row {
      display: flex;
      justify-content: space-between;
      padding: 12px 0;
      border-bottom: 1px solid #e2e8f0;
    }
    
    .summary-row:last-child {
      border-bottom: none;
    }
    
    .summary-label {
      font-weight: 600;
      color: #475569;
      font-size: 15px;
    }
    
    .summary-value {
      font-weight: 700;
      color: #1e293b;
      font-size: 15px;
    }
    
    .summary-row.machine .summary-value { color: #10b981; }
    .summary-row.labor .summary-value { color: #3b82f6; }
    
    .total-row {
      margin-top: 20px;
      padding-top: 20px;
      border-top: 3px solid #10b981;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    
    .total-label {
      font-size: 24px;
      font-weight: 700;
      color: #1e293b;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    
    .total-value {
      font-size: 36px;
      font-weight: 800;
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    
    .notes {
      background: #fef3c7;
      border: 2px solid #fbbf24;
      border-radius: 12px;
      padding: 25px;
      margin-top: 30px;
    }
    
    .notes h3 {
      color: #92400e;
      font-size: 16px;
      font-weight: 700;
      margin-bottom: 15px;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    
    .notes p {
      color: #78350f;
      line-height: 1.6;
      font-size: 14px;
    }
    
    .footer {
      background: #1e293b;
      color: white;
      padding: 20px;
      text-align: center;
      font-size: 12px;
    }
    
    @media print {
      body { 
        background: white;
        padding: 0;
      }
      .container {
        box-shadow: none;
        border-radius: 0;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🔧 CNC Routing Estimate</h1>
      <div class="subtitle">Precision Machining Services</div>
    </div>
    
    <div class="project-info">
      <h2>Project Details</h2>
      <div class="info-grid">
        <div class="info-item">
          <span class="info-label">Project:</span>
          <span class="info-value">${escHtml(project.project_name)}</span>
        </div>
        <div class="info-item">
          <span class="info-label">Client:</span>
          <span class="info-value">${escHtml(project.client_name)}</span>
        </div>
        <div class="info-item">
          <span class="info-label">Date:</span>
          <span class="info-value">${new Date().toLocaleDateString()}</span>
        </div>
      </div>
    </div>
    
    <div class="content">
      <div class="section-title">Items Breakdown</div>
      
      ${pricedItems.map((item, i) => `
        <div class="item">
          <div class="item-header">
            Item ${i + 1}: ${escHtml(item.description || "CNC item")}
          </div>
          
          <div class="item-details">
            <div class="detail-row">
              <span class="detail-label">Material:</span>
              <span class="detail-value">${escHtml(item.material_type)}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Dimensions:</span>
              <span class="detail-value">${escHtml(item.length)}" × ${escHtml(item.width)}" × ${escHtml(item.material_thickness)}"</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Job Type:</span>
              <span class="detail-value">${escHtml(item.item_type)}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Quantity:</span>
              <span class="detail-value">${escHtml(item.quantity)}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Machine Time:</span>
              <span class="detail-value">${item.machine_time_hours.toFixed(2)} hrs</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Labor Time:</span>
              <span class="detail-value">${item.setup_time_hours.toFixed(2)} hrs</span>
            </div>
          </div>
          
          <div class="item-costs">
            <div class="cost-box machine">
              <div class="cost-label">Machine Cost</div>
              <div class="cost-value">$${item.machine_cost.toFixed(2)}</div>
            </div>
            <div class="cost-box labor">
              <div class="cost-label">Labor Cost</div>
              <div class="cost-value">$${item.labor_cost.toFixed(2)}</div>
            </div>
          </div>
        </div>
      `).join('')}
      
      <div class="summary">
        <div class="section-title" style="border-color: #10b981;">Cost Summary</div>
        
        <div class="summary-row machine">
          <span class="summary-label">Total Machine Cost:</span>
          <span class="summary-value">$${totalMachine.toFixed(2)}</span>
        </div>
        <div class="summary-row labor">
          <span class="summary-label">Total Labor Cost:</span>
          <span class="summary-value">$${totalLabor.toFixed(2)}</span>
        </div>
        
        <div class="total-row">
          <span class="total-label">Total Estimate</span>
          <span class="total-value">$${totalCost.toFixed(2)}</span>
        </div>
      </div>
      
      ${project.notes ? `
        <div class="notes">
          <h3>📝 Additional Notes</h3>
          <p>${escHtml(project.notes)}</p>
        </div>
      ` : ''}
    </div>
    
    <div class="footer">
      Generated by SignEstimate Pro - Professional Estimating Suite<br>
      © ${new Date().getFullYear()} All Rights Reserved
    </div>
  </div>
</body>
</html>
    `;
    
    const blob = new Blob([htmlContent], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.project_name.replace(/\s+/g, '_')}_CNC_Estimate.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const printEstimate = () => {
    // Held pricing must not export as $0/junk — same gate as the save path.
    if (pricingBlocked) {
      setSaveError("Fix the flagged pricing values before printing — unavailable pricing is never exported as $0.");
      return;
    }
    const { totalMachine, totalLabor } = calculateTotals();
    const totalCost = totalMachine + totalLabor;
    
    const printContent = `
      <html>
        <head>
          <title>CNC Estimate - ${escHtml(project.project_name)}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
            
            * { margin: 0; padding: 0; box-sizing: border-box; }
            
            body { 
              font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
              margin: 0;
              padding: 40px;
              color: #1e293b;
              background: linear-gradient(135deg, #10b981 0%, #059669 100%);
              min-height: 100vh;
            }
            
            .container {
              max-width: 900px;
              margin: 0 auto;
              background: white;
              border-radius: 20px;
              box-shadow: 0 20px 60px rgba(0,0,0,0.3);
              overflow: hidden;
            }
            
            .header {
              background: linear-gradient(135deg, #10b981 0%, #059669 100%);
              color: white;
              padding: 40px;
              text-align: center;
            }
            
            .header h1 {
              font-size: 32px;
              font-weight: 700;
              margin-bottom: 10px;
              text-transform: uppercase;
              letter-spacing: 2px;
            }
            
            .header .subtitle {
              font-size: 16px;
              opacity: 0.95;
              font-weight: 500;
            }
            
            .project-info {
              padding: 30px 40px;
              background: #f8fafc;
              border-bottom: 3px solid #e2e8f0;
            }
            
            .project-info h2 {
              color: #475569;
              font-size: 14px;
              text-transform: uppercase;
              letter-spacing: 1px;
              margin-bottom: 15px;
              font-weight: 600;
            }
            
            .info-grid {
              display: grid;
              grid-template-columns: repeat(2, 1fr);
              gap: 12px;
            }
            
            .info-item {
              display: flex;
              align-items: center;
              gap: 8px;
            }
            
            .info-label {
              font-weight: 600;
              color: #64748b;
              font-size: 13px;
            }
            
            .info-value {
              color: #1e293b;
              font-size: 13px;
            }
            
            .content {
              padding: 40px;
            }
            
            .section-title {
              font-size: 20px;
              font-weight: 700;
              color: #1e293b;
              margin-bottom: 25px;
              padding-bottom: 10px;
              border-bottom: 3px solid #10b981;
              display: inline-block;
            }
            
            .item {
              background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
              border: 2px solid #e2e8f0;
              border-radius: 12px;
              padding: 25px;
              margin-bottom: 20px;
            }
            
            .item-header {
              background: linear-gradient(135deg, #10b981 0%, #059669 100%);
              color: white;
              padding: 12px 20px;
              border-radius: 8px;
              margin: -25px -25px 20px -25px;
              font-weight: 600;
              font-size: 16px;
            }
            
            .item-details {
              display: grid;
              grid-template-columns: repeat(2, 1fr);
              gap: 12px;
              margin-bottom: 15px;
            }
            
            .detail-row {
              display: flex;
              justify-content: space-between;
              padding: 8px 0;
            }
            
            .detail-label {
              font-weight: 600;
              color: #64748b;
              font-size: 13px;
            }
            
            .detail-value {
              color: #1e293b;
              font-weight: 500;
              font-size: 13px;
            }
            
            .item-costs {
              display: grid;
              grid-template-columns: repeat(2, 1fr);
              gap: 15px;
              margin-top: 20px;
              padding-top: 20px;
              border-top: 2px dashed #cbd5e1;
            }
            
            .cost-box {
              background: white;
              padding: 15px;
              border-radius: 8px;
              border: 2px solid #e2e8f0;
            }
            
            .cost-box.machine {
              border-color: #10b981;
              background: linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%);
            }
            
            .cost-box.labor {
              border-color: #3b82f6;
              background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%);
            }
            
            .cost-label {
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              color: #64748b;
              font-weight: 600;
              margin-bottom: 5px;
            }
            
            .cost-value {
              font-size: 20px;
              font-weight: 700;
              color: #1e293b;
            }
            
            .summary {
              background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
              border: 3px solid #e2e8f0;
              border-radius: 16px;
              padding: 30px;
              margin-top: 40px;
            }
            
            .summary-row {
              display: flex;
              justify-content: space-between;
              padding: 12px 0;
              border-bottom: 1px solid #e2e8f0;
            }
            
            .summary-row:last-child {
              border-bottom: none;
            }
            
            .summary-label {
              font-weight: 600;
              color: #475569;
              font-size: 15px;
            }
            
            .summary-value {
              font-weight: 700;
              color: #1e293b;
              font-size: 15px;
            }
            
            .summary-row.machine .summary-value { color: #10b981; }
            .summary-row.labor .summary-value { color: #3b82f6; }
            
            .total-row {
              margin-top: 20px;
              padding-top: 20px;
              border-top: 3px solid #10b981;
              display: flex;
              justify-content: space-between;
              align-items: center;
            }
            
            .total-label {
              font-size: 24px;
              font-weight: 700;
              color: #1e293b;
              text-transform: uppercase;
              letter-spacing: 1px;
            }
            
            .total-value {
              font-size: 36px;
              font-weight: 800;
              background: linear-gradient(135deg, #10b981 0%, #059669 100%);
              -webkit-background-clip: text;
              -webkit-text-fill-color: transparent;
              background-clip: text;
            }
            
            .notes {
              background: #fef3c7;
              border: 2px solid #fbbf24;
              border-radius: 12px;
              padding: 25px;
              margin-top: 30px;
            }
            
            .notes h3 {
              color: #92400e;
              font-size: 16px;
              font-weight: 700;
              margin-bottom: 15px;
              text-transform: uppercase;
              letter-spacing: 1px;
            }
            
            .notes p {
              color: #78350f;
              line-height: 1.6;
              font-size: 14px;
            }
            
            .footer {
              background: #1e293b;
              color: white;
              padding: 20px;
              text-align: center;
              font-size: 12px;
            }
            
            @media print {
              body { 
                background: white;
                padding: 0;
              }
              .container {
                box-shadow: none;
                border-radius: 0;
              }
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>🔧 CNC Routing Estimate</h1>
              <div class="subtitle">Precision Machining Services</div>
            </div>
            
            <div class="project-info">
              <h2>Project Details</h2>
              <div class="info-grid">
                <div class="info-item">
                  <span class="info-label">Project:</span>
                  <span class="info-value">${escHtml(project.project_name)}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Client:</span>
                  <span class="info-value">${escHtml(project.client_name)}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Date:</span>
                  <span class="info-value">${new Date().toLocaleDateString()}</span>
                </div>
              </div>
            </div>
            
            <div class="content">
              <div class="section-title">Items Breakdown</div>
              
              ${pricedItems.map((item, i) => `
                <div class="item">
                  <div class="item-header">
                    Item ${i + 1}: ${escHtml(item.description || "CNC item")}
                  </div>
                  
                  <div class="item-details">
                    <div class="detail-row">
                      <span class="detail-label">Material:</span>
                      <span class="detail-value">${escHtml(item.material_type)}</span>
                    </div>
                    <div class="detail-row">
                      <span class="detail-label">Dimensions:</span>
                      <span class="detail-value">${escHtml(item.length)}" × ${escHtml(item.width)}" × ${escHtml(item.material_thickness)}"</span>
                    </div>
                    <div class="detail-row">
                      <span class="detail-label">Job Type:</span>
                      <span class="detail-value">${escHtml(item.item_type)}</span>
                    </div>
                    <div class="detail-row">
                      <span class="detail-label">Quantity:</span>
                      <span class="detail-value">${escHtml(item.quantity)}</span>
                    </div>
                    <div class="detail-row">
                      <span class="detail-label">Machine Time:</span>
                      <span class="detail-value">${item.machine_time_hours.toFixed(2)} hrs</span>
                    </div>
                    <div class="detail-row">
                      <span class="detail-label">Labor Time:</span>
                      <span class="detail-value">${item.setup_time_hours.toFixed(2)} hrs</span>
                    </div>
                  </div>
                  
                  <div class="item-costs">
                    <div class="cost-box machine">
                      <div class="cost-label">Machine Cost</div>
                      <div class="cost-value">$${item.machine_cost.toFixed(2)}</div>
                    </div>
                    <div class="cost-box labor">
                      <div class="cost-label">Labor Cost</div>
                      <div class="cost-value">$${item.labor_cost.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              `).join('')}
              
              <div class="summary">
                <div class="section-title" style="border-color: #10b981;">Cost Summary</div>
                
                <div class="summary-row machine">
                  <span class="summary-label">Total Machine Cost:</span>
                  <span class="summary-value">$${totalMachine.toFixed(2)}</span>
                </div>
                <div class="summary-row labor">
                  <span class="summary-label">Total Labor Cost:</span>
                  <span class="summary-value">$${totalLabor.toFixed(2)}</span>
                </div>
                
                <div class="total-row">
                  <span class="total-label">Total Estimate</span>
                  <span class="total-value">$${totalCost.toFixed(2)}</span>
                </div>
              </div>
              
              ${project.notes ? `
                <div class="notes">
                  <h3>📝 Additional Notes</h3>
                  <p>${escHtml(project.notes)}</p>
                </div>
              ` : ''}
            </div>
            
            <div class="footer">
              Generated by SignEstimate Pro - Professional Estimating Suite<br>
              © ${new Date().getFullYear()} All Rights Reserved
            </div>
          </div>
        </body>
      </html>
    `;
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.print();
  };


  const { totalMachine, totalLabor } = calculateTotals();
  // Under held pricing the derived totals are null; the acknowledged saved
  // snapshot (or "Not saved") is shown instead — never an invented $0.
  const totalCost = Number.isFinite(totalMachine) && Number.isFinite(totalLabor)
    ? totalMachine + totalLabor
    : null;

  // Embedded builder frame (X1-03): publishes save/status/menu actions to the
  // shared BuilderFrame header rendered by InlineProductEditor. Standalone
  // renders get bridged:false and every control below stays as before.
  const { bridged } = useBuilderBridge({
    save: saveProject,
    saving: isSaving,
    saveError,
    total: totalCost,
    costBreakdown: !pricingUnavailable && !allIssues.length ? builderCostBreakdown(totalCost, [
      { category: "machine", label: "Machine", amount: totalMachine },
      { category: "labor", label: "Labor", amount: totalLabor },
    ]) : null,
    totalLabel: "Builder cost",
    issueCount: allIssues.length,
    lastSavedAt: project?.updated_date || "",
    menu: [
      { id: "templates", label: "Templates…", onSelect: () => setTemplateMode("load") },
      { id: "save_template", label: "Save as template", onSelect: () => setTemplateMode("save") },
      { id: "download_html", label: "Download Estimate (HTML)", proOnly: true, onSelect: () => downloadEstimate() },
    ],
  });
  const { isPro } = useEstimatorMode();
  const jobDraftBlocked = isSaving || !canApplyCncDraft(project, editId);

  if (isLoading) return <div className="p-8">Loading...</div>;
  if (loadError) return (
    <div className="p-6 md:p-8 bg-slate-50 min-h-screen">
      <div className="max-w-2xl mx-auto rounded border border-red-200 bg-red-50 p-5 text-red-800">
        <div className="font-bold">CNC Builder unavailable</div>
        <div className="mt-1 text-sm">Required Settings, project data, or estimate context could not be verified. Hard-coded fallback rates were not used.</div>
        <div className="mt-2 text-xs break-words">{loadError}</div>
        <Button variant="outline" className="mt-4" onClick={() => embedded ? onClose?.() : navigate(estimateId ? `/EstimateDetail?id=${estimateId}` : "/Estimator")}><ArrowLeft className="w-4 h-4 mr-2" /> Back</Button>
      </div>
    </div>
  );

  return (
    <div className="p-6 md:p-8 bg-slate-50 min-h-screen">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          {embedded ? (
            !bridged && <Button variant="outline" size="icon" onClick={onClose} title="Back to products"><ArrowLeft className="w-4 h-4" /></Button>
          ) : (
            <Link to={estimateId ? `/EstimateDetail?id=${estimateId}` : "/Estimator"}><Button variant="outline" size="icon"><ArrowLeft className="w-4 h-4" /></Button></Link>
          )}
          <div>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-2">
              <Router className="w-6 h-6" />
              {isEditing ? "Edit" : "New"} CNC Estimate
            </h1>
            <p className="text-slate-600">Estimate costs for CNC routing and carving jobs</p>
          </div>
        </div>
        {jobDraft && (
          <div className="mb-4">
            <JobDraftReview draft={jobDraft} disabled={jobDraftBlocked}
              disabledMessage="Apply requires a loaded draft product with no CNC items."
              onApply={({ items }) => {
                if (jobDraftBlocked) return false;
                setProject((prev) => ({
                  ...prev,
                  items: items.map((item) => ({ ...item, builder_item_id: newBuilderItemId("cnc-item") })),
                }));
                setActiveTab("items");
              }} />
          </div>
        )}
        {/* Pricing-availability banner — visible on every state so a blocked
            save always shows why. */}
        {allIssues.length > 0 && (
          <div
            role="status"
            id="cnc-pricing-issues"
            className="mb-4 flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-300 rounded px-3 py-2"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
            <div className="min-w-0">
              <div className="font-semibold">
                Pricing unavailable — {allIssues.length} value{allIssues.length === 1 ? "" : "s"} need{allIssues.length === 1 ? "s" : ""} attention before this estimate can be priced or saved.
              </div>
              <ul className="mt-1 space-y-0.5 list-disc list-inside">
                {allIssues.slice(0, 5).map((it, i) => <li key={i}>{it.message}</li>)}
                {allIssues.length > 5 && <li>…and {allIssues.length - 5} more</li>}
              </ul>
            </div>
          </div>
        )}
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="sticky top-[64px] z-30 -mx-2 px-2 py-2 bg-slate-50/95 backdrop-blur-md border-b border-slate-200/60">
                <TabsList className="grid grid-cols-3 w-full bg-white shadow-md border border-slate-200 h-auto p-1 gap-1">
                  <TabBadgeTrigger value="items" icon={ListChecks} label="Items" amount={totalCost} count={project.items.length} color="green" />
                  <TabBadgeTrigger value="summary" icon={Calculator} label="Summary" amount={totalCost} color="green" />
                  <TabBadgeTrigger value="pricing" icon={TrendingUp} label="Customer Pricing" accent color="green" />
                </TabsList>
              </div>

              <TabsContent value="items" className="mt-4 space-y-6">
            <Card className="bg-white border-0 shadow-sm">
              <CardHeader><CardTitle>Job conditions</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel id="cnc.fixed_setup_hours" value={project.fixed_setup_hours ?? 0} defaultValue={0}>Fixed Setup Time (hours)</FieldLabel>
                    <Input type="number" min="0" value={project.fixed_setup_hours ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => setProject(p => ({...p, fixed_setup_hours: cncDraftValue(e.target.value)}))}
                      aria-invalid={hasIssueFor(allIssues, "fixed_setup_hours") || undefined}
                      aria-describedby={hasIssueFor(allIssues, "fixed_setup_hours") ? "cnc-pricing-issues" : undefined} />
                  </div>
                  <div>
                    <FieldLabel id="cnc.setup_time_percentage" value={project.setup_time_percentage ?? 20} defaultValue={20}>Setup Time Percentage (%)</FieldLabel>
                    <Input type="number" min="0" max="100" value={project.setup_time_percentage ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => setProject(p => ({...p, setup_time_percentage: cncDraftValue(e.target.value)}))}
                      aria-invalid={hasIssueFor(allIssues, "setup_time_percentage") || undefined}
                      aria-describedby={hasIssueFor(allIssues, "setup_time_percentage") ? "cnc-pricing-issues" : undefined} />
                    <p className="text-xs text-slate-500 mt-1">Percentage of machine time added as labor setup time per item.</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-white border-0 shadow-sm">
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>Project Items</CardTitle>
                  <Button onClick={addItem} size="sm"><Plus className="w-4 h-4 mr-2" />Add Item</Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {project.items.length === 0 && (
                  <div className="text-center py-8 text-slate-500">
                    <p>No items added yet. Click "Add Item" to get started.</p>
                  </div>
                )}
                {project.items.map((item, index) => {
                  // pricedItem = raw row + derived-fresh pricing (nulls when held).
                  const pricedItem = pricedItems[index] || item;
                  const rowIssues = itemIssues(index);
                  const rowIssuesId = `cnc-item-${index}-issues`;
                  const fieldFlag = (field) => hasIssueFor(allIssues, field, index) || undefined;
                  const fieldDesc = (field) => hasIssueFor(allIssues, field, index) ? rowIssuesId : undefined;
                  return (
                  <div key={index} className="p-6 border rounded-xl bg-slate-25">
                    <div className="flex justify-between items-start mb-4"><h4 className="font-medium">Item {index + 1}</h4><Button variant="ghost" size="icon" onClick={() => removeItem(index)} className="text-red-500"><Trash2 className="w-4 h-4" /></Button></div>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="md:col-span-3"><FieldLabel id="cnc.description">Description</FieldLabel><Input data-item-desc={index} value={item.description} onChange={(e) => updateItem(index, 'description', e.target.value)} /></div>
                      <div><FieldLabel id="cnc.item_type" value={item.item_type} defaultValue="panel">Job Type</FieldLabel><Select value={item.item_type} onValueChange={(v) => updateItem(index, 'item_type', v)}><SelectTrigger aria-invalid={fieldFlag("item_type")} aria-describedby={fieldDesc("item_type")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="panel">Panel Cut</SelectItem><SelectItem value="lettering">Lettering Cut</SelectItem><SelectItem value="3d_carving">3D Carving</SelectItem></SelectContent></Select></div>
                      <div><FieldLabel id="cnc.material_type" value={item.material_type}>Material Type</FieldLabel><Select value={item.material_type} onValueChange={(v) => updateItem(index, 'material_type', v)}><SelectTrigger aria-invalid={fieldFlag("material_type")} aria-describedby={fieldDesc("material_type")}><SelectValue /></SelectTrigger><SelectContent>{materials.map(mat => <SelectItem key={mat} value={mat}>{mat}</SelectItem>)}</SelectContent></Select></div>
                      <div><FieldLabel id="cnc.material_thickness" value={item.material_thickness}>Material Thickness</FieldLabel><Select value={item.material_thickness} onValueChange={(v) => updateItem(index, 'material_thickness', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{imperialSizes.map(size => <SelectItem key={size} value={size}>{size}"</SelectItem>)}</SelectContent></Select><div className="flex flex-wrap gap-1 mt-1">{(MATERIAL_THICKNESS_PRESETS[item.material_type] || ["1/4", "1/2", "3/4"]).map((t) => <button key={t} type="button" onClick={() => updateItem(index, 'material_thickness', t)} className={`px-1.5 h-[20px] rounded border text-[10px] ${item.material_thickness === t ? "border-red-400 bg-red-50 text-red-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}>{t}"</button>)}</div></div>
                      {/* Quantity field — only shown for panels & carvings. For lettering, "Number of Letters" IS the quantity. */}
                      {item.item_type !== 'lettering' && (
                        <div><FieldLabel id="cnc.quantity" value={item.quantity ?? 1} defaultValue={1}>Quantity</FieldLabel><Input type="number" min="1" value={item.quantity ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => updateItem(index, 'quantity', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("quantity")} aria-describedby={fieldDesc("quantity")} /></div>
                      )}
                      
                      {item.item_type === 'panel' && (<><div><FieldLabel id="cnc.length" value={item.length}>Length (in)</FieldLabel><Input type="number" min="0" value={item.length ?? ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'length', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("length")} aria-describedby={fieldDesc("length")} /></div><div><FieldLabel id="cnc.width" value={item.width}>Height (in)</FieldLabel><Input type="number" min="0" value={item.width ?? ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'width', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("width")} aria-describedby={fieldDesc("width")} /></div></>)}
                      
                      {item.item_type === 'lettering' && (<><div><FieldLabel id="cnc.letter_height" value={item.letter_height}>Letter Height (in)</FieldLabel><Input type="number" min="0" value={item.letter_height ?? ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'letter_height', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("letter_height")} aria-describedby={fieldDesc("letter_height")} /></div><div><FieldLabel id="cnc.num_letters" value={item.num_letters}>Number of Letters</FieldLabel><Input type="number" min="0" value={item.num_letters ?? ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'num_letters', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("num_letters")} aria-describedby={fieldDesc("num_letters")} /></div></>)}
                      
                      {item.item_type === '3d_carving' && (<><div><Label>Carve Area (in²)</Label><Input type="number" min="0" value={item.carve_area_sqin ?? ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'carve_area_sqin', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("carve_area_sqin")} aria-describedby={fieldDesc("carve_area_sqin")} /></div><div><Label>Carve Depth (in)</Label><Input type="number" min="0" step="0.125" value={item.carve_depth || ""} onFocus={(e) => e.target.select()} onChange={e => updateItem(index, 'carve_depth', parseFloat(e.target.value) || 0)} /></div></>)}
                    </div>
                    
                    <div className="mt-4 pt-4 border-t grid md:grid-cols-2 gap-4">
                      {item.item_type !== '3d_carving' && (<div><FieldLabel id="cnc.cut_speed_ipm" value={item.cut_speed_ipm ?? 50} defaultValue={50}>Cut Speed (in/min)</FieldLabel><Input type="number" min="0" value={item.cut_speed_ipm ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => updateItem(index, 'cut_speed_ipm', cncDraftValue(e.target.value))} placeholder="Auto-calculated" aria-invalid={fieldFlag("cut_speed_ipm")} aria-describedby={fieldDesc("cut_speed_ipm")} /><p className="text-xs text-slate-500 mt-1">Auto-set by thickness, can be overridden.</p></div>)}
                      {item.item_type === '3d_carving' && (<div><Label>Carve Speed (in²/min)</Label><Input type="number" min="0" value={item.carve_speed_sqipm ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => updateItem(index, 'carve_speed_sqipm', cncDraftValue(e.target.value))} aria-invalid={fieldFlag("carve_speed_sqipm")} aria-describedby={fieldDesc("carve_speed_sqipm")} /></div>)}
                    </div>
                    
                    <HoldDownAdvisor
                      item={item}
                      onUpdate={(field, value) => updateItem(index, field, value)}
                      letterPerimFactor={parseFloat(globalSettings.cnc_letter_perimeter_factor) || 3.5}
                    />

                    {/* Per-item diagnostics — a malformed value stays on the
                        row and is explained here, never dropped. */}
                    {rowIssues.length > 0 && (
                      <div role="status" id={rowIssuesId}
                        className="mt-3 flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                        <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                        <div className="space-y-0.5">
                          {rowIssues.map((it, i) => <div key={i}>{it.message}</div>)}
                        </div>
                      </div>
                    )}

                    <div className="mt-4 p-4 bg-white rounded-lg border">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                        <div><span className="text-slate-500">Machine Time:</span><p className="font-medium">{heldNum(pricedItem.machine_time_hours, 1, " hrs")}</p></div>
                        <div><span className="text-slate-500">Machine Cost:</span><p className="font-medium">{heldMoney(pricedItem.machine_cost)}</p></div>
                        <div><span className="text-slate-500">Setup Time:</span><p className="font-medium">{heldNum(pricedItem.setup_time_hours, 1, " hrs")}</p></div>
                        <div><span className="text-slate-500">Labor Cost:</span><p className="font-semibold">{heldMoney(pricedItem.labor_cost)}</p></div>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </CardContent>
            </Card>
              </TabsContent>

              <TabsContent value="summary" className="mt-4 space-y-6">
                <Card className="bg-white border-0 shadow-sm"><CardHeader><CardTitle>Notes</CardTitle></CardHeader><CardContent><Textarea value={project.notes} onChange={(e) => setProject(p => ({ ...p, notes: e.target.value }))} /></CardContent></Card>
                <Card className="bg-white border-0 shadow-sm">
                  <CardHeader><CardTitle>Estimate Breakdown</CardTitle></CardHeader>
                  <CardContent className="p-0">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-600 text-xs">
                        <tr>
                          <th className="text-left px-4 py-2 font-medium w-8">#</th>
                          <th className="text-left px-4 py-2 font-medium">Description</th>
                          <th className="text-left px-4 py-2 font-medium">Material</th>
                          <th className="text-right px-4 py-2 font-medium">Machine</th>
                          <th className="text-right px-4 py-2 font-medium">Labor</th>
                          <th className="text-right px-4 py-2 font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pricedItems.map((it, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="px-4 py-2 text-slate-500">{i + 1}</td>
                            <td className="px-4 py-2 font-medium">{it.description || `Item ${i + 1}`}</td>
                            <td className="px-4 py-2 text-xs text-slate-600">{it.material_type}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{heldMoney(it.machine_cost)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{heldMoney(it.labor_cost)}</td>
                            <td className="px-4 py-2 text-right tabular-nums font-semibold">{Number.isFinite(it.machine_cost) && Number.isFinite(it.labor_cost) ? `$${(it.machine_cost + it.labor_cost).toFixed(2)}` : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-sm">
                        {pricingUnavailable && (
                          <tr>
                            <td colSpan="6" className="px-4 py-1.5 text-[11px] text-amber-800">Saved amounts (not current pricing) — fix the flagged values to reprice.</td>
                          </tr>
                        )}
                        <tr>
                          <td colSpan="3" className="px-4 py-2 text-right font-medium">Totals</td>
                          <td className="px-4 py-2 text-right tabular-nums font-medium">{moneyCell(Number.isFinite(totalMachine) ? totalMachine : project.total_machine_cost)}</td>
                          <td className="px-4 py-2 text-right tabular-nums font-medium">{moneyCell(Number.isFinite(totalLabor) ? totalLabor : project.total_labor_cost)}</td>
                          <td className="px-4 py-2 text-right tabular-nums font-bold">{moneyCell(totalCost ?? project.total_cost)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="pricing" className="mt-4 space-y-6">
                <CustomerPricingTab
                  project={{ ...project, items: pricedItems, total_machine_cost: Number.isFinite(totalMachine) ? totalMachine : (project.total_machine_cost ?? null), total_labor_cost: Number.isFinite(totalLabor) ? totalLabor : (project.total_labor_cost ?? null) }}
                  categorize={categorizeCNCProject}
                  accentColor="green"
                  onTierChange={(tier) => setProject((prev) => ({
                    ...prev,
                    customer_pricing: { ...(prev.customer_pricing || {}), tier_number: tier },
                  }))}
                />
              </TabsContent>
            </Tabs>
          </div>
          <div className="space-y-6">
            {/* Embedded: the frame total replaces this card in Guided mode;
                Pro keeps the full cost summary. */}
            {(!bridged || isPro) && (
            <Card className="bg-white border-0 shadow-sm sticky top-8">
              <CardHeader><CardTitle>Cost Summary</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {pricingUnavailable && (
                  <p className="text-[11px] text-amber-800">Saved amounts (not current pricing) — fix the flagged values to reprice.</p>
                )}
                <div className="p-4 bg-green-50 rounded-lg">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-green-800">Total Machine Cost:</span>
                    <span className="font-bold text-lg text-green-900">{moneyCell(Number.isFinite(totalMachine) ? totalMachine : project.total_machine_cost)}</span>
                  </div>
                </div>
                <div className="p-4 bg-blue-50 rounded-lg">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-blue-800">Total Labor Cost:</span>
                    <span className="font-bold text-lg text-blue-900">{moneyCell(Number.isFinite(totalLabor) ? totalLabor : project.total_labor_cost)}</span>
                  </div>
                </div>
                <div className="mt-4 pt-4 border-t">
                  <p className="text-xs text-slate-500 text-center">Using the migrated SignEstimate Pro CNC rates and calculation settings.</p>
                </div>
              </CardContent>
            </Card>
            )}
            {project?.updated_date && (<div className="mt-1 text-[10px] text-gray-400">Last saved {new Date(project.updated_date).toLocaleString()}</div>)}
            {saveError && <div role="alert" className="px-3 py-2 text-[12px] text-red-700 bg-red-50 border border-red-200 rounded">{saveError}</div>}
            {/* Embedded + bridged: back/save/templates/download all live in the
                shared BuilderFrame header — the buttons below stay hidden. */}
            {!bridged && (
            <Button onClick={saveProject} disabled={isSaving || (!embedded && (!project.project_name || !(estimateContext?.client_name || project.client_name)))} className="w-full bg-green-600 hover:bg-green-700">{isSaving ? 'Saving...' : <><Save className="w-4 h-4 mr-2" />Save Estimate</>}</Button>
            )}
            {!bridged && (
            <div className="flex flex-wrap gap-2">
              <ModuleActionBar
                onTemplates={() => setTemplateMode("load")}
                onSaveAsTemplate={() => setTemplateMode("save")}
                onSaveAsCopy={embedded ? undefined : handleSaveAsCopy}
                estimateId={embedded ? undefined : estimateId}
                saving={isSaving}
              />
            </div>
            )}
            {!bridged && (
            <Button onClick={downloadEstimate} variant="outline" className="w-full">Download Estimate (HTML)</Button>
            )}
            {!embedded && <Button onClick={printEstimate} variant="outline" className="w-full">Print Estimate</Button>}
          </div>
        </div>
      </div>

      <ModuleTemplateDialog
        open={!!templateMode}
        mode={templateMode}
        onClose={() => setTemplateMode(null)}
        project={project}
        onApply={(data) => setProject((prev) => ({ ...prev, ...data }))}
        moduleKey="cnc"
        title="CNC"
        buildTemplateData={buildCncTemplateData}
        describeTemplate={(t) => `${(t.project_data?.items || []).length} items`}
      />
    </div>
  );
}