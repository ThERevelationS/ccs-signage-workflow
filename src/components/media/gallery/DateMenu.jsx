import { Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CcsDateField } from "@/components/ui/ccs-date-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { FilterButton } from "./FilterMenu";
import { dateLabel, datePresets } from "./galleryModel";

export default function DateMenu({ from, to, onChange }) {
  const label = dateLabel({ from, to });
  const field = (name, title, value, limits) => (
    <label className="space-y-1 text-xs font-medium text-muted-foreground">
      {title}
      {/* The calendar opens inside this menu, so picking a day doesn't close it. */}
      <CcsDateField
        value={value || ""}
        onChange={(event) => onChange({ from, to, [name]: event.target.value })}
        presets={false}
        popoverProps={{ withinPortal: false, shadow: "md" }}
        {...limits}
      />
    </label>
  );
  return (
    <Popover>
      <PopoverTrigger asChild><FilterButton icon={Calendar} label={label || "Date"} active={Boolean(label)} /></PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        <div className="grid grid-cols-2 gap-1.5">
          {datePresets().map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={label === preset.label}
              onClick={() => onChange({ from: preset.from, to: preset.to })}
              className={cn("min-h-9 rounded-md border px-2 text-sm hover:bg-accent", label === preset.label && "border-violet-500 bg-violet-50 font-medium text-violet-800 dark:bg-violet-950 dark:text-violet-200")}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {field("from", "From", from, { max: to })}
          {field("to", "To", to, { min: from })}
        </div>
        {label && <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange({ from: "", to: "" })}>Clear</Button>}
      </PopoverContent>
    </Popover>
  );
}