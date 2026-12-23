// How the photo screens name, match and sort tasks. The tasks themselves stay
// where they have always lived: on their job, or as office tasks.
import { format, isValid, parseISO } from "date-fns";

export const OFFICE = "office";
export const taskKey = ({ work_order_id, task_id }) => `${work_order_id}:${task_id}`;

// What it takes to find a task again. Tasks added in the job form have no id,
// so those are recognized by their wording and time.
export const jobTask = (jobId, { id, text, timestamp }) => ({ work_order_id: jobId, task_id: String(id || ""), text: text || "", timestamp: timestamp || "" });
export const officeTask = ({ id, text }) => ({ work_order_id: OFFICE, task_id: id, text: text || "", timestamp: "" });
export const isTask = (ref, task) => (ref.task_id ? String(task?.id || "") === ref.task_id : task?.text === ref.text && (task?.timestamp || "") === ref.timestamp);
// The checklist that a task was made to fill in, if it is one of those.
export const checklistOf = (taskId) => /^check_(.+)_cover$/.exec(taskId || "")?.[1] || "";
export const sameTask = (a, b) => a.work_order_id === b.work_order_id && (a.task_id && b.task_id ? a.task_id === b.task_id : a.text === b.text && a.timestamp === b.timestamp);

// `reference` photos are there to look at and never count as proof.
export const ROLES = [
  { value: "before", label: "Before the work", add: "Add photos from before the work", move: "It's from before the work" },
  { value: "done", label: "Finished work", add: "Add photos of the finished work", move: "It shows the finished work" },
  { value: "reference", label: "For reference", add: "Add photos for reference", move: "It's only for reference" },
];
export const roleOf = (value) => ROLES.find((role) => role.value === value);

export const isOverdue = (task) => !task.completed && Boolean(task.due_date) && task.due_date.slice(0, 10) < format(new Date(), "yyyy-MM-dd");

export const STATUS = { open: "To do", overdue: "Overdue", blocked: "Blocked", done: "Done" };
export function statusOf(task) {
  if (task.completed) return "done";
  if (task.blocked) return "blocked";
  return isOverdue(task) ? "overdue" : "open";
}

function dueText({ due_date }) {
  const date = parseISO(due_date || "");
  if (!isValid(date)) return "";
  return `Due ${format(date, date.getFullYear() === new Date().getFullYear() ? "MMM d" : "MMM d, yyyy")}`;
}

export const taskFacts = (task) => [
  (task.assigned_to || []).join(", "),
  dueText(task),
  task.open_steps ? `${task.open_steps} ${task.open_steps === 1 ? "step" : "steps"} still open` : "",
].filter(Boolean);