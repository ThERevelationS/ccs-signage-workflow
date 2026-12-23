import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers, ListChecks, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checklistsKey } from "../checklists/checklistCache";
import { checklistTitle } from "../checklists/model";
import { openChecklist } from "../checklists/openChecklist";
import ProgressBar from "../checklists/ProgressBar";
import FilterMenu from "../gallery/FilterMenu";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { STAGES } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import Choice from "../tasks/Choice";
import PunchRow from "../tasks/PunchRow";
import { punchListKey } from "../tasks/taskCache";
import { evidenceRows, SHOW } from "./evidenceModel";

const PAGE = 40;

function ChecklistRow({ row, showJob }) {
  const { missing, left } = row;
  const needs = missing.length ? `${missing.slice(0, 2).join(", ")}${left > 2 ? ` and ${left - 2} more` : ""}` : "";
  return (
    <li>
      <button type="button" onClick={() => openChecklist(row.id)} className="flex w-full items-start gap-3 rounded-lg p-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-md bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><ListChecks className="h-7 w-7" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block font-medium">{checklistTitle(row)}</span>
          {showJob && <span className="block truncate text-xs text-muted-foreground">{[row.job.client_name, row.job.job_ref].filter(Boolean).join(" · ")}</span>}
          <span className="block max-w-xs"><ProgressBar done={row.done} total={row.total} /></span>
          {needs && <span className="block text-xs text-amber-800 dark:text-amber-300">Still needs: {needs}</span>}
        </span>
      </button>
    </li>
  );
}

// What each job still has to prove. Opening a row is where the proof is added,
// and the row moves on by itself once it is there.
export default function EvidenceBoard({ jobId, show: asked, stages, onChange }) {
  const tasks = useQuery({ queryKey: punchListKey(jobId), queryFn: () => mediaCall("punch_list", jobId ? { work_order_id: jobId } : {}) });
  const lists = useQuery({ queryKey: checklistsKey(jobId), queryFn: () => mediaCall("checklists", jobId ? { work_order_id: jobId } : {}) });
  const [room, setRoom] = useState(PAGE);
  const all = useMemo(() => evidenceRows(tasks.data?.tasks, lists.data?.checklists), [tasks.data, lists.data]);
  const error = tasks.error || lists.error;
  if (!tasks.data || !lists.data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Evidence couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => { tasks.refetch(); lists.refetch(); }} /> : <GallerySkeleton />;
  if (!all.length) return <GalleryNotice icon={ShieldCheck} title="Nothing needs proof yet" text="Add a checklist to a job, or ask for photos on a task from any board. What's missing shows up here." />;

  const inStage = stages.length ? all.filter((row) => stages.includes(row.stage)) : all;
  const options = SHOW.map((option) => ({ ...option, rows: inStage.filter(option.has) }));
  const chosen = options.find((option) => option.value === asked) || options[0];
  const pick = (patch) => { setRoom(PAGE); onChange(patch); };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Choice label="Which evidence" className="w-full max-w-2xl overflow-x-auto" options={options.map(({ value, label, rows }) => ({ value, label, count: rows.length }))} value={chosen.value} onChange={(show) => pick({ show })} />
        {!jobId && <FilterMenu icon={Layers} label="Department" options={STAGES} value={stages} onChange={(next) => pick({ stages: next })} />}
      </div>
      {chosen.rows.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-background p-1">
          {chosen.rows.slice(0, room).map((row) => (row.task ? <PunchRow key={row.key} task={row.task} covers={tasks.data.covers} showJob={!jobId} /> : <ChecklistRow key={row.key} row={row.checklist} showJob={!jobId} />))}
        </ul>
      ) : <GalleryNotice icon={ShieldCheck} title={chosen.none} />}
      {chosen.rows.length > room && <Button variant="outline" className="h-11 w-full" onClick={() => setRoom(room + PAGE)}>Show more</Button>}
      {(tasks.data.more || lists.data.more) && <p className="text-center text-sm text-muted-foreground">These are from the jobs and checklists that changed most recently. Open a job to see all of its own.</p>}
    </div>
  );
}