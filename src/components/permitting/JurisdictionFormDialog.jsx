import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Plus, Trash2, Wand2, Upload, X, AlertTriangle } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { readUploadedFile } from "@/lib/staffAi";

const US_STATES = ["OH","KY","IN"]; // Restricted to Ohio, Kentucky, Indiana
const DOC_TYPES = ["sign_ordinance","permit_application","zoning_code","fee_schedule","checklist","other"];

export default function JurisdictionFormDialog({ open, onClose, jurisdiction, onSave, onDelete }) {
  const isEdit = !!jurisdiction?.id;
  const [form, setForm] = useState({
    name: "", state: "", type: "county", parent_county: null,
    website_url: "", permitting_url: "",
    notes: "", documents: [],
    contact_info: { department: "", phone: "", email: "", address: "" },
    auto_refresh: true
  });
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPDF, setUploadingPDF] = useState(false);
  const [analyzingPDF, setAnalyzingPDF] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState("");
  const [manualProtectionEdits, setManualProtectionEdits] = useState({
    website: false,
    permitting: false,
    requirements: false,
    documents: false,
  });

  useEffect(() => {
    if (jurisdiction) setForm(current => ({ ...current, ...jurisdiction }));
    else setForm({ name: "", state: "", type: "county", parent_county: null, website_url: "", permitting_url: "", notes: "", documents: [], contact_info: { department: "", phone: "", email: "", address: "" }, auto_refresh: true });
    setManualProtectionEdits({ website: false, permitting: false, requirements: false, documents: false });
    setFormError("");
    setConfirmDelete(false);
  }, [jurisdiction, open]);

  const markManualProtection = (group) => {
    setManualProtectionEdits(current => ({ ...current, [group]: true }));
  };

  const set = (field, val) => {
    setForm(f => ({ ...f, [field]: val }));
    if (field === "website_url") markManualProtection("website");
    else if (field === "permitting_url") markManualProtection("permitting");
    else if (field === "ai_summary" || field === "permit_requirements" || field === "sqft_width_height_rules" || field === "height_allowances" || field === "setback_rules" || field === "lighting_allowances") markManualProtection("requirements");
  };
  const setContact = (field, val) => {
    setForm(f => ({ ...f, contact_info: { ...(f.contact_info || {}), [field]: val } }));
    markManualProtection("requirements");
  };

  const addDocument = () => {
    markManualProtection("documents");
    setForm(f => ({
      ...f,
      documents: [...(f.documents || []), { id: Date.now().toString(), title: "", url: "", doc_type: "other", source: "manual" }]
    }));
  };

  const updateDoc = (id, field, val) => {
    markManualProtection("documents");
    setForm(f => ({ ...f, documents: f.documents.map(d => d.id === id ? { ...d, [field]: val } : d) }));
  };

  const removeDoc = (id) => {
    markManualProtection("documents");
    setForm(f => ({ ...f, documents: f.documents.filter(d => d.id !== id) }));
  };

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const supportedTypes = ['pdf', 'xlsx', 'xls', 'docx', 'doc', 'txt', 'csv'];
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!supportedTypes.includes(ext)) {
      setFormError(`Unsupported file type. Supported: ${supportedTypes.join(', ')}`);
      e.target.value = '';
      return;
    }

    setFormError("");
    setUploadingPDF(true);
    try {
      const uploadRes = await base44.integrations.Core.UploadFile({ file });
      const fileUrl = uploadRes.file_url || uploadRes.url;

      setAnalyzingPDF(true);
      const analysisRes = await readUploadedFile({
        file_url: fileUrl,
        json_schema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Document title or best descriptive name" },
            summary: { type: "string", description: "Summary of key sign permit requirements in this document" },
            content: { type: "string", description: "Full text content of the document" }
          }
        }
      });

      const analysis = analysisRes?.output || {};
      
      markManualProtection("documents");
      setForm(f => ({
        ...f,
        documents: [...(f.documents || []), {
          id: Date.now().toString(),
          title: analysis.title || file.name,
          url: fileUrl,
          file_url: fileUrl,
          doc_type: "other",
          source: "manual",
          extracted_text: analysis.content || analysis.summary || "",
          ai_summary: analysis.summary || "",
          last_fetched: new Date().toISOString()
        }]
      }));
    } catch (err) {
      console.error("Document upload/analysis error:", err);
      setFormError(err?.message || "The document could not be uploaded or analyzed. No document was added.");
    } finally {
      setUploadingPDF(false);
      setAnalyzingPDF(false);
      e.target.value = '';
    }
  };

  const aiGenerate = async () => {
    if (!form.name || !form.state) return;
    setAiLoading(true);
    try {
      // Call the jurisdiction research agent
      const result = await base44.functions.invoke('callJurisdictionAgent', {
        session_token: getSessionToken(),
        jurisdictionName: form.name,
        jurisdictionState: form.state,
        jurisdictionType: form.type,
        includeParentCounty: form.type !== 'county'
      });

      const data = result.data || result;
      const newDocs = (data.documents || []).map((d, i) => ({
        id: `ai_${Date.now()}_${i}`,
        title: d.title || "Untitled",
        url: d.url || "",
        doc_type: d.doc_type || "other",
        source: "ai_discovered",
        last_fetched: new Date().toISOString()
      }));

      // Add parent county documents if applicable
      const countyDocs = (data.parent_county?.documents || []).map((d, i) => ({
        id: `ai_county_${Date.now()}_${i}`,
        title: `[${data.parent_county.name}] ${d.title || "Untitled"}`,
        url: d.url || "",
        doc_type: d.doc_type || "other",
        source: "ai_discovered",
        last_fetched: new Date().toISOString()
      }));

      setForm(f => ({
        ...f,
        website_url: data.website_url || f.website_url,
        permitting_url: data.permitting_url || f.permitting_url,
        ai_summary: data.ai_summary || f.ai_summary,
        contact_info: data.contact_info || f.contact_info,
        permit_requirements: data.permit_requirements || f.permit_requirements,
        parent_county: data.parent_county || f.parent_county,
        sqft_width_height_rules: data.sqft_width_height_rules || f.sqft_width_height_rules,
        height_allowances: data.height_allowances || f.height_allowances,
        setback_rules: data.setback_rules || f.setback_rules,
        lighting_allowances: data.lighting_allowances || f.lighting_allowances,
        documents: [...(f.documents || []).filter(d => d.source === 'manual'), ...newDocs, ...countyDocs],
        last_updated: new Date().toISOString()
      }));
    } catch (e) {
      console.error("AI generation error:", e);
    }
    setAiLoading(false);
  };

  const handleSave = async () => {
    if (!form.name || !form.state) {
      setFormError("Name and State are required before this jurisdiction can be saved.");
      return;
    }

    setFormError("");
    setSaving(true);
    try {
      const savePayload = {
        ...form,
        _manual_website_url: !!(form._manual_website_url || manualProtectionEdits.website),
        _manual_permitting_url: !!(form._manual_permitting_url || manualProtectionEdits.permitting),
        _manual_requirements: !!(form._manual_requirements || manualProtectionEdits.requirements),
        _manual_documents: !!(form._manual_documents || manualProtectionEdits.documents),
      };

      // Jurisdiction identity is validated centrally by the persistence layer.
      // Parent County is part of the identity for non-county jurisdictions so
      // legitimate same-named municipalities in different counties can coexist.
      await onSave(savePayload);
    } catch (e) {
      console.error("Save error:", e);
      setFormError(e?.message || "The jurisdiction could not be saved safely.");
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit: ${jurisdiction.name}` : "Add Jurisdiction"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Basic Info */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Name *</label>
              <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Jefferson County" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">State *</label>
              <Select value={form.state} onValueChange={v => set("state", v)}>
                <SelectTrigger><SelectValue placeholder="State" /></SelectTrigger>
                <SelectContent>
                  {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">Type</label>
              <Select value={form.type} onValueChange={v => set("type", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["county","city","village","township","municipality"].map(t => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.type !== "county" && (
              <div className="col-span-2">
                <label className="text-xs font-medium text-gray-600 mb-1 block">County above this place <span className="font-normal text-gray-400">(fill in when names repeat)</span></label>
                <Input
                  value={form.parent_county?.name || ""}
                  onChange={e => setForm(f => ({
                    ...f,
                    parent_county: e.target.value
                      ? { ...(f.parent_county || {}), name: e.target.value }
                      : null,
                  }))}
                  placeholder="e.g. Clermont County"
                />
                <p className="mt-1 text-[10px] text-gray-500">Some states have towns or townships with the same name in different counties — this tells them apart.</p>
              </div>
            )}
          </div>

          {/* AI Generate Button */}
          <Button
            onClick={aiGenerate}
            disabled={aiLoading || !form.name || !form.state}
            className="w-full bg-purple-600 hover:bg-purple-700 gap-2"
          >
            {aiLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> AI looking it up...</> : <><Wand2 className="w-4 h-4" /> AI Fill-In — finds office info &amp; documents</>}
          </Button>

          {/* URLs */}
          <div className="space-y-2">
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">Official Website</label>
              <Input value={form.website_url || ""} onChange={e => set("website_url", e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">Official permit page</label>
              <Input value={form.permitting_url || ""} onChange={e => set("permitting_url", e.target.value)} placeholder="https://..." />
            </div>
          </div>

          {/* AI Summary */}
          {form.ai_summary && (
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">AI Summary</label>
              <Textarea value={form.ai_summary || ""} onChange={e => set("ai_summary", e.target.value)} rows={3} className="text-sm" />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-xs font-medium text-gray-600 mb-1 block">Notes</label>
            <Textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} placeholder="Notes for our team..." className="text-sm" />
          </div>

          {/* Contact Info */}
          <div>
            <label className="text-xs font-semibold text-gray-700 mb-2 block">Contact Information</label>
            <div className="grid grid-cols-2 gap-2">
              <Input value={form.contact_info?.department || ""} onChange={e => setContact("department", e.target.value)} placeholder="Department name" className="text-sm" />
              <Input value={form.contact_info?.phone || ""} onChange={e => setContact("phone", e.target.value)} placeholder="Phone" className="text-sm" />
              <Input value={form.contact_info?.email || ""} onChange={e => setContact("email", e.target.value)} placeholder="Email" className="text-sm" />
              <Input value={form.contact_info?.address || ""} onChange={e => setContact("address", e.target.value)} placeholder="Address" className="text-sm" />
            </div>
          </div>

          {/* Documents */}
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-semibold text-gray-800">Documents ({form.documents?.length || 0})</label>
              <div className="flex gap-1">
                <label className="cursor-pointer">
                  <input type="file" accept=".pdf,.xlsx,.xls,.docx,.doc,.txt,.csv" onChange={handleDocUpload} disabled={uploadingPDF || analyzingPDF} className="hidden" />
                  <Button size="sm" variant="outline" asChild className="h-7 text-xs gap-1 cursor-pointer">
                    <span>{uploadingPDF || analyzingPDF ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />} Upload Doc</span>
                  </Button>
                </label>
                <Button size="sm" variant="outline" onClick={addDocument} className="h-7 text-xs gap-1">
                  <Plus className="w-3 h-3" /> Add Manually
                </Button>
              </div>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto bg-white rounded-lg">
              {(form.documents || []).map(doc => (
                <div key={doc.id} className={`flex items-center gap-2 p-3 border-l-4 rounded-lg ${doc.source === 'ai_discovered' ? 'bg-purple-50 border-l-purple-400' : 'bg-amber-50 border-l-amber-400'}`}>
                  <div className="flex-1 space-y-1">
                    <Input value={doc.title} onChange={e => updateDoc(doc.id, "title", e.target.value)} placeholder="Document title" className="h-7 text-xs" />
                    <Input value={doc.url} onChange={e => updateDoc(doc.id, "url", e.target.value)} placeholder="URL" className="h-7 text-xs" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Select value={doc.doc_type} onValueChange={v => updateDoc(doc.id, "doc_type", v)}>
                      <SelectTrigger className="h-7 text-xs w-36"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DOC_TYPES.map(t => <SelectItem key={t} value={t} className="text-xs capitalize">{t.replace("_", " ")}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <span className={`text-[10px] text-center px-1 rounded font-medium ${doc.source === 'ai_discovered' ? 'bg-purple-200 text-purple-700' : 'bg-amber-200 text-amber-700'}`}>
                      {doc.source === 'ai_discovered' ? 'AI' : 'Manual'}
                    </span>
                  </div>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    onClick={() => setDeletingId(deletingId === doc.id ? null : doc.id)} 
                    className="h-7 w-7 flex-shrink-0"
                  >
                    {deletingId === doc.id ? <X className="w-3 h-3 text-gray-500" /> : <Trash2 className="w-3 h-3 text-red-400" />}
                  </Button>
                  {deletingId === doc.id && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={() => { removeDoc(doc.id); setDeletingId(null); }} 
                      className="h-6 text-xs bg-red-100 hover:bg-red-200 text-red-700 flex-shrink-0"
                    >
                      Confirm
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t space-y-2">
            {isEdit && onDelete && (
              confirmDelete ? (
                <div className="flex items-center gap-2 p-2 bg-red-50 border border-red-200 rounded-lg">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
                  <span className="text-xs text-red-700 flex-1">Delete <strong>{jurisdiction.name}</strong>? This cannot be undone.</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmDelete(false)}
                    className="h-7 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={async () => {
                      setDeleting(true);
                      try {
                        const deleted = await onDelete(jurisdiction.id);
                        if (deleted !== false) {
                          setConfirmDelete(false);
                          onClose();
                        }
                      } catch (error) {
                        console.error("Jurisdiction delete failed:", error);
                        setFormError(error?.message || "Jurisdiction could not be deleted safely.");
                      } finally {
                        setDeleting(false);
                      }
                    }}
                    disabled={deleting}
                    className="h-7 text-xs bg-red-600 hover:bg-red-700 text-white"
                  >
                    {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : "Delete"}
                  </Button>
                </div>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full text-red-600 border-red-200 hover:bg-red-50 gap-2"
                >
                  <Trash2 className="w-4 h-4" /> Delete Jurisdiction
                </Button>
              )
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button onClick={handleSave} disabled={saving || !form.name || !form.state} className="flex-1 bg-purple-600 hover:bg-purple-700">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : isEdit ? "Save Changes" : "Create Profile"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}