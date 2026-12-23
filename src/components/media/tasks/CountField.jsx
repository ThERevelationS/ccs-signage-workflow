import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CountField({ label, value, most, onChange }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <span className="flex items-center">
        <Button type="button" variant="outline" size="icon" className="h-10 w-10" disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`Fewer: ${label}`}><Minus /></Button>
        <span className="w-10 text-center text-sm font-semibold tabular-nums" role="status" aria-label={`${label}: ${value}`}>{value}</span>
        <Button type="button" variant="outline" size="icon" className="h-10 w-10" disabled={value >= most} onClick={() => onChange(value + 1)} aria-label={`More: ${label}`}><Plus /></Button>
      </span>
    </div>
  );
}