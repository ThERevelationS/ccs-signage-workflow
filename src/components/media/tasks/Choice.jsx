import { cn } from "@/lib/utils";

// One of a few options, all in view at once.
export default function Choice({ label, options, value, onChange, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex rounded-lg border bg-muted/60 p-0.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-10 flex-1 rounded-md px-2 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-violet-500",
            value === option.value && "bg-background text-foreground shadow-sm",
          )}
        >
          {option.label}
          {option.count > 0 && <span className="ml-1.5 text-xs tabular-nums">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}