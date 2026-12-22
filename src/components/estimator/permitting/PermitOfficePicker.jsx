import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { staffEntities } from "@/components/staff/staffEntities";
import { getSessionToken } from "@/components/auth/EmailGate";

const keyFor = (localityId, officeId) => JSON.stringify([localityId, officeId]);

function editablePlaceholder(section) {
  return section.status === "placeholder" && section.actual_amount == null &&
    !section.amount_source && !section.entered_at && !section.entered_by &&
    !section.paid_date && !section.permit_line_item_id && !section.invoiced_invoice_id && section.invoiced_amount == null;
}

// Same normalizer the Permitting module's picker uses — strips unit designators
// and trailing country so the resolver matches the staff-typed form.
const normalizeAddress = (raw) => {
  let a = String(raw || '').replace(/\s+/g, ' ').trim();
  a = a.replace(/\b(unit|suite|ste|apt|apartment|#)\s*[A-Za-z0-9-]+\b/ig, '');
  a = a.replace(/,\s*(USA|United States|US)\.?$/i, '');
  a = a.replace(/\b([0-9]{5})-[0-9]{4}\b/g, '$1');
  a = a.replace(/[ 	]+,/g, ',').replace(/,(?=\S)/g, ', ').replace(/,\s*,+/g, ',').replace(/\s+/g, ' ').trim().replace(/^,+|,+$/g, '');
  return a || String(raw || '').trim();
};

export default function PermitOfficePicker({ sections, disabled, selected, onChange, siteAddress = "" }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [locality, setLocality] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const [suggestState, setSuggestState] = useState("idle"); // idle | loading | matched | unmatched | failed
  const [suggestError, setSuggestError] = useState("");
  const suggestAttempted = useRef(false);
  useEffect(() => () => { request.current += 1; }, []);

  // X3-03 (§6.3): jurisdiction auto-suggested from the estimate site address —
  // read-only resolver use. Auto-fires once when nothing is selected yet (the
  // moment staff need it); the manual button stays available either way.
  async function suggestFromSiteAddress() {
    const address = String(siteAddress || "").trim();
    if (!address || suggestState === "loading") return;
    const attempt = ++request.current;
    setSuggestState("loading");
    setSuggestError("");
    setError("");
    try {
      let data = null;
      // Patient retry — the app shares one function budget, so transient 429s
      // and the resolver's own busy guard get a short grace before giving up.
      for (let round = 0; round < 12; round++) {
        if (request.current !== attempt) return;
        try {
          const res = await base44.functions.invoke("resolvePermittingAddressV3", {
            address: normalizeAddress(address), session_token: getSessionToken(),
          });
          data = res?.data;
        } catch (callError) {
          const retriable = /status code (429|5\d\d)/.test(String(callError?.message || ""));
          if (!retriable || round >= 2) throw callError;
          await new Promise((resolve) => setTimeout(resolve, 3000 + round * 1500));
          continue;
        }
        if (data?.success === false && Number(data?.retry_after_ms) > 0 && round < 11) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(Number(data.retry_after_ms) || 3000, 6000)));
          continue;
        }
        break;
      }
      if (request.current !== attempt) return;
      const suggested = data?.suggested_locality;
      if (suggested?.id) {
        setSuggestState("matched");
        await open(suggested.id);
      } else {
        setSuggestState("unmatched");
      }
    } catch {
      if (request.current === attempt) {
        setSuggestState("failed");
        setSuggestError("Could not resolve the site address. Search manually instead.");
      }
    }
  }

  const nothingSelected = !selected.length && !(sections || []).some((row) => row?.status !== "removed");
  useEffect(() => {
    if (suggestAttempted.current || disabled || !String(siteAddress || "").trim() || !nothingSelected) return;
    suggestAttempted.current = true;
    suggestFromSiteAddress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, siteAddress, nothingSelected]);

  async function search() {
    const text = query.trim();
    if (text.length < 2) return;
    const attempt = ++request.current;
    setBusy(true);
    setError("");
    setResults([]);
    setLocality(null);
    try {
      const literal = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rows = await staffEntities.PermitLocality.filter({ name: { $regex: literal, $options: "i" } }, {
        sort: "name", limit: 20, fields: ["id", "name", "state", "county_name"],
      });
      if (request.current === attempt) {
        setResults(rows);
        if (!rows.length) setError("No matching jurisdictions.");
      }
    } catch {
      if (request.current === attempt) setError("Could not search jurisdictions. Try again.");
    } finally {
      if (request.current === attempt) setBusy(false);
    }
  }

  async function open(id) {
    const attempt = ++request.current;
    setBusy(true);
    setError("");
    setLocality(null);
    try {
      const row = await staffEntities.PermitLocality.get(id);
      if (request.current === attempt) {
        if (!row || row.deleted === true) setError("That jurisdiction is no longer available.");
        else setLocality(row);
      }
    } catch {
      if (request.current === attempt) setError("Could not load the offices. Try again.");
    } finally {
      if (request.current === attempt) setBusy(false);
    }
  }

  const locked = new Set(sections.filter((row) => !editablePlaceholder(row))
    .map((row) => keyFor(row.locality_id, row.locality_office_id)));
  const selectedKeys = new Set(selected.map((row) => keyFor(row.locality_id, row.locality_office_id)));
  const offices = (locality?.offices || []).filter((office, _, all) =>
    office?.id && all.filter((other) => other?.id === office.id).length === 1);
  const toggle = (office, checked) => {
    const key = keyFor(locality.id, office.id);
    onChange(checked ? [...selected, {
      locality_id: locality.id, locality_office_id: office.id,
      locality_name: locality.name, office_name: office.name,
    }] : selected.filter((row) => keyFor(row.locality_id, row.locality_office_id) !== key));
  };

  return (
    <fieldset disabled={disabled || busy} className="mt-4 space-y-3 border-t border-slate-200 pt-4">
      <legend className="font-semibold">Select offices that charge a fee</legend>
      {String(siteAddress || "").trim() && (
        <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-600">Site address: <span className="font-medium text-slate-800">{siteAddress}</span></span>
            <button type="button" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold disabled:opacity-50"
              disabled={suggestState === "loading"} onClick={suggestFromSiteAddress}>
              {suggestState === "loading" ? "Looking up the site address..." : "Suggest jurisdiction from site address"}
            </button>
          </div>
          {suggestState === "matched" && <p className="mt-1 text-xs text-emerald-700">Jurisdiction suggested from the site address — pick the offices that charge a fee below.</p>}
          {suggestState === "unmatched" && <p className="mt-1 text-xs text-slate-600">No jurisdiction matched the site address automatically. Search manually instead.</p>}
          {suggestState === "failed" && <p role="alert" className="mt-1 text-xs text-red-700">{suggestError}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Jurisdiction name
          <input className="rounded border border-slate-300 p-2" value={query} maxLength={48}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); search(); } }} />
        </label>
        <button type="button" className="rounded border border-slate-300 px-3 py-2 disabled:opacity-50"
          disabled={query.trim().length < 2} onClick={search}>Search jurisdictions</button>
      </div>
      {busy && <p role="status">Loading jurisdiction catalog...</p>}
      {error && <p role="alert">{error}</p>}
      {results.length > 0 && <ul aria-label="Jurisdiction results" className="max-h-40 overflow-auto">
        {results.map((row) => <li key={row.id}>
          <button type="button" className="py-1 text-left underline" onClick={() => open(row.id)}>
            {[row.name, row.county_name && `${row.county_name} County`, row.state].filter(Boolean).join(", ")}
          </button>
        </li>)}
      </ul>}
      {locality && <div>
        <p className="font-semibold">{locality.name} offices</p>
        {!offices.length && <p>No selectable offices are on file.</p>}
        {offices.map((office) => {
          const key = keyFor(locality.id, office.id);
          const retained = locked.has(key);
          return <label key={key} className="flex items-center gap-2 py-1">
            <input type="checkbox" checked={retained ? sections.some((row) =>
              keyFor(row.locality_id, row.locality_office_id) === key && row.status !== "removed") : selectedKeys.has(key)}
              disabled={retained || (!selectedKeys.has(key) && selected.length >= 50)}
              onChange={(event) => toggle(office, event.target.checked)} />
            {office.name || "Permit office"}{retained ? " (locked)" : ""}
          </label>;
        })}
      </div>}
      {selected.length > 0 && <ul aria-label="Selected TBD offices" className="flex flex-wrap gap-2">
        {selected.map((row) => {
          const key = keyFor(row.locality_id, row.locality_office_id);
          return <li key={key}>
            <button type="button" className="rounded border border-slate-200 px-2 py-1"
              onClick={() => onChange(selected.filter((item) => keyFor(item.locality_id, item.locality_office_id) !== key))}>
              Remove {[row.office_name || row.locality_office_id, row.locality_name].filter(Boolean).join(" / ")}
            </button>
          </li>;
        })}
      </ul>}
    </fieldset>
  );
}

export function draftOfficeSelections(sections = []) {
  return sections.filter(editablePlaceholder).map(({ locality_id, locality_office_id, locality_name, office_name }) =>
    ({ locality_id, locality_office_id, locality_name, office_name }));
}
