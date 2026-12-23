// Where checklists and templates are kept while the app is open, and how open
// screens stay in step after one of them changes.
import { queryClientInstance as client } from "@/lib/query-client";
import { recheckTasks } from "../mediaCache";

export const checklistKey = (id) => ["media", "checklist", id];
export const checklistsKey = (jobId) => ["media", "checklists", jobId || "all"];
export const templatesKey = (jobId) => ["media", "templates", jobId || "library"];
export const templateKey = (id) => ["media", "template", id];

let timer = null;
const recheckSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => recheckTasks(["checklists", "taskMarks", "punchList"]), 800);
};

// `answer` is what the server sent back: a whole checklist, or only the parts
// that one answer can change.
export function checklistChanged(id, answer) {
  const { checklist, ...more } = answer;
  client.setQueryData(checklistKey(id), (known) => {
    if (checklist?.definition || !known) return checklist?.definition ? answer : known;
    return { ...known, ...(more.tasks ? { tasks: more.tasks } : {}), checklist: { ...known.checklist, gaps: {}, ...checklist } };
  });
  recheckSoon();
}

export const reopenedElsewhere = (id) => client.invalidateQueries({ queryKey: checklistKey(id) });
export const templatesChanged = () => client.invalidateQueries({ queryKey: ["media", "templates"] });