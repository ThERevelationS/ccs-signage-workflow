import { cn } from "@/lib/utils";
import Choice from "../tasks/Choice";
import Pick from "../templates/Pick";
import Toggle from "./Toggle";

const SHOW = [{ value: "all", label: "All items" }, { value: "done", label: "Completed" }, { value: "open", label: "Incomplete" }];
const standing = ({ status, done, total }) => (status === "done" ? "finished" : total ? `${done} of ${total} done` : "not finished");

// Which checklist to print, and how much of it.
export default function PartChecklist({ part, checklists, onChange }) {
  const chosen = checklists.find((one) => one.id === part.checklist_id);
  const flip = (id) => onChange(({ skip }) => ({ skip: skip.includes(id) ? skip.filter((one) => one !== id) : [...skip, id] }));
  return (
    <div className="space-y-3">
      <Pick
        label="Checklist" value={chosen?.id} placeholder={part.checklist_id ? "That checklist was taken off this job" : "Choose a checklist"} onChange={(checklist_id) => onChange({ checklist_id, skip: [] })}
        options={checklists.map((one) => ({ value: one.id, label: `${one.title} (${standing(one)})` }))}
      />
      {chosen && (
        <>
          <Choice label="Items to print" options={SHOW} value={part.show} onChange={(show) => onChange({ show })} />
          {chosen.parts.length > 1 && (
            <div role="group" aria-label="Sections to print" className="flex flex-wrap gap-1.5">
              {chosen.parts.map(({ id, title }) => {
                const on = !part.skip.includes(id);
                return <button key={id} type="button" aria-pressed={on} onClick={() => flip(id)} className={cn("min-h-10 rounded-full border px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-violet-500", on ? "border-violet-600 bg-violet-600 text-white" : "text-muted-foreground hover:bg-accent")}>{title}</button>;
              })}
            </div>
          )}
          <div className="divide-y">
            <Toggle label="Print its photos" checked={part.with_photos} onChange={(with_photos) => onChange({ with_photos })} />
            {part.with_photos && <Toggle label="Show markup on them" checked={part.marked} onChange={(marked) => onChange({ marked })} />}
          </div>
        </>
      )}
    </div>
  );
}