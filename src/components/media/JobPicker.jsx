import { useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAllWorkOrders } from "@/lib/workOrderCache";
import { STAGES } from "./gallery/galleryModel";
import { findJobs, jobDetail } from "./jobs";

const stageLabel = (value) => STAGES.find((stage) => stage.value === value)?.label || "";

export default function JobPicker({ onPick, except }) {
  const { data: jobs, isLoading, error, refetch } = useAllWorkOrders();
  const [search, setSearch] = useState("");
  const matches = useMemo(() => findJobs(jobs, search).filter((job) => job.id !== except), [jobs, search, except]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          autoFocus
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && matches[0]) { event.preventDefault(); onPick(matches[0]); } }}
          placeholder="Search by customer, job number, title or address"
          aria-label="Search jobs"
          className="h-11 pl-9"
        />
      </div>
      <ul className="max-h-[45vh] min-h-32 overflow-y-auto rounded-lg border" aria-label="Jobs">
        {matches.map((job) => (
          <li key={job.id} className="border-b last:border-b-0">
            <button type="button" onClick={() => onPick(job)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{job.client_name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[jobDetail(job), job.address].filter(Boolean).join(" · ") || "No job number"}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{job.recent && !search ? "Recent" : stageLabel(job.stage)}</span>
            </button>
          </li>
        ))}
        {!matches.length && (
          <li className="flex min-h-32 flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
            {isLoading && <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading jobs" />}
            {!isLoading && (error ? "Jobs couldn't be loaded." : search ? `No jobs match "${search}".` : "There are no jobs yet.")}
            {error && <button type="button" onClick={() => refetch()} className="font-medium text-violet-700 underline dark:text-violet-300">Try again</button>}
          </li>
        )}
      </ul>
    </div>
  );
}