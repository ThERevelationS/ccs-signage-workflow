// Every change to a checklist on a job. The server checks each one; these also
// tell the boards when a job's task list changed because of it.
import { staffEntities } from "@/components/staff/staffEntities";
import { mediaCall } from "../mediaClient";
import { announce } from "../tasks/taskActions";
import { jobChanged } from "../tasks/jobChanges";
import { checklistChanged } from "./checklistCache";

const onJob = (tasks) => Object.values(tasks || {}).filter((task) => !task.removed);

// The job is read once for the boards and for the notices about its tasks.
async function tellBoards(jobId, step, texts = []) {
  const job = await staffEntities.WorkOrder.get(jobId).catch(() => null);
  jobChanged(jobId, job);
  if (job) for (const text of texts) announce(step, job, text);
}

// `known` is what the screen has now, to notice tasks that came or went.
export async function saveAnswer(known, itemId, answer) {
  const { id, work_order_id } = known.checklist;
  const saved = await mediaCall("checklist_answer", { checklist_id: id, item_id: itemId, value: answer?.value ?? null, na: answer?.na === true });
  checklistChanged(id, saved);
  const before = new Set(onJob(known.tasks).map((task) => task.task_id));
  const now = saved.tasks ? onJob(saved.tasks) : [];
  const added = now.filter((task) => !before.has(task.task_id));
  if (saved.tasks && (added.length || now.length < before.size)) tellBoards(work_order_id, "taskAdded", added.map((task) => task.text));
}

export async function addChecklist(values) {
  const state = await mediaCall("checklist_add", values);
  checklistChanged(state.checklist.id, state);
  tellBoards(values.work_order_id, "taskAdded", onJob(state.tasks).map((task) => task.text));
  return state;
}

export async function attachToItem(ref, ids) {
  await mediaCall("checklist_attach", { checklist_id: ref.checklist_id, item_id: ref.item_id, ids });
}

export const detachFromItem = (ref, ids) => mediaCall("checklist_detach", { checklist_id: ref.checklist_id, item_id: ref.item_id, ids });

export async function finishChecklist(known, reason = "") {
  const state = await mediaCall("checklist_finish", { checklist_id: known.checklist.id, reason });
  checklistChanged(known.checklist.id, state);
  tellBoards(state.checklist.work_order_id, "taskCompleted", state.tasks.cover?.text ? [state.tasks.cover.text] : []);
}

export async function reopenChecklist(known) {
  const state = await mediaCall("checklist_reopen", { checklist_id: known.checklist.id });
  checklistChanged(known.checklist.id, state);
  tellBoards(state.checklist.work_order_id, "taskUncompleted", state.tasks.cover?.text ? [state.tasks.cover.text] : []);
}

export async function removeChecklist(known) {
  await mediaCall("checklist_remove", { checklist_id: known.checklist.id });
  checklistChanged(known.checklist.id, {});
  tellBoards(known.checklist.work_order_id);
}

export async function restoreChecklist(known) {
  const state = await mediaCall("checklist_restore", { checklist_id: known.checklist.id });
  checklistChanged(known.checklist.id, state);
  tellBoards(known.checklist.work_order_id);
}