import { AlertTriangle, Building2, CheckCircle2, FileText, Info, MapPin, Sparkles, Zap } from "lucide-react";
import { SCOPE_LABELS, SIGN_TYPE_MAP, unitAreaSqFt } from "./permitSigns";

const ROLE_LABELS = {
  sign_permit: "Sign permit", zoning: "Zoning", building: "Building",
  electrical: "Electrical", electrical_permit: "Electrical permit",
  electrical_inspection: "Electrical inspection", right_of_way: "Right-of-way",
  historic_review: "Historic review", planning: "Planning",
  transportation: "Transportation", other: "Other",
};

const typeLabel = (v) => String(v || "").replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
const sizeText = (u) => {
  const bits = [];
  if (u?.width_in && u?.height_in) bits.push(`${u.width_in}" × ${u.height_in}"`);
  const area = unitAreaSqFt(u);
  if (area != null) bits.push(`${area.toFixed(1)} sq ft`);
  return bits.join(" · ");
};

const Section = ({ icon: Icon, title, accent, children }) => (
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
    <div className={`flex items-center gap-2 border-b border-slate-100 px-3 py-1.5 ${accent}`}>
      <Icon className="h-3.5 w-3.5" />
      <span className="text-[11px] font-bold uppercase tracking-wide">{title}</span>
    </div>
    <div className="px-3 py-2 text-xs">{children}</div>
  </div>
);

const Notice = ({ tone, children }) => {
  const cls = tone === "warn"
    ? "border-amber-200 bg-amber-50 text-amber-900"
    : tone === "good" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-sky-200 bg-sky-50 text-sky-900";
  const Icon = tone === "warn" ? AlertTriangle : tone === "good" ? CheckCircle2 : Info;
  return (
    <p className={`flex items-start gap-1.5 rounded-lg border px-2 py-1.5 text-xs leading-snug ${cls}`}>
      <Icon className="mt-px h-3 w-3 shrink-0" />
      <span>{children}</span>
    </p>
  );
};

// Final-step summary: the site, the offices that will become permit lines, the
// signage the plan is built on, and every odd selection worth a second look.
export default function PermitSetupReview({
  address, addressSource, locality, offices = [], excludeElectrical, researchLead,
  electricalOfficeCount = 0, signs = [], plan, planSteps = [], planSaved, installDate,
}) {
  const units = [];
  for (const entry of signs) {
    for (const unit of entry?.units || []) units.push({ ...unit, type: entry.type });
  }
  const roles = new Set(offices.flatMap(o => o.roles || []));
  const unverified = offices.filter(o => !o.verified);
  const unsized = units.filter(u => !u.width_in && !u.height_in);
  const anyElectricalSign = units.some(u => u.electrical || u.illuminated || u.type === "emc");
  const gaps = Array.isArray(plan?.gaps) ? plan.gaps : [];

  return (
    <div className="space-y-2">
      <Section icon={MapPin} title="Job Site" accent="bg-slate-50 text-slate-600">
        <p className="font-semibold text-gray-900">{address || "—"}</p>
        {addressSource === "estimate" && <p className="mt-0.5 text-[11px] text-gray-500">Prefilled from the estimate's install site.</p>}
        {addressSource === "work_order" && <p className="mt-0.5 text-[11px] text-gray-500">From the work order.</p>}
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600">
          <span><span className="text-gray-400">Jurisdiction: </span>{locality?.name || "—"}{locality?.state ? `, ${locality.state}` : ""}</span>
          <span><span className="text-gray-400">Type: </span>{typeLabel(locality?.jurisdiction_type) || "—"}</span>
          <span><span className="text-gray-400">County: </span>{locality?.county_name || locality?.parent_county_name || "—"}</span>
          {installDate && <span><span className="text-gray-400">Install: </span>{installDate}</span>}
        </div>
      </Section>

      <Section icon={Building2} title={`Selected Offices — ${offices.length}`} accent="bg-purple-50 text-purple-700">
        {offices.length ? (
          <ul className="space-y-1">
            {offices.map((o, i) => (
              <li key={`${o.key || o.name}-${i}`} className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-gray-900">{o.name}</span>
                {(o.roles || []).map(r => (
                  <span key={r} className="rounded-full border border-purple-200 bg-purple-50 px-1.5 py-px text-[9px] font-semibold text-purple-700">
                    {ROLE_LABELS[r] || r}
                  </span>
                ))}
                {o.verified
                  ? <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  : <span className="text-[9px] font-semibold text-amber-700">unverified</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-gray-500">{researchLead ? "No confirmed offices selected. No permit lines will be created from this lead." : "No office list configured — one general line will be created."}</p>}
        {researchLead && (
          <Notice tone="warn">
            Plan only: <strong>{researchLead.name}</strong> is unverified. Confirm by phone before filing.
            {(researchLead.sources || []).map((url, i) => /^https?:\/\//i.test(url) && (
              <a key={url} href={url} target="_blank" rel="noreferrer" className="ml-2 underline">Source {i + 1}</a>
            ))}
          </Notice>
        )}
        {excludeElectrical && electricalOfficeCount > 0 && (
          <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber-800">
            <Zap className="h-3 w-3" /> {electricalOfficeCount} electrical office{electricalOfficeCount === 1 ? "" : "s"} excluded
          </p>
        )}
      </Section>

      <Section icon={Sparkles} title={`Signage In The Plan — ${units.length}`} accent="bg-sky-50 text-sky-700">
        {units.length ? (
          <ol className="space-y-0.5">
            {units.map((u, i) => (
              <li key={u.id || i} className="flex flex-wrap items-center gap-1.5">
                <span className="w-5 shrink-0 font-mono text-[11px] text-purple-500">#{i + 1}</span>
                <span className="font-medium text-gray-900">{SIGN_TYPE_MAP[u.type]?.label || u.type}</span>
                <span className="text-[11px] text-gray-500">{SCOPE_LABELS[u.scope] || "New sign"}</span>
                {sizeText(u) && <span className="text-[11px] text-gray-500">{sizeText(u)}</span>}
                {u.faces === 2 && <span className="text-[11px] text-gray-500">2 faces</span>}
                {u.illuminated && <span className="rounded-full bg-amber-100 px-1.5 py-px text-[9px] font-semibold text-amber-800">illuminated</span>}
                {u.electrical && <span className="rounded-full bg-amber-100 px-1.5 py-px text-[9px] font-semibold text-amber-800">electrical</span>}
                {!u.electrical && !u.illuminated && <span className="rounded-full bg-slate-100 px-1.5 py-px text-[9px] font-semibold text-slate-600">non-electrical</span>}
              </li>
            ))}
          </ol>
        ) : <p className="text-gray-500">No signs scanned — the plan will be built without sign detail.</p>}
      </Section>

      <Section icon={FileText} title="AI Plan" accent="bg-emerald-50 text-emerald-700">
        {plan && planSteps.length
          ? <p className="text-gray-700"><span className="font-semibold text-gray-900">{planSteps.length} step{planSteps.length === 1 ? "" : "s"}</span> across {new Set(planSteps.map(s => s.office).filter(Boolean)).size} office{new Set(planSteps.map(s => s.office).filter(Boolean)).size === 1 ? "" : "s"}{planSaved ? " · saved to workflow drafts" : " · not saved yet"}</p>
          : <p className="text-gray-500">Skipped — no AI workflow plan for this setup.</p>}
      </Section>

      {(offices.length > 0 || units.length > 0 || excludeElectrical || gaps.length > 0) && (
        <div className="space-y-1">
          <p className="px-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Notices</p>
          {excludeElectrical && (
            <Notice tone="warn">Electrical offices are excluded for this setup. Confirm the signs need no power, wiring, or LED retrofit.</Notice>
          )}
          {!excludeElectrical && electricalOfficeCount > 0 && (
            <Notice tone="info">Electrical offices are included — electrical permit and inspection lines will be created.</Notice>
          )}
          {units.length > 0 && !anyElectricalSign && (
            <Notice tone="good">None of the scanned signs look electrical — no electrical sign permit is expected.</Notice>
          )}
          {anyElectricalSign && (
            <Notice tone="warn">At least one sign is illuminated or electrical — confirm the electrical office is selected.</Notice>
          )}
          {roles.has("historic_review") && (
            <Notice tone="warn">Historic review office included — check district design rules before filing.</Notice>
          )}
          {roles.has("right_of_way") && (
            <Notice tone="warn">Right-of-way office included — confirm the sign is not in the public way.</Notice>
          )}
          {roles.has("transportation") && (
            <Notice tone="warn">Transportation / DOT office included — a state or county permit may also be required.</Notice>
          )}
          {unverified.length > 0 && (
            <Notice tone="warn">{unverified.length} selected office{unverified.length === 1 ? " is" : "s are"} unverified — confirm with the local authority.</Notice>
          )}
          {unsized.length > 0 && (
            <Notice tone="warn">{unsized.length} sign{unsized.length === 1 ? " has" : "s have"} no size — size and height rules can't be checked.</Notice>
          )}
          {gaps.map((g, i) => (
            <Notice key={i} tone="info">{g.description || g.reason || "Open question"}{g.description && g.reason ? ` — ${g.reason}` : ""}</Notice>
          ))}
          {!anyElectricalSign && units.length > 0 && (
            <Notice tone="good">No electrical sign work detected in the scanned signs.</Notice>
          )}
        </div>
      )}
    </div>
  );
}