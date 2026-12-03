import { useEffect, useRef, useState } from "react";
import { staffEntities } from "@/components/staff/staffEntities";

const keyFor = (localityId, officeId) => JSON.stringify([localityId, officeId]);

function editablePlaceholder(section) {
  return section.status === "placeholder" && section.actual_amount == null &&
    !section.amount_source && !section.entered_at && !section.entered_by &&
    !section.paid_date && !section.permit_line_item_id && !section.invoiced_invoice_id && section.invoiced_amount == null;
}

export default function PermitOfficePicker({ sections, disabled, selected, onChange }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [locality, setLocality] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; }, []);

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
