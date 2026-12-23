import { Link } from "react-router-dom";
import { ArrowUpRight, BriefcaseBusiness, Camera, ChevronLeft, LayoutGrid, Map as MapIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { jobDetail } from "../jobs";
import DisplayMenu from "./DisplayMenu";
import { FilterButton } from "./FilterMenu";
import GalleryFilters from "./GalleryFilters";
import SearchBox from "./SearchBox";

const VIEWS = [["grid", "Grid", LayoutGrid], ["map", "Map", MapIcon]];

function Heading({ job, onLeaveJob }) {
  if (!job) return <h1 className="mr-1 text-lg font-semibold max-md:w-full">Photos &amp; Documentation</h1>;
  return (
    <div className="flex min-w-0 items-center gap-1 max-md:w-full">
      <Button variant="ghost" size="icon" className="shrink-0" onClick={onLeaveJob} aria-label="All photos" title="All photos"><ChevronLeft /></Button>
      <Link to={`/JobWorkspace?wo=${job.id}`} title={`Open ${job.client_name}`} className="group/job min-w-0 max-w-80 leading-tight">
        <h1 className="flex items-center gap-1 text-base font-semibold">
          <span className="truncate">{job.client_name}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0 opacity-50 group-hover/job:opacity-100" aria-hidden="true" />
        </h1>
        {jobDetail(job) && <p className="truncate text-xs text-muted-foreground">{jobDetail(job)}</p>}
      </Link>
    </div>
  );
}

export default function GalleryToolbar({ heading, job, jobId, total, tags, filters, onFilters, view, onView, display, onDisplay, onSelect, onAdd, onPickJob, onLeaveJob, children }) {
  const photos = view === "grid" || view === "map";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {heading && <Heading job={job} onLeaveJob={onLeaveJob} />}
      {photos && <SearchBox value={filters.q || ""} total={total} onChange={(q) => onFilters({ ...filters, q })} />}
      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] max-lg:order-last max-lg:w-full empty:hidden">
        {!jobId && onPickJob && <FilterButton icon={BriefcaseBusiness} label="Job" onClick={onPickJob} aria-haspopup="dialog" />}
        {photos && <GalleryFilters jobId={jobId} tags={tags} filters={filters} onChange={onFilters} />}
        {children}
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        {photos && <div role="radiogroup" aria-label="View" className="flex rounded-lg border bg-background p-0.5">
          {VIEWS.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={view === value}
              aria-label={label}
              title={label}
              onClick={() => onView(value)}
              className={cn("grid h-8 w-9 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-violet-500", view === value && "bg-violet-600 text-white hover:text-white")}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          ))}
        </div>}
        {view === "grid" && <DisplayMenu display={display} onChange={onDisplay} />}
        {view === "grid" && total > 0 && <Button variant="outline" onClick={onSelect}>Select</Button>}
        <Button onClick={onAdd} className="bg-violet-600 text-white hover:bg-violet-700 max-md:hidden"><Camera />Add photos</Button>
      </div>
    </div>
  );
}