import { useEffect, useRef } from "react";
import { FileText, HardDrive, History, Images, ListChecks, Share2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { value: "photos", label: "Photos", icon: Images },
  { value: "timeline", label: "Timeline", icon: History },
  { value: "evidence", label: "Evidence", icon: ShieldCheck },
  { value: "checklists", label: "Checklists", icon: ListChecks },
  { value: "reports", label: "Reports", icon: FileText },
  { value: "galleries", label: "Customer galleries", icon: Share2 },
  { value: "storage", label: "Storage", icon: HardDrive, manager: true },
];
export const SECTION_VIEWS = ["map", "tasks", ...SECTIONS.map((section) => section.value).filter((value) => value !== "photos")];
export const sectionOf = (view) => (view === "tasks" ? "evidence" : SECTIONS.some((section) => section.value === view) ? view : "photos");

export default function SectionTabs({ section, manager, onChange }) {
  const current = useRef(null);
  useEffect(() => { current.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [section]);
  return (
    <nav aria-label="Photos and documentation" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {SECTIONS.filter((one) => !one.manager || manager).map(({ value, label, icon: Icon }) => (
        <button
          key={value} ref={section === value ? current : undefined} type="button" aria-current={section === value ? "page" : undefined} onClick={() => onChange(value === "photos" ? "grid" : value)}
          className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-violet-500", section === value && "bg-violet-100 text-violet-900 hover:bg-violet-100 dark:bg-violet-950 dark:text-violet-100")}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />{label}
        </button>
      ))}
    </nav>
  );
}