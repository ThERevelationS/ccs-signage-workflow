import { forwardRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const FilterButton = forwardRef(function FilterButton({ icon: Icon, label, count, active, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-500",
        active || count ? "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-500/60 dark:bg-violet-950 dark:text-violet-200" : "border-border bg-background hover:bg-accent",
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      <span className="max-w-44 truncate">{label}</span>
      {count > 0 && <span className="rounded-full bg-violet-600 px-1.5 text-xs font-semibold leading-5 text-white tabular-nums">{count}</span>}
      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
    </button>
  );
});

export default function FilterMenu({ icon, label, options, value, onChange, loading, empty, onOpenChange }) {
  const [search, setSearch] = useState("");
  const shown = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const flip = (item) => onChange(value.includes(item) ? value.filter((known) => known !== item) : [...value, item]);
  return (
    <Popover onOpenChange={(open) => { setSearch(""); onOpenChange?.(open); }}>
      <PopoverTrigger asChild><FilterButton icon={icon} label={label} count={value.length} /></PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1.5">
        {options.length > 9 && <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Find in ${label.toLowerCase()}`} aria-label={`Find in ${label.toLowerCase()}`} className="mb-1.5 h-9" />}
        <div className="max-h-72 overflow-y-auto">
          {shown.map((option) => (
            <label key={option.value} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-accent">
              <Checkbox checked={value.includes(option.value)} onCheckedChange={() => flip(option.value)} />
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.count !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>}
            </label>
          ))}
          {!shown.length && (
            <p className="flex min-h-16 items-center justify-center px-3 text-center text-sm text-muted-foreground">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading" /> : search ? "Nothing matches." : empty}
            </p>
          )}
        </div>
        {value.length > 0 && <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => onChange([])}>Clear</Button>}
      </PopoverContent>
    </Popover>
  );
}