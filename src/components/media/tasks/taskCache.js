// Keeps every open screen in step after a task, or the photos on it, change.
import { queryClientInstance as client } from "@/lib/query-client";
import { patchPhotos } from "../mediaCache";
import { OFFICE, taskKey } from "./taskModel";

export const taskStateKey = ({ work_order_id, task_id, text, timestamp }) => ["media", "task", work_order_id, task_id || `${timestamp} ${text}`];
export const photoTasksKey = (asset) => ["media", "photoTasks", asset?.id, asset?.annotation_version || 0];
export const punchListKey = (jobId) => ["media", "punchList", jobId || "all"];

// Boards ask about all of a job's tasks at once. Office tasks stand alone.
export const markScope = (task) => (task.work_order_id === OFFICE ? taskKey(task) : task.work_order_id);
export const marksKey = (scope) => ["media", "taskMarks", scope];

// `state` is the task as the server just returned it, which saves asking again.
export function taskChanged(task, { photos = [], state } = {}) {
  if (photos.length) patchPhotos(photos, ({ task_links }) => ({ task_links: Math.max(1, task_links || 0) }));
  if (state) client.setQueryData(taskStateKey(task), state);
  else client.invalidateQueries({ queryKey: ["media", "task"] });
  client.invalidateQueries({ queryKey: ["media", "photoTasks"] });
  client.invalidateQueries({ queryKey: ["media", "punchList"] });
  client.invalidateQueries({ queryKey: marksKey(markScope(task)) });
}