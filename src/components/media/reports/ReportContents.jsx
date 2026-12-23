import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { moved } from "../templates/templateWords";
import ReportLook from "./ReportLook";
import ReportPart from "./ReportPart";
import { MOST_PARTS, newPart, PARTS } from "./reportModel";

// What goes in, in which order, and how the pages look.
export default function ReportContents({ draft, setDraft, state, assets, onEdit, onPick }) {
  const { checklists, tasks, company } = state;
  const setParts = (work) => setDraft((now) => ({ ...now, sections: work(now.sections) }));
  const START = { checklist: () => ({ checklist_id: checklists.length === 1 ? checklists[0].id : "" }), tasks: () => ({ task_ids: tasks.map((task) => task.task_id) }) };
  const missing = { checklist: !checklists.length, tasks: !tasks.length };
  const lacking = [missing.checklist && "checklists", missing.tasks && "tasks with photos"].filter(Boolean).join(" or ");
  const add = (kind) => {
    const part = newPart(kind, START[kind]?.());
    setParts((parts) => [...parts, part]);
    if (part.photos) onPick(part.id);
  };

  return (
    <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-4">
        <div>
          <Label htmlFor="report-title">Title</Label>
          <Input id="report-title" className="mt-1 h-11" value={draft.title} maxLength={120} placeholder="Completion report" onChange={(event) => setDraft((now) => ({ ...now, title: event.target.value }))} />
        </div>
        <ol className="space-y-3">
          {draft.sections.map((part, place) => (
            <ReportPart
              key={part.id} part={part} place={place} state={state} assets={assets} onEdit={onEdit} onPick={onPick}
              onMove={(from, by) => setParts((parts) => moved(parts, from, by))} onRemove={(id) => setParts((parts) => parts.filter((one) => one.id !== id))}
            />
          ))}
        </ol>
        <div role="group" aria-label="Add to the report" className="rounded-xl border-2 border-dashed p-4">
          <p className="mb-2 text-sm font-medium">{draft.sections.length ? "Add more" : "Add what this report should show"}</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(PARTS).map(([kind, { label, icon: Icon }]) => (
              <Button key={kind} type="button" variant="outline" className="h-11" disabled={missing[kind] || draft.sections.length >= MOST_PARTS} onClick={() => add(kind)}><Icon className="text-violet-600 dark:text-violet-400" />{label}</Button>
            ))}
          </div>
          {lacking && <p className="mt-2 text-sm text-muted-foreground">This job has no {lacking} yet.</p>}
        </div>
      </div>
      <ReportLook look={draft.look} company={company} onChange={(values) => setDraft((now) => ({ ...now, look: { ...now.look, ...values } }))} />
    </div>
  );
}