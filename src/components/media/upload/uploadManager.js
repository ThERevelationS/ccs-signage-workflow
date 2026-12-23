// One upload queue for the whole app. It keeps running while people move between
// pages, and every photo carries its own id, so a retry never makes a second copy.
import { getSessionUser } from "@/components/auth/EmailGate";
import { errorStatus, errorText, mediaCall } from "../mediaClient";
import { seedTile } from "../tiles";
import { fileProblem, kindOf, prepareFile } from "./prepareFile";
import { sendPart } from "./transport";
import { dropUpload, loadUploads, saveUpload } from "./uploadStore";

const LANES = 3;
const MAX_TRIES = 5;
const STORAGE_PAUSE = 5 * 60_000;

let items = [];
const work = new Map();
const viewers = new Set();
const arrivals = new Set();
let running = 0;
let storage = { until: 0, note: "", timer: null };

const publish = (next) => {
  items = next;
  viewers.forEach((notify) => notify());
};
const patch = (id, values) => publish(items.map((item) => (item.id === id ? { ...item, ...values } : item)));
const find = (id) => items.find((item) => item.id === id);

export const uploadSnapshot = () => items;
export const subscribeUploads = (notify) => { viewers.add(notify); return () => viewers.delete(notify); };
export const onPhotoAdded = (listener) => { arrivals.add(listener); return () => arrivals.delete(listener); };

// Photos that reach a server step at about the same time share one request.
function together(action) {
  let queue = [];
  let timer = null;
  const send = async () => {
    const batch = queue.splice(0, 20);
    timer = queue.length ? setTimeout(send, 0) : null;
    try {
      const { items: answers } = await mediaCall(action, { items: batch.map((entry) => entry.payload) });
      for (const { payload, resolve, reject } of batch) {
        const answer = answers.find((candidate) => candidate.operation_id === payload.operation_id);
        if (!answer) reject(new Error("The server didn't answer for this photo."));
        else if (answer.error) reject(Object.assign(new Error(answer.error), { status: answer.status, code: answer.code }));
        else resolve(answer);
      }
    } catch (error) {
      batch.forEach((entry) => entry.reject(error));
    }
  };
  return (payload) => new Promise((resolve, reject) => {
    queue.push({ payload, resolve, reject });
    timer ||= setTimeout(send, 150);
  });
}
const begin = together("begin_uploads");
const complete = together("complete_uploads");

async function sendAll(id, job, targets) {
  const { parts } = job.prepared;
  const names = Object.keys(targets).filter((part) => parts[part]);
  const total = names.reduce((sum, part) => sum + parts[part].blob.size, 0);
  const measurable = names.every((part) => targets[part].method === "drive");
  const loaded = {};
  let shownAt = 0;
  job.abort = new AbortController();
  const send = (part) => sendPart({
    ...parts[part],
    target: targets[part],
    name: `${id}-${part}.${parts[part].ext}`,
    signal: job.abort.signal,
    onProgress: (share) => {
      loaded[part] = share * parts[part].blob.size;
      if (!measurable || Date.now() - shownAt < 200) return;
      shownAt = Date.now();
      patch(id, { progress: Math.round((Object.values(loaded).reduce((sum, value) => sum + value, 0) / total) * 100) });
    },
  });
  const sent = names.includes("original") ? { original: await send("original") } : {};
  // A small copy that won't upload never holds back the original.
  await Promise.all(names.filter((part) => part !== "original").map(async (part) => {
    const result = await send(part).catch(() => send(part)).catch(() => null);
    if (result) sent[part] = result;
  }));
  return sent;
}

function finish(id, { asset, task_error: problem }, duplicate) {
  const { task } = find(id);
  const thumb = work.get(id)?.prepared?.parts.thumb;
  if (thumb && asset && !asset.annotated) seedTile(asset, thumb.blob);
  work.delete(id);
  dropUpload(id);
  patch(id, { status: duplicate ? "duplicate" : "done", asset, progress: null, error: "" });
  if (asset) arrivals.forEach((listener) => listener({ asset, duplicate, task, problem }));
}

function requeue(matches) {
  publish(items.map((item) => (matches(item) ? { ...item, status: "queued", error: "", progress: null } : item)));
  pump();
}

function resumeStorage() {
  clearTimeout(storage.timer);
  storage = { until: 0, note: "", timer: null };
  requeue((item) => item.status === "storage");
}

function handleProblem(id, job, error) {
  const status = errorStatus(error);
  job.tries += 1;
  if (error.code === "storage" || error.response?.data?.code === "storage") {
    clearTimeout(storage.timer);
    const note = errorText(error);
    storage = { until: Date.now() + STORAGE_PAUSE, note, timer: setTimeout(resumeStorage, STORAGE_PAUSE) };
    patch(id, { status: "storage", error: note, progress: null });
    return;
  }
  const network = !status && !error.local;
  if (network && !navigator.onLine) {
    patch(id, { status: "offline", error: "", progress: null });
    return;
  }
  if ((network || status === 429 || status >= 500) && job.tries < MAX_TRIES) {
    patch(id, { status: "waiting", error: "", progress: null });
    setTimeout(() => requeue((item) => item.id === id && item.status === "waiting"), Math.min(60_000, 3000 * 2 ** job.tries));
    return;
  }
  const message = status === 401 ? "Your sign-in expired. Sign in again, then retry."
    : network ? "The connection kept dropping. Retry when you have a better signal." : errorText(error);
  patch(id, { status: "failed", error: message, progress: null });
}

async function run(id) {
  const job = work.get(id);
  const active = () => work.get(id) === job;
  try {
    job.prepared ||= await prepareFile(job.file, find(id).capture);
    if (!active()) return;
    const { fields, parts } = job.prepared;
    const { jobId, tags, description, thumbUrl, task } = find(id);
    if (!thumbUrl && parts.thumb) patch(id, { thumbUrl: URL.createObjectURL(parts.thumb.blob) });
    const started = await begin({ ...fields, operation_id: id, work_order_id: jobId, tags, description, task, parts: Object.keys(parts) });
    if (!active()) return;
    if (started.state !== "upload") {
      finish(id, started, started.state === "duplicate");
      return;
    }
    patch(id, { status: "uploading", mediaId: started.media_id });
    const sent = await sendAll(id, job, started.targets);
    if (!active()) return;
    patch(id, { status: "processing", progress: null });
    const done = await complete({ media_id: started.media_id, operation_id: id, parts: sent, task });
    if (active()) finish(id, done, false);
  } catch (error) {
    if (active()) handleProblem(id, job, error);
  }
}

function pump() {
  if (Date.now() < storage.until) {
    if (items.some((item) => item.status === "queued")) {
      publish(items.map((item) => (item.status === "queued" ? { ...item, status: "storage", error: storage.note } : item)));
    }
    return;
  }
  while (running < LANES) {
    const next = items.find((item) => item.status === "queued");
    if (!next) return;
    running += 1;
    patch(next.id, { status: "preparing" });
    run(next.id).finally(() => { running -= 1; pump(); });
  }
}

// capture: { takenAt, gps } for photos from the in-app camera.
// task: the task they go on and what they show there. The server attaches them
// as it stores them, so a closed tab can't leave them off.
export function addUploads(files, { job, task, tags = [], description = "", capture = {} }) {
  const owner = getSessionUser()?.email || "";
  const added = [...files].map((file) => {
    const problem = fileProblem(file);
    const item = {
      id: crypto.randomUUID(), owner, jobId: job.id, jobName: job.client_name, name: file.name, kind: kindOf(file), size: file.size,
      task, tags, description, capture, status: problem ? "failed" : "queued", refused: Boolean(problem), error: problem, progress: null, thumbUrl: "",
    };
    if (!problem) {
      work.set(item.id, { file, tries: 0 });
      saveUpload({ id: item.id, owner, item, file });
    }
    return item;
  });
  publish([...items, ...added]);
  pump();
  return added.map((item) => item.id);
}

export function retryUploads() {
  work.forEach((job) => { job.tries = 0; });
  requeue((item) => item.status === "failed" && !item.refused);
  resumeStorage();
}

export function removeUpload(id) {
  const item = find(id);
  const unfinished = work.has(id);
  work.get(id)?.abort?.abort();
  work.delete(id);
  dropUpload(id);
  if (item?.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  publish(items.filter((entry) => entry.id !== id));
  if (unfinished && item.mediaId) mediaCall("cancel_uploads", { ids: [item.mediaId] }).catch(() => {});
}

export const clearFinished = () =>
  items.filter((item) => ["done", "duplicate"].includes(item.status) || item.refused).forEach((item) => removeUpload(item.id));

// Only one tab picks up what was left waiting, and only for the person who
// added it: a shared phone never files one person's photos under another's name.
let restoredFor = "";
const firstTab = () => new Promise((resolve) => {
  if (!navigator.locks) return resolve(true);
  navigator.locks.request("ccs-photo-uploads", { ifAvailable: true }, (lock) => {
    resolve(Boolean(lock));
    return lock ? new Promise(() => {}) : undefined;
  });
});

export async function restoreUploads(email) {
  if (!email || restoredFor === email) return;
  const firstTime = !restoredFor;
  restoredFor = email;
  items.filter((item) => item.owner !== email).forEach((item) => work.delete(item.id));
  publish(items.filter((item) => item.owner === email));
  if (firstTime && !(await firstTab())) return;
  const saved = (await loadUploads()).filter((record) => record.owner === email && !find(record.id));
  if (!saved.length) return;
  saved.forEach((record) => work.set(record.id, { file: record.file, tries: 0 }));
  publish([...items, ...saved.map(({ item }) => ({ ...item, status: "queued", error: "", progress: null, thumbUrl: "" }))]);
  pump();
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => requeue((item) => ["offline", "waiting"].includes(item.status)));
}