import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CcsDateField } from "@/components/ui/ccs-date-field";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import JobPicker from "../JobPicker";
import { errorText, mediaCall } from "../mediaClient";
import { ABOVE, SHEET } from "../ui";
import { addChecklist } from "./checklistActions";
import { templatesKey } from "./checklistCache";
import { openChecklist } from "./openChecklist";

const partsOf = ({ questions = 0, photos = 0, tasks = 0 } = {}) => [[questions, "question"], [photos, "photo"], [tasks, "task"]].filter(([count]) => count).map(([count, word]) => `${count} ${word}${count === 1 ? "" : "s"}`).join(", ");

function TemplateChoice({ job, onPick }) {
  const { data, error, refetch } = useQuery({ queryKey: templatesKey(job.id), queryFn: () => mediaCall("templates", { work_order_id: job.id }), staleTime: 0 });
  if (error) return <div className="text-sm"><p role="alert">{errorText(error)}</p><Button variant="outline" className="mt-2" onClick={() => refetch()}>Try again</Button></div>;
  if (!data) return <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading templates" />;
  if (!data.templates.length) return <p className="py-6 text-center text-sm text-muted-foreground">No templates are in use yet. A manager can add some under Checklists, Templates.</p>;
  const sorted = [...data.templates].sort((a, b) => Number(b.fits) - Number(a.fits));
  return (
    <ul className="divide-y rounded-lg border">
      {sorted.map((template) => (
        <li key={template.id}>
          <button type="button" onClick={() => onPick(template)} className="w-full px-3 py-3 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-500">
            <span className="font-medium">{template.name}</span>
            {template.open_here.length > 0 && <span className="ml-2 text-xs text-amber-800 dark:text-amber-300">Already on this job</span>}
            <span className="block text-xs text-muted-foreground">{[template.category, partsOf(template.counts), template.fits ? "" : "Meant for other jobs"].filter(Boolean).join(" · ")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function AddChecklist({ job: given, onClose }) {
  const [job, setJob] = useState(given || null);
  const [template, setTemplate] = useState(null);
  const [label, setLabel] = useState("");
  const [due, setDue] = useState(null);
  const [state, setState] = useState({ busy: false, error: "" });
  const [operation_id] = useState(() => crypto.randomUUID());

  const add = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: "" });
    try {
      const { checklist } = await addChecklist({ operation_id, work_order_id: job.id, template_id: template.id, label: label.trim(), ...(due === null ? {} : { due_date: due }) });
      onClose();
      openChecklist(checklist.id);
    } catch (error) {
      setState({ busy: false, error: errorText(error) });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn(SHEET, ABOVE)}>
        <DialogHeader className="text-left">
          <DialogTitle>{template ? template.name : "Add a checklist"}</DialogTitle>
          <DialogDescription>{job ? job.client_name : "Which job is it for?"}</DialogDescription>
        </DialogHeader>
        {!job && <JobPicker onPick={setJob} />}
        {job && !template && <TemplateChoice job={job} onPick={setTemplate} />}
        {template && (
          <form onSubmit={add} className="space-y-4">
            {template.description && <p className="text-sm text-muted-foreground">{template.description}</p>}
            <div><Label htmlFor="checklist-label">Name to tell it apart {template.open_here.length ? "" : "(optional)"}</Label><Input id="checklist-label" className="mt-1 h-11" value={label} maxLength={80} required={template.open_here.includes("")} placeholder="North building" onChange={(event) => setLabel(event.target.value)} /></div>
            <div><Label>Due</Label><CcsDateField aria-label="Due" value={due || ""} onChange={(event) => setDue(event.target.value || "")} className="mt-1 !h-11 text-sm" />{typeof template.due_days === "number" && due === null && <p className="mt-1 text-xs text-muted-foreground">Leave blank for {template.due_days} days from today.</p>}</div>
            {state.error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="h-11" onClick={() => setTemplate(null)}>Back</Button><Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={state.busy}>{state.busy && <Loader2 className="animate-spin" />}Add to job</Button></div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}