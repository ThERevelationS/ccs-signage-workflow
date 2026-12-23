// Tasks and checklists side by side, by how much of their proof is there.
import { isOverdue } from "../tasks/taskModel";

// A task that asks for no proof isn't missing any, whatever photos it has.
const isProven = ({ completed, mark }) => completed || mark.overridden || mark.lines.every((line) => line.met);

export const evidenceRows = (tasks = [], checklists = []) => [
  ...tasks.map((task) => ({ key: `task ${task.work_order_id} ${task.task_id}`, task, stage: task.job?.stage || task.stage, complete: isProven(task), due: task.due_date || "", overdue: isOverdue(task), blocked: task.blocked && !task.completed })),
  ...checklists.map((checklist) => ({
    key: `list ${checklist.id}`, checklist, stage: checklist.job.stage, complete: checklist.status === "done" || !checklist.left,
    due: checklist.due_date || "", overdue: checklist.status !== "done" && isOverdue({ due_date: checklist.due_date }), blocked: checklist.blocked && checklist.status !== "done",
  })),
].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));

export const SHOW = [
  { value: "waiting", label: "Missing", has: (row) => !row.complete, none: "Nothing is missing" },
  { value: "complete", label: "Complete", has: (row) => row.complete, none: "Nothing is fully documented yet" },
  { value: "overdue", label: "Overdue", has: (row) => row.overdue, none: "Nothing is overdue" },
  { value: "blocked", label: "Blocked", has: (row) => row.blocked, none: "Nothing is blocked" },
];