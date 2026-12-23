// Every change to a task made from the photo screens. Tasks are saved through
// the same guarded saves the boards use, so nothing here can get around a rule.
import { staffEntities } from "@/components/staff/staffEntities";
import { ActivityActions } from "@/components/workflow/ActivityLogger";
import { updateGeneralTaskIfUnchanged } from "@/components/workflow/generalTaskPersistence";
import { mutateWorkOrderArrayField } from "@/components/workflow/workOrderPersistence";
import { mediaCall } from "../mediaClient";
import { jobChanged } from "./jobChanges";
import { taskChanged } from "./taskCache";
import { isTask, jobTask, OFFICE } from "./taskModel";

const TASK_STAGES = ["estimating", "sales", "permitting", "design", "production", "fabrication", "installation"];
const ATTACH_LIMIT = 100;

// The task is already saved by now, so a failed notice must not look like a failed save.
export const announce = (step, job, text) => ActivityActions[step](job, text).catch((error) => console.error("The task was saved, but its notice failed:", error));

// A task that had no id is given one the first time photos or needs go on it.
const named = (ref) => { if (!ref.task_id) jobChanged(ref.work_order_id); };

export async function finishTask(ref, completed) {
  if (ref.work_order_id === OFFICE) {
    const record = await staffEntities.GeneralTask.get(ref.task_id);
    await updateGeneralTaskIfUnchanged({ entity: staffEntities.GeneralTask, task: record, nextFields: { completed }, label: "This task" });
    jobChanged(OFFICE);
  } else {
    const job = await mutateWorkOrderArrayField({
      workOrderId: ref.work_order_id,
      field: "notes",
      label: "This task",
      mutate: (tasks) => {
        const place = tasks.findIndex((task) => isTask(ref, task));
        if (place < 0) throw new Error("This task is no longer on the job.");
        return tasks.map((task, index) => (index === place ? { ...task, completed } : task));
      },
    });
    announce(completed ? "taskCompleted" : "taskUncompleted", job, ref.text);
    jobChanged(job.id, job);
  }
  taskChanged(ref);
}

// Who does it, or when it's due.
export async function changeTask(ref, { people, due }) {
  const values = { ...(people ? { assigned_to: people[0] || "", additional_assignees: people.slice(1) } : {}), ...(due !== undefined ? { due_date: due } : {}) };
  const job = await mutateWorkOrderArrayField({
    workOrderId: ref.work_order_id,
    field: "notes",
    label: "This task",
    mutate: (tasks) => {
      if (!tasks.some((task) => isTask(ref, task))) throw new Error("This task is no longer on the job.");
      return tasks.map((task) => (isTask(ref, task) ? { ...task, ...values } : task));
    },
  });
  jobChanged(job.id, job);
  taskChanged(ref);
}

// `id` is chosen by the caller, so trying again never adds the task twice.
export async function addTask(jobId, id, { text, people, due, by }) {
  const task = {
    id, text, timestamp: new Date().toISOString(), created_by: by, completed: false,
    assigned_to: people[0] || "", additional_assignees: people.slice(1), sub_tasks: [], ...(due ? { due_date: due } : {}),
  };
  let added = false;
  const job = await mutateWorkOrderArrayField({
    workOrderId: jobId,
    field: "notes",
    label: "This job's task list",
    mutate: (tasks, record) => {
      if (tasks.some((one) => one?.id === id)) return tasks;
      added = true;
      return [...tasks, TASK_STAGES.includes(record.current_stage) ? { ...task, stage: record.current_stage } : task];
    },
  });
  if (added) announce("taskAdded", job, text);
  jobChanged(jobId, job);
  return jobTask(jobId, task);
}

// Also changes what a photo already on the task shows, or where it's pinned.
export async function attachPhotos(ref, ids, { role, pin } = {}) {
  let task = ref;
  for (let start = 0; start < ids.length; start += ATTACH_LIMIT) {
    ({ task } = await mediaCall("task_attach", { task, ids: ids.slice(start, start + ATTACH_LIMIT), role, pin }));
  }
  taskChanged(ref, { photos: ids });
  named(ref);
  return task;
}

export async function detachPhotos(ref, ids) {
  await mediaCall("task_detach", { task: ref, ids });
  taskChanged(ref);
}

const change = (action) => async (ref, values) => {
  const state = await mediaCall(action, { task: ref, ...values });
  taskChanged(ref, { state });
  named(ref);
  return state;
};
export const saveNeeds = change("task_needs");
export const saveAnswers = change("task_answers");
export const allowWithoutProof = change("task_override");