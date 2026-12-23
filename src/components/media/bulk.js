// Changes to one photo or hundreds, keeping every open gallery in step.
import { queryClientInstance as client } from "@/lib/query-client";
import { errorCode, errorText, mediaCall } from "./mediaClient";
import { dropPhotos, patchPhotos, recheckTasks, reloadLists } from "./mediaCache";

const LIMIT = 500;

// Photos on a task come off it when they move or are deleted. The server says
// so before doing it, and `ask` puts that to the person. Saying no stops there.
async function send(action, ids, payload = {}, ask) {
  const totals = {};
  let confirmed = false;
  for (let start = 0; start < ids.length; start += LIMIT) {
    const request = () => mediaCall(action, { ids: ids.slice(start, start + LIMIT), ...payload, ...(confirmed ? { confirmed } : {}) });
    const answer = await request().catch(async (error) => {
      if (confirmed || !ask || errorCode(error) !== "attached") throw error;
      confirmed = await ask(errorText(error));
      return confirmed ? request() : null;
    });
    if (!answer) return { ...totals, stopped: true };
    for (const key of ["moved", "deleted", "restored", "skipped"]) totals[key] = (totals[key] || 0) + (Number(answer[key]) || 0);
  }
  return totals;
}

export async function tagPhotos(ids, { add = [], remove = [] }) {
  await send("tag", ids, { add, remove });
  patchPhotos(ids, ({ tags = [] }) => ({ tags: [...tags.filter((tag) => !remove.includes(tag)), ...add.filter((tag) => !tags.includes(tag))] }));
}

export async function movePhotos(ids, job, ask) {
  const result = await send("move", ids, { work_order_id: job.id }, ask);
  // Without manager access only a person's own photos move, so ask the server
  // which ones are where instead of guessing.
  if (result.skipped || result.stopped) {
    if (result.moved) await reloadLists();
    return result;
  }
  dropPhotos(ids, ([, , scope]) => scope === "all");
  patchPhotos(ids, () => ({ work_order_id: job.id, client_name: job.client_name, job_title: job.job_title, job_ref: job.job_ref, stage: job.stage }));
  client.invalidateQueries({ queryKey: ["media", "list", job.id] });
  return result;
}

export async function deletePhotos(ids, ask) {
  const result = await send("delete", ids, {}, ask);
  if (!result.skipped && !result.stopped) dropPhotos(ids);
  else if (result.deleted) await reloadLists();
  return result;
}

export async function restorePhotos(ids) {
  const result = await send("restore", ids);
  recheckTasks();
  await reloadLists();
  return result;
}