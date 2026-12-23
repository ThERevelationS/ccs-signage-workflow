import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RowTools({ name, onMove, onRemove }) {
  return (
    <span className="flex shrink-0">
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10" onClick={() => onMove(-1)} aria-label={`Move ${name} up`}><ArrowUp /></Button>
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10" onClick={() => onMove(1)} aria-label={`Move ${name} down`}><ArrowDown /></Button>
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-red-600" onClick={onRemove} aria-label={`Remove ${name}`}><Trash2 /></Button>
    </span>
  );
}