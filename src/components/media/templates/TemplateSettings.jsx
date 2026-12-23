import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { JOB_FACTS, JOB_STAGES } from "@/lib/checklistModel";
import Pick from "./Pick";
import { ASSIGN_OPTIONS, STAGE_NAMES } from "./templateWords";

const WHEN = [{ value: "never", label: "Only when someone adds it" }, { value: "stage", label: "When a job reaches a stage below" }, { value: "new", label: "When a job is created" }];
const FACT_WORDS = { true: "Yes", false: "No", yes: "Yes", no: "No", maybe: "Maybe", na: "Not applicable", inhouse: "In house", outsource: "Outsourced" };
const word = (value) => FACT_WORDS[value] || value.charAt(0).toUpperCase() + value.slice(1);
const Field = ({ label, children, problem }) => <div className="text-sm"><span className="mb-1 block font-medium">{label}</span>{children}{problem && <p role="alert" className="mt-1 text-red-700 dark:text-red-400">{problem}</p>}</div>;

// Everything about a template that isn't a question: what it's called, which
// jobs it is for, when it adds itself, and who fills it in.
export default function TemplateSettings({ draft, problems, onChange }) {
  const flipStage = (stage) => onChange({ stages: draft.stages.includes(stage) ? draft.stages.filter((one) => one !== stage) : [...draft.stages, stage] });
  const setFact = (field, value) => onChange({ auto_facts: [...draft.auto_facts.filter((fact) => fact.field !== field), ...(value === "any" ? [] : [{ field, value: value === "true" ? true : value === "false" ? false : value }])] });
  return (
    <div className="grid gap-4 rounded-xl border bg-background p-4 md:grid-cols-2">
      <Field label="Name" problem={problems.name}><Input aria-label="Name" className="h-11" value={draft.name} maxLength={120} placeholder="Site survey" onChange={(event) => onChange({ name: event.target.value })} /></Field>
      <Field label="Category"><Input aria-label="Category" className="h-11" list="template-categories" value={draft.category || ""} maxLength={40} onChange={(event) => onChange({ category: event.target.value })} /><datalist id="template-categories">{["Survey", "Permitting", "Production", "Fabrication", "Installation", "Service", "Closeout"].map((name) => <option key={name} value={name} />)}</datalist></Field>
      <div className="md:col-span-2"><Field label="What it's for"><Textarea aria-label="What it's for" rows={2} value={draft.description || ""} maxLength={1000} onChange={(event) => onChange({ description: event.target.value })} /></Field></div>
      <Field label="Who fills it in" problem={problems.assign}><Pick label="Who fills it in" options={ASSIGN_OPTIONS} value={`${draft.assign?.to || "nobody"}|${draft.assign?.who || ""}`} onChange={(value) => { const [to, who] = value.split("|"); onChange({ assign: { to, who } }); }} /></Field>
      <Field label="Days until it's due"><Input type="number" min={0} max={365} aria-label="Days until it's due" className="h-11" value={draft.due_days ?? ""} placeholder="No due date" onChange={(event) => onChange({ due_days: event.target.value === "" ? null : Number(event.target.value) })} /></Field>
      <Field label="Add it to jobs" problem={problems.auto}><Pick label="Add it to jobs" options={WHEN} value={draft.auto_when} onChange={(auto_when) => onChange({ auto_when })} /></Field>
      <Field label="Kinds of job, separated by commas"><Input aria-label="Kinds of job" className="h-11" value={draft.job_types.join(",")} placeholder="Any kind" onChange={(event) => onChange({ job_types: event.target.value ? event.target.value.split(",") : [] })} /></Field>
      <div className="md:col-span-2">
        <Field label="Stages">
          <div role="group" aria-label="Stages" className="flex flex-wrap gap-1.5">
            {JOB_STAGES.map((stage) => <button key={stage} type="button" aria-pressed={draft.stages.includes(stage)} onClick={() => flipStage(stage)} className={cn("min-h-10 rounded-full border px-4", draft.stages.includes(stage) ? "border-violet-600 bg-violet-600 text-white" : "hover:bg-accent")}>{STAGE_NAMES[stage]}</button>)}
          </div>
        </Field>
      </div>
      {draft.auto_when !== "never" && (
        <div className="grid gap-3 md:col-span-2 md:grid-cols-3">
          <p className="text-sm text-muted-foreground md:col-span-3">Only add it by itself to jobs where:</p>
          {JOB_FACTS.map(({ field, label, options }) => {
            const known = draft.auto_facts.find((fact) => fact.field === field);
            return <Field key={field} label={label}><Pick label={label} value={known ? String(known.value) : "any"} onChange={(value) => setFact(field, value)} options={[{ value: "any", label: "Doesn't matter" }, ...options.map((option) => ({ value: String(option), label: word(String(option)) }))]} /></Field>;
          })}
        </div>
      )}
    </div>
  );
}