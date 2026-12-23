import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListChecks, Plus, TriangleAlert } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { errorText, mediaCall } from "../mediaClient";
import Choice from "../tasks/Choice";
import TemplateLibrary from "../templates/TemplateLibrary";
import { useMediaSetup } from "../useMediaSetup";
import AddChecklist from "./AddChecklist";
import ProgressBar from "./ProgressBar";
import { checklistsKey } from "./checklistCache";
import { checklistTitle } from "./model";
import { openChecklist } from "./openChecklist";

const day = (value) => (isValid(parseISO(value || "")) ? format(parseISO(value), "MMM d") : "");

function Row({ row, showJob }) {
  const facts = [row.assigned_to.join(", ") || row.gap || "Nobody assigned", row.due_date && row.status !== "done" ? `Due ${day(row.due_date)}` : "", row.status === "done" && row.finished_at ? `Finished ${day(row.finished_at)}` : ""];
  return (
    <li>
      <button type="button" onClick={() => openChecklist(row.id)} className="grid w-full gap-x-6 gap-y-2 rounded-lg px-3 py-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500 sm:grid-cols-[1fr_220px] sm:items-center">
        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium">{checklistTitle(row)}</span>
          {showJob && <span className="block truncate text-xs text-muted-foreground">{[row.job.client_name, row.job.job_ref].filter(Boolean).join(" · ")}</span>}
          <span className="block truncate text-xs text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
        </span>
        <ProgressBar done={row.done} total={row.total} />
      </button>
    </li>
  );
}

function OnJobs({ jobId, job }) {
  const { data, error, refetch } = useQuery({ queryKey: checklistsKey(jobId), queryFn: () => mediaCall("checklists", jobId ? { work_order_id: jobId } : {}) });
  const [show, setShow] = useState("open");
  const [adding, setAdding] = useState(false);
  const all = data?.checklists || [];
  const rows = all.filter((row) => row.status === show);
  let list;
  if (!data) list = error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Checklists couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  else if (!all.length) list = <GalleryNotice icon={ListChecks} title="No checklists yet" text="Add one so the crew knows which photos and answers this work needs." action="Add a checklist" onAction={() => setAdding(true)} />;
  else if (!rows.length) list = <GalleryNotice icon={ListChecks} title={show === "open" ? "Every checklist is finished" : "Nothing is finished yet"} />;
  else list = <ul className="divide-y rounded-xl border bg-background p-1">{rows.map((row) => <Row key={row.id} row={row} showJob={!jobId} />)}</ul>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Choice label="Which checklists" className="w-64" value={show} onChange={setShow} options={[{ value: "open", label: "Open", count: all.filter((row) => row.status === "open").length }, { value: "done", label: "Finished", count: 0 }]} />
        <Button className="h-10 bg-violet-600 text-white hover:bg-violet-700" onClick={() => setAdding(true)}><Plus />Add checklist</Button>
      </div>
      {list}
      {data?.more && <p className="text-center text-sm text-muted-foreground">These are the 100 open checklists used most recently. Open a job to see all of its own.</p>}
      {adding && <AddChecklist job={jobId ? job : null} onClose={() => setAdding(false)} />}
    </div>
  );
}

// Checklists on jobs, and for managers the templates they come from.
export default function ChecklistBoard({ jobId, job }) {
  const { can } = useMediaSetup();
  const [part, setPart] = useState("jobs");
  if (jobId || !can.manage_templates) return <OnJobs jobId={jobId} job={job} />;
  return (
    <div className="space-y-3">
      <Choice label="Checklists" className="w-full max-w-sm" value={part} onChange={setPart} options={[{ value: "jobs", label: "On jobs" }, { value: "templates", label: "Templates" }]} />
      {part === "jobs" ? <OnJobs /> : <TemplateLibrary />}
    </div>
  );
}