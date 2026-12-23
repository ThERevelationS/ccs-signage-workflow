import { Circle, CircleCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import OverrideForm from "./OverrideForm";
import TaskAnswers from "./TaskAnswers";

// What has to be there before the task can be finished, and how much of it is.
export default function TaskNeeds({ task, state, onEdit }) {
  const { lines, rules, answers, override, met, can } = state;
  const finished = state.task.completed;
  if (!lines.length) return null;
  return (
    <section aria-label="What this task needs" className="rounded-xl border p-4">
      <div className="mb-1 flex min-h-9 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{finished ? "What it needed" : "Before it can be finished"}</h3>
        {can.change_needs && <Button variant="ghost" size="sm" className="-mr-2 h-9" onClick={onEdit}>Change</Button>}
      </div>
      <ul className="space-y-2 text-sm">
        {lines.map((line) => {
          const Icon = line.met ? CircleCheck : Circle;
          return (
            <li key={line.key} className="flex items-start gap-2">
              <Icon className={`h-5 w-5 shrink-0 ${line.met ? "text-emerald-600" : "text-muted-foreground"}`} aria-hidden="true" />
              <span className={line.met ? "text-muted-foreground" : "font-medium"}><span className="sr-only">{line.met ? "Done: " : "Missing: "}</span>{line.label}</span>
              {line.want > 1 && <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">{line.have} of {line.want}</span>}
            </li>
          );
        })}
      </ul>
      {rules.fresh && <p className="mt-2 text-xs text-muted-foreground">New means taken with the camera in this app after the task was added.</p>}
      {(rules.note || rules.number) && <TaskAnswers task={task} rules={rules} answers={answers} locked={finished && !can.override} />}
      {override && <p className="mt-3 flex items-start gap-2 text-sm"><ShieldCheck className="h-5 w-5 shrink-0 text-violet-600" aria-hidden="true" /><span>{override.by_name} allowed this to be finished as it is: {override.reason}</span></p>}
      {!finished && !met && !override && can.override && <OverrideForm task={task} />}
    </section>
  );
}