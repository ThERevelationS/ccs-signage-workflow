// The small controls in the style bar.
import { Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { DARK_MENU } from "../ui";
import { COLORS } from "./markup/styles";

const CHECKERED = "repeating-conic-gradient(#737373 0% 25%, #262626 0% 50%) 50% / 10px 10px";
const SLIDER = "[&>span:first-child]:bg-neutral-700 [&>span:first-child>span]:bg-violet-500 [&_[role=slider]]:h-5 [&_[role=slider]]:w-5 [&_[role=slider]]:bg-neutral-50";
const nearest = (options, value) => options.reduce((best, option) => (Math.abs(option - value) < Math.abs(best - value) ? option : best), options[0]);

export function Swatch({ color, label, active, onClick }) {
  return (
    <button type="button" aria-label={label || `Color ${color}`} aria-pressed={active} title={label} onClick={onClick} className="grid h-10 w-9 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
      <span className={cn("h-6 w-6 rounded-full border border-neutral-500 transition-transform", active && "scale-110 ring-2 ring-neutral-50 ring-offset-2 ring-offset-neutral-900")} style={{ background: color || CHECKERED }} />
    </button>
  );
}

export function ColorChoice({ value, recent, onChange }) {
  const shown = [...COLORS, ...recent.filter((color) => !COLORS.includes(color))];
  return (
    <div role="group" aria-label="Color" className="flex shrink-0 items-center">
      {shown.map((color) => <Swatch key={color} color={color} active={value === color} onClick={() => onChange(color)} />)}
      <label title="Another color" className="relative grid h-10 w-9 shrink-0 cursor-pointer place-items-center">
        <span className="grid h-6 w-6 place-items-center rounded-full border border-dashed border-neutral-400" style={shown.includes(value) ? undefined : { background: value }}><Plus className="h-3.5 w-3.5" aria-hidden="true" /></span>
        <input type="color" value={value || "#ef4444"} aria-label="Another color" onChange={(event) => onChange(event.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

// A few fixed sizes, each drawn as it will look.
export function SizeChoice({ label, sizes, value, onChange, draw }) {
  const current = nearest(sizes, value);
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 rounded-lg bg-neutral-800">
      {sizes.map((size, index) => (
        <button key={size} type="button" role="radio" aria-checked={size === current} aria-label={`${label} ${index + 1} of ${sizes.length}`} title={label} onClick={() => onChange(size)} className={cn("grid h-9 w-9 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-400", size === current && "bg-violet-600")}>
          {draw(index)}
        </button>
      ))}
    </div>
  );
}

export function Fader({ label, value, onChange }) {
  return (
    <label className="flex shrink-0 items-center gap-2 px-1 text-xs text-neutral-300">
      {label}
      <Slider aria-label={label} min={10} max={100} step={5} value={[Math.round(value * 100)]} onValueChange={([next]) => onChange(next / 100)} className={cn("w-24", SLIDER)} />
    </label>
  );
}

export function TuneSlider({ label, value, onChange }) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="text-neutral-400 tabular-nums">{value > 0 ? `+${value}` : value}</span></div>
      <Slider aria-label={label} min={-80} max={80} step={1} value={[value]} onValueChange={([next]) => onChange(Math.abs(next) < 3 ? 0 : next)} className={SLIDER} />
    </div>
  );
}

const BACKDROPS = [["", "No background"], ["#111827", "Black"], ["#ffffff", "White"], ["#facc15", "Yellow"], ["#ef4444", "Red"], ["#3b82f6", "Blue"]];
export function BackdropChoice({ value, onChange }) {
  return (
    <Popover>
      <PopoverTrigger className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-neutral-800 px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
        <span className="h-4 w-4 rounded border border-neutral-500" style={{ background: value || CHECKERED }} aria-hidden="true" />Background
      </PopoverTrigger>
      <PopoverContent className={`flex w-auto p-1.5 ${DARK_MENU}`}>
        {BACKDROPS.map(([color, label]) => <Swatch key={label} color={color} label={label} active={value === color} onClick={() => onChange(color)} />)}
      </PopoverContent>
    </Popover>
  );
}