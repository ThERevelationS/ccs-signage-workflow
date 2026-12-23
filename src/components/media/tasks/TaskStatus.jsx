import { Ban, Circle, CircleCheck, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { STATUS, statusOf } from "./taskModel";

// Used on light pages and in the dark photo viewer. The shape and the word
// carry the meaning, so nothing depends on seeing the color.
const LOOKS = { open: [Circle, "text-violet-500"], overdue: [Clock3, "text-red-500"], blocked: [Ban, "text-amber-600"], done: [CircleCheck, "text-emerald-600"] };

export default function TaskStatus({ task, iconOnly, className }) {
  const status = statusOf(task);
  const [Icon, color] = LOOKS[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5", className)}>
      <Icon className={cn("h-4 w-4", color)} aria-hidden="true" />
      <span className={iconOnly ? "sr-only" : undefined}>{STATUS[status]}</span>
    </span>
  );
}