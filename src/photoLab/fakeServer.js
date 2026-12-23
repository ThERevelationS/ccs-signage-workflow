// TEMPORARY test aid, removed once the photo screens are checked.
// Answers photo requests from made-up records held in this tab. The real server
// rules are tested on their own; this only has to answer in the same shape.
import { makeTasks } from "./fakeTasks";
import { makeDb } from "./memoryDb";
import { DOC_ANSWERS } from "./docs";

const id = (letter, number) => `${letter.repeat(12)}${String(number).padStart(12, "0")}`;
const SHOTS = [
  "1441986300917-64674bd600d8", "1555396273-367ea4eb4db5", "1517248135467-4c7edcad34c4", "1534723452862-4c874018d66d", "1604719312566-8912e9227c6a",
  "1528698827591-e19ccd7bc23d", "1497366216548-37526070297c", "1486406146926-c627a92ad1ab", "1504307651254-35680f356dfd", "1541888946425-d81bb19240f5",
];
const picture = (shot, width) => `https://images.unsplash.com/photo-${shot}?w=${width}&q=70&fm=jpg&fit=crop&ar=4:3`;

export const user = {
  id: id("e", 1), email: "alex.rivera@example.com", full_name: "Alex Rivera", role: "admin", company_role: "owner", is_full_admin: true,
  company_id: id("c", 1), company_name: "Lab Signs", status: "active", active: true,
};
const lab = (n, text, more) => ({ id: `task_lab_${n}`, text, timestamp: `2026-12-1${n}T14:00:00Z`, created_by: "Jordan Lee", completed: false, sub_tasks: [], ...more });
const LAB_TASKS = [
  [
    lab(1, "Seal the raceway where it meets the brick", { assigned_to: "Sam Patel", due_date: "2026-12-18" }),
    lab(2, "Replace the cracked face on the letter D", { assigned_to: "Alex Rivera", due_date: "2026-12-29" }),
    { text: "Take down the old banner", timestamp: "2026-12-14T09:00:00Z", created_by: "Jordan Lee", completed: false, sub_tasks: [] },
    lab(4, "Confirm the timer is set for dusk", { completed: true }),
  ],
  [lab(5, "Order the hanging bracket", { depends_on: ["task_lab_6"] }), lab(6, "Measure the bracket holes")],
];
const PEOPLE = [["Alex Rivera", user.email], ["Jordan Lee", "jordan.lee@example.com"], ["Sam Patel", "sam.patel@example.com"]];
export const JOBS = [
  { client_name: "Riverside Dental", title: "Channel letters and monument", est_inv_at: "EST-2041", current_stage: "installation", install_location: "410 Harbor Way, Covington, KY", customer_id: id("d", 1) },
  { client_name: "Oak & Iron BBQ", title: "Blade sign", est_inv_at: "INV-1187", current_stage: "fabrication", install_location: "88 Mill St, Cincinnati, OH", customer_id: id("d", 2) },
  { client_name: "Northgate Auto Group", title: "Pylon reface", est_inv_at: "INV-1203", current_stage: "production", install_location: "2200 Northgate Blvd, Florence, KY", customer_id: id("d", 3) },
  { client_name: "Fairview Elementary", title: "Digital message center", est_inv_at: "EST-2058", current_stage: "permitting", install_location: "15 School Ln, Loveland, OH", customer_id: "" },
].map((job, index) => ({ id: id("b", index + 1), company_id: user.company_id, products: [], completed: false, ...job, notes: LAB_TASKS[index] || [], updated_date: `2026-12-2${index}T12:00:00Z`, created_date: "2026-11-02T12:00:00Z" }));

if (/photoLab=board/.test(window.location.search)) Object.assign(JOBS[0], { is_rider: true, rider_stage: "installation" });

const TAGS = ["Before", "After", "Measurements", "Damage", "Electrical", "Site Survey"];
const two = (value) => String(value).padStart(2, "0");
const makePhotos = (count) => Array.from({ length: count }, (_, index) => {
  const job = JOBS[index % 7 < 4 ? 0 : (index % 3) + 1];
  const [name, email] = PEOPLE[index % PEOPLE.length];
  const taken = new Date(2026, 11, 22 - Math.floor(index / 11), 16 - (index % 9), (index * 13) % 60);
  const shot = SHOTS[index % SHOTS.length];
  const stored = (width) => ({ provider: "app", key: picture(shot, width), status: "stored", size: width * 220, mime: "image/jpeg" });
  return {
    id: id("a", index + 1), operation_id: `lab-${index}`, work_order_id: job.id, client_name: job.client_name, job_title: job.title, job_ref: job.est_inv_at,
    stage: job.current_stage, kind: "photo", status: "ready", file_name: `IMG_${4200 + index}.jpg`, file_ext: "jpg", mime_type: "image/jpeg", size_bytes: 3_400_000 + index * 9000,
    width: 4000, height: 3000, checksum: `sum${index}`, captured_at: taken.toISOString(), captured_day: `2026-12-${two(taken.getDate())}`,
    captured_time: `${two(taken.getHours())}:${two(taken.getMinutes())}`, captured_source: "exif", uploaded_at: taken.toISOString(), uploaded_by_email: email, uploaded_by_name: name,
    tags: TAGS.filter((_tag, place) => (index + place) % 5 === 0), description: index % 4 === 0 ? "Front elevation, looking north from the parking lot." : "",
    ...(index % 2 ? { gps_lat: 39.08 + (index % 9) * 0.004, gps_lng: -84.51 + (index % 7) * 0.005, gps_accuracy_m: 8, gps_source: "exif" } : {}),
    annotated: false, annotation_version: 0, objects: { original: stored(3200), preview: stored(1600), thumb: stored(480) },
  };
});

export const files = new Map();
export const db = makeDb({ MediaAsset: makePhotos(76), WorkOrder: JOBS, GeneralTask: [{ id: id("f", 1), text: "Photograph the shop's new router", company_id: user.company_id, assigned_to: ["Alex Rivera"], stage: "installation", completed: false, sub_tasks: [] }] });
export const calls = [];
const refusal = (message, status, code) => Object.assign(new Error(message), { status, code });

const urlOf = (key) => (files.has(key) ? URL.createObjectURL(files.get(key)) : key);
const link = (object) => ({ url: urlOf(object.key), expires_at: Date.now() + 3600_000 });
const shownPart = (asset, base) => (asset.annotated && asset.objects[`edited_${base}`]?.status === "stored" ? `edited_${base}` : base);
function open({ objects, operation_id: _operation, checksum: _checksum, ...asset }) {
  const parts = Object.fromEntries(Object.entries(objects).filter(([, object]) => object.status === "stored").map(([part, { provider, size }]) => [part, { provider, size }]));
  const thumb = objects[shownPart({ ...asset, objects }, "thumb")];
  return { ...asset, parts, links: thumb ? { thumb: link(thumb) } : {}, has_tile: Boolean(thumb), task_links: db.MediaTaskLink.rows.filter((row) => row.media_id === asset.id).length };
}
const describe = (job) => ({ id: job.id, client_name: job.client_name, job_title: job.title, job_ref: job.est_inv_at, stage: job.current_stage, address: job.install_location });
const jobOf = (workOrderId) => JOBS.find((job) => job.id === workOrderId);
const photo = (mediaId) => db.MediaAsset.rows.find((row) => row.id === mediaId);

function queryFor(filters = {}) {
  const query = { status: filters.deleted ? "deleted" : "ready" };
  if (filters.work_order_id) query.work_order_id = filters.work_order_id;
  if (filters.kind) query.kind = filters.kind;
  if (filters.annotated) query.annotated = true;
  if (filters.people) query.uploaded_by_email = { $in: filters.people };
  if (filters.stages) query.stage = { $in: filters.stages };
  if (filters.tags) query.tags = { $in: filters.tags };
  if (filters.from || filters.to) query.captured_day = { ...(filters.from && { $gte: filters.from }), ...(filters.to && { $lte: filters.to }) };
  if (filters.q) query.$or = ["client_name", "job_title", "job_ref", "file_name", "description", "tags"].map((field) => ({ [field]: { $regex: filters.q, $options: "i" } }));
  return query;
}

let settings = {
  revision: 1, capture: { location: true }, tags: TAGS.map((name) => ({ name, archived: false })),
  storage: { rules: [{ scope: "company", category: "photo_original", provider: "google_drive", copy_to: "" }], folder_template: "Customers/{CustomerName}/{JobNumber}/{MediaCategory}", file_template: "{Date} {Time} {JobNumber}", server_root_key: "", drive_root_id: "root", drive_root_name: "Lab Signs Photos" },
};
const CAN = { upload: true, edit: true, annotate: true, download: true, delete_any: true, move_any: true, manage_tags: true, manage_templates: true, override_tasks: true, manage_storage: true };
const PROVIDERS = [["app", "App storage (private)", true, false], ["google_drive", "Google Drive", true, true], ["shop_server", "Shop server (NAS)", false, true]];
const appTargets = (parts) => Object.fromEntries(parts.map((part) => [part, { method: "app" }]));
const kept = (sent) => Object.fromEntries(Object.entries(sent).map(([part, { key, size }]) => [part, { provider: "app", key, size, status: "stored" }]));

const tasks = makeTasks({ db, open, describe, refusal, user });
const attachSent = async (sent) => {
  for (const { media_id, task } of sent) if (media_id && task) await tasks.attach({ task, ids: [media_id], role: task.role });
};

// The two saves boards use, with the check for missing proof in front.
export const GATEWAYS = {
  fieldHistoryAction: async ({ entity_type, entity_id, next_fields }) => {
    tasks.check(entity_type, await db[entity_type].get(entity_id), next_fields);
    return { success: true, record: await db[entity_type].update(entity_id, next_fields) };
  },
  staffEntityWrite: async ({ entity, op, data, id: target, query, update }) => {
    if (op === "create") return { success: true, record: await db[entity].create(data) };
    tasks.check(entity, await db[entity].get(target), update.$set);
    return { success: true, result: await db[entity].updateMany(query, update) };
  },
  staffDataRead: async ({ entity, id: target, query, sort, limit, skip, entities }) => {
    if (entities) return { entities: Object.fromEntries(await Promise.all(entities.map(async (ask) => [ask.entity, await db[ask.entity].filter(ask.query, ask.sort, ask.limit || 100, ask.skip || 0)]))) };
    if (target) return { item: await db[entity].get(target) };
    return { items: await db[entity].filter(query, sort, limit || 100, skip || 0) };
  },
  listAuthorizedUserDirectory: async () => ({ success: true, viewer: user, users: PEOPLE.map(([full_name, email], index) => ({ id: `u${index}`, full_name, email })) }),
};

const ANSWERS = {
  ...tasks.answers,
  bootstrap: () => ({ can: CAN, company: { name: "Lab Signs", logo_url: "" }, tags: settings.tags.filter((tag) => !tag.archived).map((tag) => tag.name), tag_library: settings.tags, capture: settings.capture, storage: { photos: "Google Drive" } }),
  list: async ({ filters, oldest_first, limit, cursor }) => {
    const query = queryFor(filters);
    const page = await db.MediaAsset.filter(query, { sort: oldest_first ? "captured_at" : "-captured_at", limit, cursor: cursor || null });
    const job = filters?.work_order_id && !cursor ? jobOf(filters.work_order_id) : null;
    return { ...page, items: page.items.map(open), ...(cursor ? {} : { total: await db.MediaAsset.count(query) }), ...(job ? { job: describe(job) } : {}) };
  },
  ids: async ({ filters }) => ({ ids: (await db.MediaAsset.filter(queryFor(filters), "-captured_at", 1000)).map((row) => row.id), truncated: false }),
  people: async () => ({ people: PEOPLE.map(([name, email]) => ({ name, email, count: db.MediaAsset.rows.filter((row) => row.uploaded_by_email === email).length })) }),
  get: ({ media_id }) => {
    const asset = photo(media_id);
    if (!asset) throw refusal("That photo could not be found.", 404);
    return { asset: open(asset), job: describe(jobOf(asset.work_order_id)) };
  },
  links: ({ ids, part }) => ({
    links: Object.fromEntries(ids.map(photo).filter(Boolean).map((asset) => {
      const shown = asset.kind === "video" ? "original" : shownPart(asset, "preview");
      const name = part === "shown" ? shown : part === "marked" ? (shown === "edited_preview" ? shown : "original") : part;
      return [asset.id, { ...link(asset.objects[name]), part: name, name: asset.file_name, size: asset.objects[name].size, captured_at: asset.captured_at }];
    })),
  }),
  tiles: () => ({ tiles: {} }),
  job_summary: async ({ work_order_id }) => {
    const query = queryFor({ work_order_id });
    return { job: describe(jobOf(work_order_id)), total: await db.MediaAsset.count(query), items: (await db.MediaAsset.filter(query, "-captured_at", 8)).map(open) };
  },
  begin_uploads: async ({ items }) => ({
    items: await Promise.all(items.map(async ({ operation_id, work_order_id, parts, name, mime, size, gps, duration, task, ...fields }) => {
      const same = db.MediaAsset.rows.find((row) => row.checksum === fields.checksum && row.work_order_id === work_order_id && row.status === "ready");
      if (same) {
        await attachSent([{ media_id: same.id, task }]);
        return { operation_id, media_id: same.id, state: "duplicate", asset: open(same) };
      }
      const job = jobOf(work_order_id);
      const asset = await db.MediaAsset.create({
        ...fields, operation_id, work_order_id, client_name: job.client_name, job_title: job.title, job_ref: job.est_inv_at, stage: job.current_stage, status: "uploading", file_name: name, mime_type: mime,
        kind: /^video/.test(mime) ? "video" : "photo", size_bytes: size, duration_seconds: duration, uploaded_by_email: user.email, uploaded_by_name: user.full_name, uploaded_at: new Date().toISOString(),
        annotated: false, annotation_version: 0, objects: {}, ...(gps ? { gps_lat: gps.lat, gps_lng: gps.lng } : {}),
      });
      return { operation_id, media_id: asset.id, state: "upload", targets: appTargets(parts) };
    })),
  }),
  complete_uploads: async ({ items }) => {
    for (const { media_id, parts } of items) Object.assign(photo(media_id), { objects: kept(parts), status: "ready" });
    await attachSent(items);
    return { items: items.map(({ operation_id, media_id }) => ({ operation_id, media_id, asset: open(photo(media_id)), missing: [] })) };
  },
  cancel_uploads: () => ({ ok: true }),
  update: async ({ media_id, description, tags }) => ({ asset: open(await db.MediaAsset.update(media_id, { ...(description !== undefined && { description }), ...(tags && { tags }) })) }),
  tag: async ({ ids, add = [], remove = [] }) => {
    for (const tag of add) await db.MediaAsset.updateMany({ id: { $in: ids } }, { $addToSet: { tags: tag } });
    for (const tag of remove) await db.MediaAsset.updateMany({ id: { $in: ids } }, { $pull: { tags: tag } });
    return { ok: true };
  },
  move: async ({ ids, work_order_id }) => {
    const job = jobOf(work_order_id);
    const { updated } = await db.MediaAsset.updateMany({ id: { $in: ids } }, { $set: { work_order_id, client_name: job.client_name, job_title: job.title, job_ref: job.est_inv_at, stage: job.current_stage } });
    return { moved: updated, skipped: 0 };
  },
  delete: async ({ ids, confirmed }) => (!confirmed && db.MediaTaskLink.rows.some((row) => ids.includes(row.media_id)) ? Promise.reject(refusal('This photo is attached to "a task". Deleting it takes it off.', 422, "attached")) : { deleted: (await db.MediaAsset.updateMany({ id: { $in: ids } }, { $set: { status: "deleted", deleted_at: new Date().toISOString(), deleted_by: user.full_name } })).updated, skipped: 0 }),
  restore: async ({ ids }) => ({ restored: (await db.MediaAsset.updateMany({ id: { $in: ids } }, { $set: { status: "ready" } })).updated }),
  annotation_open: ({ media_id, version }) => {
    const asset = photo(media_id);
    const row = db.MediaAnnotation.rows.find((one) => one.media_id === media_id && one.version === (version || asset.annotation_version));
    return { version: asset.annotation_version, document: row?.document || null, links: { original: link(asset.objects.original), preview: link(asset.objects.preview) } };
  },
  annotation_targets: () => ({ targets: appTargets(["edited_preview", "edited_thumb"]) }),
  annotation_save: async ({ media_id, base_version, document, parts }) => {
    const asset = photo(media_id);
    if (base_version !== asset.annotation_version) throw refusal("Jordan Lee saved a newer version while you were editing.", 409, "newer_version");
    const version = base_version + 1;
    await db.MediaAnnotation.create({ media_id, version, document, object_count: document.objects.length, saved_by_name: user.full_name, saved_at: new Date().toISOString() });
    Object.assign(asset, { annotation_version: version, annotated: document.objects.length > 0 || document.adjusted === true, objects: { ...asset.objects, ...kept(parts || {}) }, edited_by_name: user.full_name, edited_at: new Date().toISOString() });
    return { asset: open(asset), version };
  },
  annotation_versions: async ({ media_id }) => ({ current: photo(media_id).annotation_version, versions: (await db.MediaAnnotation.filter({ media_id }, "-version", 50)).map(({ document: _document, ...row }) => row) }),
  settings_get: () => ({
    settings, categories: { photo_original: "Original photos", video_original: "Original videos", preview: "Previews and marked-up copies" },
    folder_tokens: ["CompanyName", "CustomerName", "JobNumber", "JobTitle", "Year", "Month", "Day", "MediaCategory"], file_tokens: ["Date", "Time", "CustomerName", "JobNumber", "Employee", "OriginalName"], limits: { photo_bytes: 50 * 1024 * 1024, video_bytes: 100 * 1024 * 1024 },
    providers: PROVIDERS.map(([key, label, primary, copy]) => ({ key, label, primary, copy, available: true, connected: key !== "shop_server" })),
    server: { online: false, roots: [], last_seen: "2026-11-05T10:00:00Z" }, drive: { email: "photos@example.com", used_bytes: 41e9, limit_bytes: 2e12 },
  }),
  settings_save: ({ storage, capture }) => { settings = { ...settings, revision: settings.revision + 1, storage: { ...settings.storage, ...storage }, capture }; return { settings }; },
  settings_test: ({ provider }) => {
    if (provider === "shop_server") throw refusal("The shop server agent is not connected, so nothing can be saved there yet.", 503);
    return { ok: true, provider, folder: "Lab Signs Photos", revision: settings.revision };
  },
  route_preview: () => ({ policy: "Company rule", primary: { provider: "google_drive", label: "Google Drive", folder: "Customers/Riverside Dental/EST-2041/Photos", name: "2026-12-22 0930 EST-2041 a1b2c3d4.jpg" }, copy: null }),
  tags_save: ({ tags }) => { settings = { ...settings, tags, revision: settings.revision + 1 }; return { tags, revision: settings.revision }; },
  tag_rename: ({ from, to }) => { settings = { ...settings, tags: settings.tags.map((tag) => (tag.name === from ? { ...tag, name: to } : tag)), revision: settings.revision + 1 }; return { tags: settings.tags, revision: settings.revision }; },
  transfers: () => ({ items: [{ id: "t1", media_id: id("a", 1), file_name: "IMG_4200.jpg", size_bytes: 3_400_000, provider: "shop_server", status: "failed", attempts: 5, last_error: "The shop server has been offline since November 5.", folder: "Customers/Riverside Dental", updated_date: "2026-12-21T15:00:00Z", client_name: "Riverside Dental" }], has_more: false, next_cursor: null }),
  transfers_retry: ({ ids }) => ({ items: ids.map((one) => ({ id: one, status: "failed", last_error: "The shop server has been offline since November 5.", attempts: 6 })) }),
};

if (/photoLab=docs/.test(window.location.search)) Object.assign(ANSWERS, DOC_ANSWERS);
let broken = "";
export const failNext = (action) => { broken = action; };

export async function answer(body) {
  calls.push(body.action);
  if (broken === body.action) {
    broken = "";
    throw refusal("Made-up failure for this test.", 503);
  }
  if (!ANSWERS[body.action]) throw refusal(`${body.action} has no made-up answer.`, 400);
  return structuredClone(await ANSWERS[body.action](body));
}