import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { money } from "@/components/estimator/aioPricing";
import { useBuilderBridge } from "@/components/estimator/experience/builderBridge";
import { pricePermitFeeProject } from "../../../../base44/shared/permitFeeModel.mjs";
import PermitOfficePicker, { draftOfficeSelections } from "./PermitOfficePicker";

const statusLabels = {
  placeholder: "TBD", amount_entered: "Recorded", paid: "Paid", waived: "Waived", removed: "Removed",
  unavailable: "Could not verify linked fee",
};
const serviceFields = (project) => ({
  enabled: project.service_section?.enabled === true,
  mode: project.service_section?.mode === "per_office" ? "per_office" : "flat",
  rate: String(project.service_section?.rate ?? 0),
  taxable: project.service_section?.taxable === true,
});

async function invoke(action, estimateId, projectId, extra) {
  const { data } = await base44.functions.invoke("permitFeeAction", {
    action, session_token: getSessionToken(), estimate_id: estimateId, project_id: projectId, ...extra,
  });
  if (!data?.success) throw new Error(data?.error || "Could not load or save permit service.");
  return data;
}

const message = (error) => error?.response?.data?.error || error?.message || "Something went wrong.";

export default function PermitFeeEditor({ embeddedEstimateId, embeddedProjectId, onClose, onSaved }) {
  const [loaded, setLoaded] = useState(null);
  const [draft, setDraft] = useState(null);
  const [offices, setOffices] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attaching, setAttaching] = useState("");
  const [attachmentError, setAttachmentError] = useState("");
  const [retry, setRetry] = useState(0);
  const flight = useRef(null);
  const project = loaded?.project;
  const officeIds = (rows) => rows.map(({ locality_id, locality_office_id }) => ({ locality_id, locality_office_id }));
  const officesDirty = !!project && JSON.stringify(officeIds(offices)) !== JSON.stringify(officeIds(draftOfficeSelections(project.fee_sections)));
  const serviceDirty = !!project && JSON.stringify(draft) !== JSON.stringify(serviceFields(project));
  const dirty = serviceDirty || officesDirty;
  const canEdit = loaded?.can_edit_service === true;
  const needsAcceptance = canEdit && loaded?.price_needs_acceptance === true;
  const rate = Number(draft?.rate);
  const validRate = !!draft?.rate.trim() && Number.isFinite(rate) && rate >= 0 && Number.isSafeInteger(Math.round(rate * 100));
  const total = project && validRate && !officesDirty ? pricePermitFeeProject({
    ...project, service_section: { ...draft, rate },
  }).quoteCost : null;

  useEffect(() => {
    let active = true;
    setLoadError("");
    invoke("get_project", embeddedEstimateId, embeddedProjectId).then((next) => {
      if (!active) return;
      setLoaded(next);
      setDraft(serviceFields(next.project));
      setOffices(draftOfficeSelections(next.project.fee_sections));
    }).catch((error) => { if (active) setLoadError(message(error)); });
    return () => { active = false; };
  }, [embeddedEstimateId, embeddedProjectId, retry]);

  const attach = async (fee) => {
    if (attaching || !window.confirm("Link this fee for future permit-fee billing? The accepted quote will not change.")) return;
    setAttachmentError("");
    setAttaching(fee.id);
    try {
      await invoke("attach_work_order_fee", embeddedEstimateId, embeddedProjectId, { permit_line_item_id: fee.id });
      setRetry((n) => n + 1);
    } catch (error) {
      setAttachmentError(message(error));
    } finally {
      setAttaching("");
    }
  };

  const save = async () => {
    if (flight.current) return flight.current;
    if (!project) return false;
    if (!dirty && !needsAcceptance) return true;
    if (!canEdit || !validRate) {
      setSaveError("Enter a valid nonnegative service rate before saving.");
      return false;
    }
    setSaving(true);
    setSaveError("");
    const work = (async () => {
      let saved = false;
      try {
        let current = loaded;
        const version = () => ({
          expected_estimate_updated_date: loaded.estimate_updated_date,
          expected_project_updated_date: current.project.updated_date,
        });
        if (officesDirty) {
          await invoke("save_offices", embeddedEstimateId, embeddedProjectId, { ...version(), offices: officeIds(offices) });
          saved = true;
        }
        if (serviceDirty) {
          if (saved) current = await invoke("get_project", embeddedEstimateId, embeddedProjectId);
          await invoke("save_service", embeddedEstimateId, embeddedProjectId, {
            ...version(), service_section: { ...draft, rate },
          });
          saved = true;
        }
        if (saved) current = await invoke("get_project", embeddedEstimateId, embeddedProjectId);
        await invoke("accept_price", embeddedEstimateId, embeddedProjectId, version());
        saved = true;
        await onSaved?.();
        const latest = await invoke("get_project", embeddedEstimateId, embeddedProjectId);
        setLoaded(latest);
        setDraft(serviceFields(latest.project));
        setOffices(draftOfficeSelections(latest.project.fee_sections));
        return true;
      } catch (error) {
        setSaveError(saved ? `Some changes were saved. Reload saved settings before retrying: ${message(error)}` : message(error));
        if (saved) setLoaded({ ...loaded, can_edit_service: false });
        return false;
      } finally {
        flight.current = null;
        setSaving(false);
      }
    })();
    flight.current = work;
    return work;
  };

  useBuilderBridge({
    save, saving, saveError, total,
    totalLabel: "CCS permit service",
    lastSavedAt: dirty || needsAcceptance ? "" : project?.updated_date,
    back: () => {
      if (!saving && (!dirty || window.confirm("Discard unsaved permit setup changes?"))) onClose?.();
    },
  });

  if (loadError) return <div role="alert" className="p-4 text-sm text-red-700">
    {loadError} <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>Retry</button>
  </div>;
  if (!project || !draft) return <div role="status" className="p-4 text-sm text-slate-500">Loading permit fees...</div>;
  const set = (field, value) => setDraft((previous) => ({ ...previous, [field]: value }));
  const actuals = new Map((loaded.actuals || []).map((fee) => [fee.section_id, fee]));
  return (
    <div className="space-y-4 p-4 text-sm text-slate-800">
      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">Jurisdiction fees</h2>
        <p className="mt-1 text-slate-600">Jurisdiction fees are billed at actual cost. They are not part of the quote or its deposit calculation, but may appear as separate charges on the deposit invoice.</p>
        {project.fee_sections?.length ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {project.fee_sections.map((fee) => {
              const actual = actuals.get(fee.id);
              const status = actual?.status ?? fee.status;
              const amount = actual ? actual.amount : fee.actual_amount;
              return (
                <li key={fee.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{[fee.locality_name, fee.office_name, fee.permit_type].filter(Boolean).join(" / ") || "Permit office"}</span>
                  <span>{statusLabels[status] || "Unknown"}{["amount_entered", "paid"].includes(status) && typeof amount === "number" ? ` · ${money(amount)}` : ""}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-3 text-slate-500">No offices are linked to this project yet.</p>}
        {attachmentError && <p role="alert" className="mt-2 text-red-700">{attachmentError}</p>}
        {(loaded.reconciliation?.unmapped?.length > 0 || loaded.reconciliation?.incomplete) && (
          <aside className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <h3 className="font-semibold">Permit fees to reconcile</h3>
            {loaded.reconciliation.incomplete && <p>Could not check all Work Order permit lines. Review the Work Order before billing.</p>}
            {loaded.reconciliation.unmapped.length > 0 && <>
              <p>These Work Order fees are not mapped to this product and are not included in its permit-fee billing.</p>
              <ul className="mt-1 list-disc pl-5">
                {loaded.reconciliation.unmapped.map((fee) => (
                  <li key={fee.id}>
                    {fee.name || "Permit line"}: {fee.amount == null ? "Waived" : money(fee.amount)}
                    {fee.can_attach && <button type="button" disabled={!!attaching} onClick={() => attach(fee)}
                      className="ml-2 font-semibold underline disabled:opacity-50">
                      {attaching === fee.id ? "Linking..." : "Link fee"}
                    </button>}
                  </li>
                ))}
              </ul>
            </>}
          </aside>
        )}
        {canEdit && <PermitOfficePicker sections={project.fee_sections || []} selected={offices} onChange={setOffices} disabled={saving} siteAddress={project.site_address || ""} />}
        {officesDirty && <p className="mt-2 text-slate-600">Save to update TBD offices and recalculate any per-office service charge.</p>}
      </section>
      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">CCS permit service</h2>
        <p className="mt-1 text-slate-600">Optional charge for CCS handling. This is separate from what the jurisdiction charges.</p>
        {!canEdit && <p className="mt-2 text-slate-600">Service settings are read-only for this estimate.</p>}
        {needsAcceptance && <p className="mt-2 text-slate-600">Save to apply the saved service settings to the estimate.</p>}
        {saveError && <p role="alert" className="mt-2 text-red-700">{saveError}</p>}
        {saveError && <button type="button" className="mt-2 underline" onClick={() => {
          setSaveError("");
          setRetry((n) => n + 1);
        }}>Reload saved settings</button>}
        <fieldset disabled={!canEdit || saving} className="mt-3 space-y-3 disabled:opacity-70">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => set("enabled", event.target.checked)} /> Include CCS permit service
          </label>
          {draft.enabled && <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1">Charge method
              <select className="rounded border border-slate-300 p-2" value={draft.mode} onChange={(event) => set("mode", event.target.value)}>
                <option value="flat">Flat charge</option><option value="per_office">Per office</option>
              </select>
            </label>
            <label className="grid gap-1">Service rate ($)
              <input className="w-36 rounded border border-slate-300 p-2" type="number" min="0" step="0.01" value={draft.rate} onChange={(event) => set("rate", event.target.value)} />
            </label>
            <label className="flex items-center gap-2 pb-2">
              <input type="checkbox" checked={draft.taxable} onChange={(event) => set("taxable", event.target.checked)} /> Taxable service
            </label>
          </div>}
        </fieldset>
      </section>
    </div>
  );
}
