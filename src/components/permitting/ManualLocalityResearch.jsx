import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jurisdictionToPermitLocality } from "./jurisdictionPermitBridge";

const TYPES = ["municipality", "city", "village", "township", "county"];

function safeLink(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function advisoryOffices(data, target) {
  // The repository bridge builds placeholder offices when evidence is missing.
  // Pass only sourced, named findings and exclude any synthesized names.
  const roles = (data?.office_research?.roles || []).filter(row =>
    row.applicability === "potentially_applicable" && row.office_name && safeLink(row.official_source_url));
  if (!roles.length) return [];
  return jurisdictionToPermitLocality({
    name: target.name, state: target.state, type: target.type,
    office_research: { ...data.office_research, roles },
  }).offices.flatMap(office => {
    const evidence = roles.filter(row => row.office_name.trim().toLowerCase() === office.name.toLowerCase());
    const sources = [...new Set(evidence.map(row => safeLink(row.official_source_url)))].filter(Boolean);
    if (!sources.length) return [];
    return [{
      name: office.name, roles: office.authority_roles, phone: office.contact_phone || "",
      email: office.contact_email || "", sources, verified: false,
    }];
  });
}

export default function ManualLocalityResearch({ initialTarget, sessionToken, onUse }) {
  const [target, setTarget] = useState(initialTarget);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(null);
  useEffect(() => () => { pending.current = null; }, []);

  const change = (field, value) => {
    setTarget(prev => ({ ...prev, [field]: value }));
    setResult(null);
    setError("");
  };

  const research = async () => {
    if (pending.current || !sessionToken) return;
    const request = {};
    pending.current = request;
    setLoading(true);
    setResult(null);
    setError("");
    try {
      const { data } = await base44.functions.invoke("manualLocalityResearch", {
        action: "research", session_token: sessionToken, ...target,
      });
      if (pending.current !== request) return;
      if (!data?.success) throw new Error(data?.error || "Research could not be completed.");
      setResult({ ...data, candidates: advisoryOffices(data.data, target) });
    } catch (err) {
      if (pending.current === request) setError(err?.response?.data?.error || "Research could not be completed. Try again.");
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <section className="mt-2 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-label="Manual locality research">
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="space-y-1 text-xs font-medium">Place
          <Input value={target.name} disabled={loading} maxLength={100} onChange={e => change("name", e.target.value)} />
        </label>
        <label className="space-y-1 text-xs font-medium">County
          <Input value={target.county} disabled={loading} maxLength={100} onChange={e => change("county", e.target.value)} />
        </label>
        <label className="space-y-1 text-xs font-medium">State abbreviation
          <Input value={target.state} disabled={loading} maxLength={2} onChange={e => change("state", e.target.value.toUpperCase())} />
        </label>
        <label className="space-y-1 text-xs font-medium">Jurisdiction type
          <select value={target.type} disabled={loading} onChange={e => change("type", e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 capitalize">
            {TYPES.map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
      </div>
      <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={research}
        disabled={loading || !sessionToken || !target.name.trim() || !target.county.trim() || !/^[A-Z]{2}$/.test(target.state)}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {loading ? "Researching this place..." : result ? "Research again" : "Research this place"}
      </Button>
      {loading && <p role="status" className="text-xs text-slate-600">Searching for offices and official sources. This can take up to a minute.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {result && (
        <div className="space-y-2 text-sm">
          <p role="status" className={result.locality ? "text-emerald-800" : "text-amber-900"}>
            {result.locality ? "Deep verification queued. The fleet will check the evidence before offices can be applied." : result.queue_error}
          </p>
          <p className="rounded-md bg-amber-100 p-2 font-medium text-amber-950">
            Unverified research. Confirm by phone before filing. These leads can inform your plan, but cannot create permit lines.
          </p>
          {result.research_error && <p role="alert" className="text-red-700">{result.research_error}</p>}
          {!result.research_error && !result.candidates.length && <p>No sourced office candidates were found.</p>}
          {result.candidates.map(office => (
            <div key={office.name} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 bg-white p-2">
              <div className="min-w-0 space-y-1">
                <p className="font-semibold">{office.name}</p>
                <p className="text-xs text-slate-600">{office.roles.map(role => role.replaceAll("_", " ")).join(", ")}{office.phone ? ` | ${office.phone}` : ""}</p>
                <div className="flex flex-wrap gap-2">
                  {office.sources.map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="text-xs text-sky-800 underline">Source {i + 1}</a>
                  ))}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => onUse(result.locality, office, target)}>Use in permit plan</Button>
            </div>
          ))}
          {result.locality && <Button type="button" variant="ghost" size="sm" onClick={() => onUse(result.locality, null, target)}>Continue without a research lead</Button>}
        </div>
      )}
    </section>
  );
}
