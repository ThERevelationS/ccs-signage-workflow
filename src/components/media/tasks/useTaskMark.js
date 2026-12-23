import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/EmailGate";
import { mediaCall } from "../mediaClient";
import { markScope, marksKey } from "./taskCache";
import { OFFICE } from "./taskModel";

const LIMIT = 100;
const NONE = { photos: 0, lines: [], overridden: false };
const waiting = new Map();
let timer = null;

// A board full of tasks asks once for every hundred jobs, not once per task.
async function fetchMarks() {
  const batch = [...waiting].slice(0, LIMIT);
  batch.forEach(([scope]) => waiting.delete(scope));
  timer = waiting.size ? setTimeout(fetchMarks, 0) : null;
  const office = batch.map(([scope]) => scope).filter((scope) => scope.startsWith(`${OFFICE}:`));
  const jobs = batch.map(([scope]) => scope).filter((scope) => !office.includes(scope));
  try {
    const { marks } = await mediaCall("task_marks", { work_order_ids: jobs, office_ids: office.map((scope) => scope.slice(OFFICE.length + 1)) });
    const found = new Map(batch.map(([scope]) => [scope, {}]));
    for (const [key, mark] of Object.entries(marks)) {
      const job = key.slice(0, key.indexOf(":"));
      const holder = found.get(job === OFFICE ? key : job);
      if (holder) holder[key] = mark;
    }
    batch.forEach(([scope, { resolve }]) => resolve(found.get(scope)));
  } catch (error) {
    batch.forEach(([, { reject }]) => reject(error));
  }
}

const loadMarks = (scope) => new Promise((resolve, reject) => {
  waiting.set(scope, { resolve, reject });
  timer ||= setTimeout(fetchMarks, 60);
});

// How many photos one task has, and what it still needs.
export function useTaskMark(task) {
  const { currentUser } = useAuth();
  const scope = markScope(task);
  const { data } = useQuery({ queryKey: marksKey(scope), queryFn: () => loadMarks(scope), enabled: Boolean(currentUser), staleTime: 5 * 60_000 });
  return data?.[`${task.work_order_id}:${task.task_id}`] || NONE;
}