import { Ban, Circle, CircleCheck, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusOf } from "./taskModel";

// Used on light pages and in the dark photo viewer. The shape and the word
// carry the meaning, so nothing depends on seeing the color.
const LOOKS = {
  open: { label: "To do", icon: Circle, color: "text-violet-500" },
  overdue: { label: "Overdue", icon: Clock3, color: "text-red-500" },
  blocked: { label: "Blocked", icon: Ban, color: "text-amber-600" },
  done: { label: "Done", icon: CircleCheck, color: "text-emerald-600" },
};

export default function TaskStatus({ task, iconOnly, className }) {
  const { label, icon: Icon, color } = LOOKS[statusOf(task)];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5", className)}>
      <Icon className={cn("h-4 w-4", color)} aria-hidden="true" />
      <span className={iconOnly ? "sr-only" : undefined}>{label}</span>
    </span>
  );
}