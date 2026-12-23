// Tasks and checklists side by side, by how much of their proof is there.
import { isOverdue } from "../tasks/taskModel";

const taskStanding = ({ completed, mark }) => {
  if (completed || mark.overridden || (mark.lines.length && mark.lines.every((line) => line.met))) return "complete";
  return mark.photos > 0 || mark.lines.some((line) => line.have > 0) ? "partial" : "waiting";
};

export const evidenceRows = (tasks = [], checklists = []) => [
  ...tasks.map((task) => ({ key: `task ${task.work_order_id} ${task.task_id}`, task, stage: task.job?.stage || task.stage, standing: taskStanding(task), due: task.due_date || "", overdue: isOverdue(task), blocked: task.blocked && !task.completed })),
  ...checklists.map((checklist) => ({
    key: `list ${checklist.id}`, checklist, stage: checklist.job.stage, standing: checklist.status === "done" || !checklist.left ? "complete" : checklist.done > 0 ? "partial" : "waiting",
    due: checklist.due_date || "", overdue: checklist.status !== "done" && isOverdue({ due_date: checklist.due_date }), blocked: checklist.blocked && checklist.status !== "done",
  })),
].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));

export const SHOW = [
  { value: "waiting", label: "Missing", has: (row) => row.standing === "waiting", none: "Nothing is waiting for its first photo or answer" },
  { value: "partial", label: "Started", has: (row) => row.standing === "partial", none: "Nothing is partly documented" },
  { value: "complete", label: "Complete", has: (row) => row.standing === "complete", none: "Nothing is fully documented yet" },
  { value: "overdue", label: "Overdue", has: (row) => row.overdue, none: "Nothing is overdue" },
  { value: "blocked", label: "Blocked", has: (row) => row.blocked, none: "Nothing is blocked" },
];