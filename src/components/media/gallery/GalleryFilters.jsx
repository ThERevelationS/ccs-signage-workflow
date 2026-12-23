import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film, Layers, ListFilter, ShieldCheck, Tag, Users, X } from "lucide-react";
import { mediaCall } from "../mediaClient";
import DateMenu from "./DateMenu";
import FilterMenu from "./FilterMenu";
import { dateLabel, EVIDENCE, KINDS, STAGES } from "./galleryModel";

const MORE = [
  { value: "annotated", label: "Marked up only" },
  { value: "deleted", label: "Deleted photos" },
];
const EMPTY = [];

// People are only looked up once someone needs their names.
function usePeople(jobId, wanted) {
  const { data, isLoading } = useQuery({
    queryKey: ["media", "people", jobId || "all"],
    queryFn: () => mediaCall("people", jobId ? { work_order_id: jobId } : {}),
    enabled: wanted,
  });
  return { people: data?.people || EMPTY, isLoading };
}

export default function GalleryFilters({ jobId, tags, filters, onChange }) {
  const [asked, setAsked] = useState(false);
  const { people, isLoading } = usePeople(jobId, asked || Boolean(filters.people?.length));
  const set = (patch) => onChange({ ...filters, ...patch });
  const more = MORE.map((item) => item.value).filter((key) => filters[key]);
  return (
    <>
      <DateMenu from={filters.from} to={filters.to} onChange={set} />
      <FilterMenu
        icon={Users} label="People" loading={isLoading} empty="Nobody has added photos yet."
        options={people.map(({ email, name, count }) => ({ value: email, label: name, count }))}
        value={filters.people || EMPTY} onChange={(value) => set({ people: value })} onOpenChange={(open) => open && setAsked(true)}
      />
      <FilterMenu icon={Layers} label="Department" options={STAGES} value={filters.stages || EMPTY} onChange={(value) => set({ stages: value })} />
      <FilterMenu
        icon={Tag} label="Tags" empty="No tags are set up yet."
        options={tags.map((name) => ({ value: name, label: name }))} value={filters.tags || EMPTY} onChange={(value) => set({ tags: value })}
      />
      <FilterMenu icon={ShieldCheck} label="Evidence" options={EVIDENCE} value={filters.evidence || EMPTY} onChange={(value) => set({ evidence: value })} />
      {/* One kind at a time: picking the other one switches to it. */}
      <FilterMenu icon={Film} label="Type" options={KINDS} value={filters.kind ? [filters.kind] : EMPTY} onChange={(value) => set({ kind: value.find((kind) => kind !== filters.kind) || "" })} />
      <FilterMenu icon={ListFilter} label="More" options={MORE} value={more} onChange={(value) => set(Object.fromEntries(MORE.map((item) => [item.value, value.includes(item.value)])))} />
    </>
  );
}

function chipsFor(filters, people) {
  const chips = [];
  const list = (key, label) => (filters[key] || []).forEach((value) => chips.push({ key: `${key} ${value}`, label: label(value), drop: { [key]: filters[key].filter((known) => known !== value) } }));
  if (filters.q) chips.push({ key: "q", label: `"${filters.q}"`, drop: { q: "" } });
  if (dateLabel(filters)) chips.push({ key: "date", label: dateLabel(filters), drop: { from: "", to: "" } });
  list("people", (email) => people.find((person) => person.email === email)?.name || email);
  list("stages", (value) => STAGES.find((stage) => stage.value === value)?.label || value);
  list("tags", (value) => value);
  list("evidence", (value) => EVIDENCE.find((kind) => kind.value === value)?.label || value);
  if (filters.kind) chips.push({ key: "kind", label: KINDS.find((kind) => kind.value === filters.kind)?.label, drop: { kind: "" } });
  MORE.filter((item) => filters[item.value]).forEach((item) => chips.push({ key: item.value, label: item.label, drop: { [item.value]: false } }));
  return chips;
}

export function ActiveFilters({ jobId, filters, onChange }) {
  const { people } = usePeople(jobId, Boolean(filters.people?.length));
  const chips = chipsFor(filters, people);
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          aria-label={`Remove filter ${chip.label}`}
          onClick={() => onChange({ ...filters, ...chip.drop })}
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-violet-200 bg-violet-50 pl-3 pr-2 text-xs font-medium text-violet-800 hover:bg-violet-100 dark:border-violet-500/50 dark:bg-violet-950 dark:text-violet-200 dark:hover:bg-violet-900"
        >
          <span className="max-w-52 truncate">{chip.label}</span><X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
      <button type="button" onClick={() => onChange({})} className="min-h-8 rounded px-2 text-xs font-medium text-muted-foreground underline-offset-2 hover:underline">Reset filters</button>
    </div>
  );
}