import { useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BriefcaseBusiness, History, Layers, ListFilter, Loader2, TriangleAlert, Users } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import FilterMenu from "../gallery/FilterMenu";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { STAGES } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import TimelineEntry from "./TimelineEntry";

const KIND_NAMES = { photo: "Photos", video: "Videos", checklist: "Checklist answers", task: "Task updates", note: "Notes" };
const NONE = [];

export default function JobTimeline({ jobId, onPickJob, onOpen }) {
  const [filters, setFilters] = useState({ stages: NONE, people: NONE, kinds: NONE });
  const query = useInfiniteQuery({
    queryKey: ["media", "timeline", jobId, filters],
    queryFn: ({ pageParam }) => mediaCall("timeline", { work_order_id: jobId, ...filters, from: pageParam }),
    initialPageParam: 0, getNextPageParam: (page) => page.next, enabled: Boolean(jobId), staleTime: 0, placeholderData: (known) => known,
  });
  const days = useMemo(() => {
    const groups = new Map();
    for (const entry of query.data?.pages.flatMap((page) => page.entries) || []) {
      const day = format(new Date(entry.at), "EEEE, MMMM d, yyyy");
      groups.set(day, [...(groups.get(day) || []), entry]);
    }
    return [...groups];
  }, [query.data]);

  if (!jobId) return <GalleryNotice icon={BriefcaseBusiness} title="Choose a job" text="The timeline shows everything recorded about one job." action={onPickJob ? "Choose a job" : undefined} onAction={onPickJob} />;
  if (!query.data) return query.error ? <GalleryNotice role="alert" icon={TriangleAlert} title="The timeline couldn't be loaded" text={errorText(query.error)} action="Try again" onAction={() => query.refetch()} /> : <GallerySkeleton />;
  const [first] = query.data.pages;
  const set = (key) => (value) => setFilters({ ...filters, [key]: value });
  const filtered = Object.values(filters).some((values) => values.length);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterMenu icon={ListFilter} label="Kind" options={first.kinds.map((kind) => ({ value: kind, label: KIND_NAMES[kind] }))} value={filters.kinds} onChange={set("kinds")} />
        <FilterMenu icon={Layers} label="Department" options={STAGES} value={filters.stages} onChange={set("stages")} />
        <FilterMenu icon={Users} label="People" options={first.people.map((name) => ({ value: name, label: name }))} value={filters.people} onChange={set("people")} />
        {filtered && <Button variant="ghost" size="sm" className="h-9" onClick={() => setFilters({ stages: NONE, people: NONE, kinds: NONE })}>Reset filters</Button>}
        <span className="ml-auto text-sm tabular-nums text-muted-foreground" role="status">{first.total.toLocaleString()} {first.total === 1 ? "entry" : "entries"}</span>
      </div>
      {!days.length && <GalleryNotice icon={History} title={filtered ? "Nothing matches" : "Nothing recorded yet"} text={filtered ? "Try removing a filter." : "Photos, checklist answers, task updates and notes for this job appear here."} />}
      {days.map(([day, entries]) => (
        <section key={day} aria-label={day} className="grid gap-x-6 gap-y-2 lg:grid-cols-[210px_1fr]">
          <h2 className="text-sm font-semibold lg:sticky lg:top-32 lg:self-start lg:pt-2">{day}</h2>
          <ul className="divide-y rounded-xl border bg-background">{entries.map((entry) => <TimelineEntry key={`${entry.kind}${entry.id}`} entry={entry} onOpen={onOpen} />)}</ul>
        </section>
      ))}
      {query.hasNextPage && <Button variant="outline" className="h-11 w-full" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage && <Loader2 className="animate-spin" />}Show earlier</Button>}
      {query.isFetchNextPageError && <p role="alert" className="text-center text-sm">{errorText(query.error)}</p>}
    </div>
  );
}