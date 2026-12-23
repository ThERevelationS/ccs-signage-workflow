// Any screen can open a task's photos. The task for filling in a checklist opens
// that checklist instead, because that is where it gets done.
import { openChecklist } from "../checklists/openChecklist";
import { errorCode, errorText } from "../mediaClient";
import { makePageWindow } from "../pageWindow";
import { checklistOf } from "./taskModel";

const taskWindow = makePageWindow();

export function openTask({ work_order_id, task_id, text, timestamp }, notice = "") {
  const checklist = checklistOf(task_id);
  if (checklist) openChecklist(checklist, notice);
  else taskWindow.open({ notice, task: { work_order_id, task_id, text, timestamp } });
}
export const closeTask = taskWindow.close;
export const useOpenTask = taskWindow.use;

// A task refused for missing proof opens on what it still needs, instead of
// only saying no. Returns false for every other kind of problem.
export function showMissingProof(error, task) {
  if (errorCode(error) !== "evidence") return false;
  openTask(task, errorText(error));
  return true;
}