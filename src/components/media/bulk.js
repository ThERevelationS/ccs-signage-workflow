// Changes to one photo or hundreds, keeping every open gallery in step.
import { queryClientInstance as client } from "@/lib/query-client";
import { mediaCall } from "./mediaClient";
import { dropPhotos, patchPhotos, reloadLists } from "./mediaCache";

const LIMIT = 500;

async function send(action, ids, payload = {}) {
  const totals = {};
  for (let start = 0; start < ids.length; start += LIMIT) {
    const answer = await mediaCall(action, { ids: ids.slice(start, start + LIMIT), ...payload });
    for (const key of ["moved", "deleted", "restored", "skipped"]) totals[key] = (totals[key] || 0) + (Number(answer[key]) || 0);
  }
  return totals;
}

export async function tagPhotos(ids, { add = [], remove = [] }) {
  await send("tag", ids, { add, remove });
  patchPhotos(ids, ({ tags = [] }) => ({ tags: [...tags.filter((tag) => !remove.includes(tag)), ...add.filter((tag) => !tags.includes(tag))] }));
}

export async function movePhotos(ids, job) {
  const result = await send("move", ids, { work_order_id: job.id });
  // Without manager access only a person's own photos move, so ask the server
  // which ones are where instead of guessing.
  if (result.skipped) {
    await reloadLists();
    return result;
  }
  dropPhotos(ids, ([, , scope]) => scope === "all");
  patchPhotos(ids, () => ({ work_order_id: job.id, client_name: job.client_name, job_title: job.job_title, job_ref: job.job_ref, stage: job.stage }));
  client.invalidateQueries({ queryKey: ["media", "list", job.id] });
  return result;
}

export async function deletePhotos(ids) {
  const result = await send("delete", ids);
  if (result.skipped) await reloadLists();
  else dropPhotos(ids);
  return result;
}

export async function restorePhotos(ids) {
  const result = await send("restore", ids);
  await reloadLists();
  return result;
}