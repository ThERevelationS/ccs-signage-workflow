// How the template builder names things, and what new parts start as.
import { JOB_ROLES, JOB_STAGES } from "@/lib/checklistModel";

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const STAGE_NAMES = Object.fromEntries(JOB_STAGES.map((stage) => [stage, capital(stage)]));

export const KIND_NAMES = {
  check: "Checkbox", yes_no: "Yes or no", choice: "Pick one", choices: "Pick any", text: "Short answer", long: "Long answer", whole: "Whole number", decimal: "Number",
  measure: "Measurement", date: "Date", time: "Time", rating: "Rating, 1 to 5", photo: "Photo", video: "Video", media: "Photo or video", task: "Task", note: "Instructions",
};
export const KIND_OPTIONS = Object.entries(KIND_NAMES).map(([value, label]) => ({ value, label }));

export const TEST_NAMES = { is: "is", not: "is not", over: "is more than", under: "is less than", answered: "is answered", blank: "is blank" };
export const EFFECTS = [{ value: "show", label: "show" }, { value: "hide", label: "hide" }, { value: "require", label: "require" }];

export const ASSIGN_OPTIONS = [
  { value: "nobody|", label: "Nobody" }, { value: "adder|", label: "Whoever adds the checklist" },
  ...Object.entries(JOB_ROLES).map(([role, name]) => ({ value: `role|${role}`, label: `The job's ${name}` })),
  ...JOB_STAGES.map((stage) => ({ value: `stage|${stage}`, label: `${STAGE_NAMES[stage]} department` })),
];
export const TASK_ASSIGN_OPTIONS = [{ value: "lead|", label: "Whoever has the checklist" }, ...ASSIGN_OPTIONS];

const newId = () => `p_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
export const newItem = (kind = "check") => ({ id: newId(), kind, title: "", help: "", required: kind !== "note" });
export const newSection = () => ({ id: newId(), title: "", items: [newItem()] });
export const newRule = () => ({ id: newId(), match: "all", when: [{ item: "", is: "is" }], then: "show", targets: [] });
export const blankTemplate = () => ({ name: "", description: "", category: "", job_types: [], stages: [], auto_when: "never", auto_facts: [], assign: { to: "nobody", who: "" }, due_days: null, definition: { sections: [newSection()], rules: [] } });

export const replaceAt = (list, place, value) => list.map((one, index) => (index === place ? value : one));
export const without = (list, place) => list.filter((_one, index) => index !== place);
export function moved(list, from, by) {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}