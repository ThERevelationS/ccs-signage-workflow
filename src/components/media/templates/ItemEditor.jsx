import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { holdsMedia } from "@/lib/checklistModel";
import Pick from "./Pick";
import RowTools from "./RowTools";
import { KIND_NAMES, KIND_OPTIONS, TASK_ASSIGN_OPTIONS } from "./templateWords";

const Toggle = ({ label, checked, onChange }) => <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"><Switch checked={checked} onCheckedChange={onChange} />{label}</label>;
const Field = ({ label, children }) => <label className="block text-sm"><span className="mb-1 block text-muted-foreground">{label}</span>{children}</label>;
const number = (text) => (text === "" ? null : Number(text));

// Typed one per line, and only tidied up when it's saved.
function Lines({ label, value, onChange }) {
  return <Field label={label}><Textarea rows={3} value={(value || []).join("\n")} onChange={(event) => onChange(event.target.value.split("\n"))} /></Field>;
}

function KindFields({ item, tags, set }) {
  const { kind } = item;
  if (["choice", "choices"].includes(kind)) return <Lines label="Answers to pick from, one per line" value={item.options} onChange={(options) => set({ options })} />;
  if (["whole", "decimal"].includes(kind)) {
    return (
      <div className="grid grid-cols-3 gap-2">
        <Field label="Lowest"><Input type="number" step="any" className="h-11" value={item.min ?? ""} onChange={(event) => set({ min: number(event.target.value) })} /></Field>
        <Field label="Highest"><Input type="number" step="any" className="h-11" value={item.max ?? ""} onChange={(event) => set({ max: number(event.target.value) })} /></Field>
        <Field label="Unit"><Input className="h-11" value={item.unit || ""} maxLength={20} onChange={(event) => set({ unit: event.target.value })} /></Field>
      </div>
    );
  }
  if (holdsMedia(item)) {
    const chosen = item.tags || [];
    return (
      <div className="space-y-2">
        <Field label="How many"><Input type="number" min={1} max={20} className="h-11 w-24" value={item.count ?? 1} onChange={(event) => set({ count: number(event.target.value) ?? 1 })} /></Field>
        <div role="group" aria-label="Tags put on these photos" className="flex flex-wrap gap-1.5">
          {tags.map((tag) => <button key={tag} type="button" aria-pressed={chosen.includes(tag)} onClick={() => set({ tags: chosen.includes(tag) ? chosen.filter((one) => one !== tag) : [...chosen, tag].slice(0, 5) })} className={cn("min-h-9 rounded-full border px-3 text-xs", chosen.includes(tag) ? "border-violet-600 bg-violet-600 text-white" : "hover:bg-accent")}>{tag}</button>)}
        </div>
        {kind !== "media" && <Toggle label="Has to be taken now, with the camera in this app" checked={item.fresh === true} onChange={(fresh) => set({ fresh })} />}
      </div>
    );
  }
  if (kind === "task") {
    const needs = item.needs || {};
    return (
      <div className="space-y-3">
        <Lines label="Steps, one per line (optional)" value={item.steps} onChange={(steps) => set({ steps })} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Who does it"><Pick label="Who does it" options={TASK_ASSIGN_OPTIONS} value={`${item.assign?.to || "nobody"}|${item.assign?.who || ""}`} onChange={(value) => { const [to, who] = value.split("|"); set({ assign: { to, who } }); }} /></Field>
          <Field label="Days until due"><Input type="number" min={0} className="h-11" value={item.due_days ?? ""} onChange={(event) => set({ due_days: number(event.target.value) })} /></Field>
          <Field label="Finished photos needed"><Input type="number" min={0} max={20} className="h-11" value={needs.photos ?? 0} onChange={(event) => set({ needs: { ...needs, photos: number(event.target.value) ?? 0 } })} /></Field>
        </div>
        <Toggle label="Also needs a photo from before the work" checked={needs.before === true} onChange={(before) => set({ needs: { ...needs, before } })} />
      </div>
    );
  }
  return null;
}

export default function ItemEditor({ item, problem, tags, onChange, onMove, onRemove }) {
  const [open, setOpen] = useState(!item.title);
  const set = (patch) => onChange({ ...item, ...patch });
  const name = item.title || KIND_NAMES[item.kind];
  return (
    <li className={cn("rounded-lg border bg-background", problem && "border-red-500")}>
      <div className="flex items-center gap-1 pl-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", !open && "-rotate-90")} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{KIND_NAMES[item.kind]}{item.required ? ", required" : ""}</span>
        </button>
        <RowTools name={name} onMove={onMove} onRemove={onRemove} />
      </div>
      {problem && <p role="alert" className="px-3 pb-2 text-sm text-red-700 dark:text-red-400">{problem}</p>}
      {open && (
        <div className="space-y-3 border-t p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_190px]">
            <Input className="h-11" value={item.title} maxLength={200} placeholder={item.kind === "note" ? "Heading (optional)" : "What to check, answer or photograph"} aria-label="Name" onChange={(event) => set({ title: event.target.value })} />
            <Pick label="Kind" options={KIND_OPTIONS} value={item.kind} onChange={(kind) => set({ kind, required: kind !== "note" && item.required !== false })} />
          </div>
          <Textarea rows={2} value={item.help || ""} maxLength={2000} placeholder={item.kind === "note" ? "The instructions" : "Help for the person filling it in (optional)"} aria-label="Help" onChange={(event) => set({ help: event.target.value })} />
          <KindFields item={item} tags={tags} set={set} />
          {item.kind !== "note" && (
            <div className="flex flex-wrap gap-x-6">
              <Toggle label="Required" checked={item.required === true} onChange={(required) => set({ required })} />
              {item.kind !== "task" && <Toggle label={'Allow "Doesn\'t apply"'} checked={item.na === true} onChange={(na) => set({ na })} />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}