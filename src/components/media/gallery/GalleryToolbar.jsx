import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Camera, ChevronLeft, LayoutGrid, Map as MapIcon, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { jobDetail } from "../jobs";
import DisplayMenu from "./DisplayMenu";
import { FilterButton } from "./FilterMenu";
import GalleryFilters from "./GalleryFilters";

const VIEWS = [["grid", "Grid", LayoutGrid], ["map", "Map", MapIcon]];

function SearchBox({ value, onChange }) {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => setText(value), [value]);
  // Waits for a pause in typing, so each letter isn't its own search.
  useEffect(() => {
    if (text.trim() === value) return undefined;
    const timer = setTimeout(() => latest.current(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value]);
  return (
    <div className="relative min-w-40 flex-1 md:max-w-64">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Search photos" aria-label="Search by customer, job, file name, description, tag or person" className="bg-background pl-8" />
    </div>
  );
}

export default function GalleryToolbar({ heading, job, total, jobId, tags, filters, onFilters, view, onView, display, onDisplay, onSelect, onAdd, onPickJob }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {heading && (job ? (
        <div className="flex min-w-0 items-center gap-1 max-md:flex-1">
          <Button asChild variant="ghost" size="icon" className="shrink-0"><Link to="/Photos" aria-label="All photos"><ChevronLeft /></Link></Button>
          <Link to={`/JobWorkspace?wo=${job.id}`} className="group/job min-w-0 leading-tight" title={`Open ${job.client_name}`}>
            <h1 className="flex items-center gap-1 text-base font-semibold"><span className="truncate">{job.client_name}</span><ArrowUpRight className="h-4 w-4 shrink-0 opacity-50 group-hover/job:opacity-100" aria-hidden="true" /></h1>
            {jobDetail(job) && <p className="truncate text-xs text-muted-foreground">{jobDetail(job)}</p>}
          </Link>
        </div>
      ) : (
        <h1 className="mr-1 text-lg font-semibold max-md:flex-1">Photos &amp; Documentation</h1>
      ))}
      {total !== null && <span className="text-sm text-muted-foreground tabular-nums">{total.toLocaleString()}</span>}
      <SearchBox value={filters.q || ""} onChange={(q) => onFilters({ ...filters, q })} />
      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-xl:order-last max-xl:w-full">
        {!jobId && <FilterButton icon={Camera} label="Job" onClick={onPickJob} aria-haspopup="dialog" />}
        <GalleryFilters jobId={jobId} tags={tags} filters={filters} onChange={onFilters} />
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <div role="radiogroup" aria-label="View" className="flex rounded-lg border bg-background p-0.5">
          {VIEWS.map(([value, label, Icon]) => (
            <button
              key={value} type="button" role="radio" aria-checked={view === value} aria-label={label} title={label} onClick={() => onView(value)}
              className={cn("grid h-8 w-9 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-violet-500", view === value && "bg-violet-600 text-white hover:text-white")}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          ))}
        </div>
        {view === "grid" && <DisplayMenu display={display} onChange={onDisplay} />}
        {view === "grid" && <Button variant="outline" className="md:hidden" onClick={onSelect}>Select</Button>}
        <Button onClick={onAdd} className="bg-violet-600 text-white hover:bg-violet-700"><Camera />Add photos</Button>
      </div>
    </div>
  );
}