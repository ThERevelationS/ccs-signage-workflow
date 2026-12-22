import { SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FilterButton } from "./FilterMenu";

const SIZES = [["small", "Small"], ["medium", "Medium"], ["large", "Large"]];
const ORDER = [[false, "Newest first"], [true, "Oldest first"]];
const SHOWN = [["people", "Who took it"], ["time", "Time"], ["tags", "Tags"]];

function Choices({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-muted p-1">
      {options.map(([option, text]) => (
        <button
          key={text}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={cn("min-h-8 flex-1 rounded-md px-2 text-sm text-muted-foreground", value === option && "bg-background font-medium text-foreground shadow-sm")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export default function DisplayMenu({ display, onChange }) {
  return (
    <Popover>
      <PopoverTrigger asChild><FilterButton icon={SlidersHorizontal} label="View" /></PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        <Choices label="Photo size" options={SIZES} value={display.size} onChange={(size) => onChange({ size })} />
        <Choices label="Order" options={ORDER} value={display.oldestFirst} onChange={(oldestFirst) => onChange({ oldestFirst })} />
        <div>
          {SHOWN.map(([key, label]) => (
            <label key={key} className="flex min-h-10 cursor-pointer items-center justify-between text-sm">
              {label}
              <Switch checked={display[key]} onCheckedChange={(on) => onChange({ [key]: on })} />
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}