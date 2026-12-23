// Photos on tasks. Tasks stay where they have always lived: on their job, or as
// office tasks. This records which photos belong to which task, where on a photo
// a task is pinned, and what a task needs before it can be finished.
import { cleanNeeds } from './checklistModel.ts';
import { answersOfPhotos, attachToItem } from './checklists.ts';
import { describeTask, idsOf, JOB_FIELDS, me, ours, readJobs, readOfficeTasks, requireTask, short, tasksBehind } from './jobTasks.ts';
import { auditMedia, loadJobs, MediaContext, requireAsset } from './mediaContext.ts';
import { cleanDescription, describeJob, mediaError } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { list, readAll, unique } from './readAll.ts';
import { checkEvidence, judgeEvidence, NEED_FIELDS, needsAnything, OFFICE, taskKey } from './taskEvidence.ts';

const ROLES = ['before', 'done', 'reference'];
const LINK_FIELDS = ['id', 'media_id', 'work_order_id', 'task_id', 'role', 'pin', 'linked_by_name', 'linked_at', 'created_date'];

// ---------- one task and its photos ----------

const scopeOf = (ctx: MediaContext, task: any) => ({ company_id: ctx.companyId, work_order_id: task.work_order_id, task_id: task.task_id });

async function requirementOf(ctx: MediaContext, task: any) {
  const [row] = task.task_id ? await ctx.db.TaskRequirement.filter(scopeOf(ctx, task), '-created_date', 1) : [];
  return row || null;
}

// The task for filling in a checklist is finished from the checklist itself.
const notFromHere = (row: any) => {
  if (row?.rules?.checklist) throw mediaError('This task belongs to a checklist. Open the checklist to finish it.', 409);
};
const mayChangeNeeds = (ctx: MediaContext, row: any) =>
  !row?.rules?.checklist && (!row || !needsAnything(row.rules) || ctx.can.override_tasks || row.set_by_email === me(ctx).email);

async function taskState(ctx: MediaContext, { task, job }: { task: any; job: any }) {
  const [row, links] = await Promise.all([
    requirementOf(ctx, task),
    task.task_id ? readAll(ctx.db.MediaTaskLink, { ...scopeOf(ctx, task), gone: { $ne: true } }, LINK_FIELDS) : [],
  ]);
  const held = new Map<string, any>(links.map((link: any) => [link.media_id, link]));
  const assets = held.size ? await readAll(ctx.db.MediaAsset, { id: { $in: [...held.keys()] }, company_id: ctx.companyId, status: 'ready' }) : [];
  const photos = (await publicWithTiles(ctx, assets)).map((asset: any) => {
    const { role, pin, linked_by_name, linked_at } = held.get(asset.id);
    return { ...asset, role, pin: pin || null, linked_by_name, linked_at };
  });
  const lines = row ? (await judgeEvidence(ctx.db, [row])).get(taskKey(task)) || [] : [];
  return {
    task,
    job: job ? { id: job.id, ...describeJob(job) } : null,
    photos: photos.sort((a: any, b: any) => String(a.captured_at).localeCompare(String(b.captured_at))),
    rules: row?.rules || null,
    answers: row?.answers || {},
    lines,
    met: lines.every((line: any) => line.met),
    override: row?.overridden ? row.override : null,
    can: { override: ctx.can.override_tasks, change_needs: mayChangeNeeds(ctx, row) },
  };
}

export const openTask = async (ctx: MediaContext, body: any) => taskState(ctx, await requireTask(ctx, body?.task));

// Every task on one job, for choosing which one a photo belongs to.
export async function jobTasks(ctx: MediaContext, body: any) {
  const [id] = idsOf([body?.work_order_id]);
  const job = id && (await readJobs(ctx, [id])).get(id);
  if (!job) throw mediaError('That job could not be found.', 404);
  return { job: { id: job.id, ...describeJob(job) }, tasks: list(job.notes).filter((task) => task?.text).map((task) => describeTask(task, job)) };
}

// The proof of finished work can't be taken apart afterwards, except by a manager.
async function protectProof(ctx: MediaContext, task: any) {
  if (!task.completed || ctx.can.override_tasks) return;
  const row = await requirementOf(ctx, task);
  if (needsAnything(row?.rules)) throw mediaError(`${short(task.text)} is finished, and this is its proof. A manager can change it.`, 403);
}

const share = (value: unknown) => Math.min(1, Math.max(0, Number(value)));

// Attaching a photo that is already on the task updates its role or pin, so a
// repeated request never attaches it twice.
export async function attachPhotos(ctx: MediaContext, body: any) {
  const ids = idsOf(body?.ids);
  if (!ids.length) throw mediaError('Choose at least one photo.');
  const { task, job } = await requireTask(ctx, body?.task, true);
  const page = await ctx.db.MediaAsset.filter({ id: { $in: ids }, company_id: ctx.companyId, status: 'ready' }, { limit: ids.length, fields: ['id', 'work_order_id', 'file_name'] });
  const photos = page.items.filter((asset: any) => !job || asset.work_order_id === job.id);
  if (!photos.length) throw mediaError(page.items.length ? 'Those photos are on a different job.' : 'Those photos are not available.', 422);

  const role = ROLES.includes(body?.role) ? body.role : '';
  const pin = Number.isFinite(body?.pin?.x) && Number.isFinite(body?.pin?.y) ? { x: share(body.pin.x), y: share(body.pin.y) } : null;
  const present = new Set((await readAll(ctx.db.MediaTaskLink, { ...scopeOf(ctx, task), media_id: { $in: ids } }, ['media_id'])).map((link) => link.media_id));
  const known = photos.filter((asset: any) => present.has(asset.id)).map((asset: any) => asset.id);
  const fresh = photos.filter((asset: any) => !present.has(asset.id));
  if (known.length && role) await protectProof(ctx, task);
  if (fresh.length) {
    const { email, name } = me(ctx);
    await ctx.db.MediaTaskLink.bulkCreate(fresh.map((asset: any) => ({
      ...scopeOf(ctx, task), media_id: asset.id, role: role || 'reference', ...(pin ? { pin } : {}), gone: false, linked_by_email: email, linked_by_name: name, linked_at: new Date().toISOString(),
    })));
    await auditMedia(ctx, 'attached_to_task', `${short(task.text)}: ${fresh.map((asset: any) => asset.file_name).slice(0, 20).join(', ')} (${role || 'reference'})`);
  }
  if (known.length && (role || pin || body?.pin === null)) {
    const change: any = role || pin ? { $set: { ...(role ? { role } : {}), ...(pin ? { pin } : {}) } } : {};
    if (body?.pin === null) change.$unset = { pin: '' };
    await ctx.db.MediaTaskLink.updateMany({ ...scopeOf(ctx, task), media_id: { $in: known } }, change);
  }
  return { task, attached: photos.map((asset: any) => asset.id), skipped: ids.length - photos.length };
}

export async function detachPhotos(ctx: MediaContext, body: any) {
  const ids = idsOf(body?.ids);
  if (!ids.length) throw mediaError('Choose at least one photo.');
  const { task } = await requireTask(ctx, body?.task);
  await protectProof(ctx, task);
  await ctx.db.MediaTaskLink.deleteMany({ ...scopeOf(ctx, task), media_id: { $in: ids } });
  await auditMedia(ctx, 'detached_from_task', `${short(task.text)}: ${ids.slice(0, 40).join(', ')}`);
  return { task };
}

// Photos taken for a task or a checklist are attached the moment they're stored,
// so a closed tab can't separate a photo from the work it proves. Returns what went wrong,
// by photo: the photo itself is safe either way.
export async function attachStored(ctx: MediaContext, sent: { media_id: string; task: any }[]) {
  const problems = new Map<string, string>();
  const groups = new Map<string, { task: any; ids: string[] }>();
  for (const { media_id, task } of sent) {
    const key = JSON.stringify([task?.work_order_id, task?.task_id, task?.text, task?.role, task?.checklist_id, task?.item_id]);
    if (!groups.has(key)) groups.set(key, { task, ids: [] });
    groups.get(key)!.ids.push(media_id);
  }
  for (const { task, ids } of groups.values()) {
    const attached = task?.checklist_id ? attachToItem(ctx, { ...task, ids }) : attachPhotos(ctx, { task, ids, role: task?.role });
    await attached.catch((error: any) => ids.forEach((id) => problems.set(id, String(error?.message || 'It could not be attached.'))));
  }
  return problems;
}

// ---------- what a task needs ----------

const inWords = (rules: any) => checkEvidence({ rules }, []).map((line) => line.label).join(', ') || 'nothing';

export async function saveTaskNeeds(ctx: MediaContext, body: any) {
  const found = await requireTask(ctx, body?.task, true);
  const { task } = found;
  const row = await requirementOf(ctx, task);
  notFromHere(row);
  const rules = cleanNeeds(body?.rules);
  if (!mayChangeNeeds(ctx, row)) throw mediaError(`Only a manager or ${row.set_by_name || 'the person who set this'} can change what this task needs.`, 403);
  const { email, name } = me(ctx);
  const values = { rules, overridden: false, set_by_email: email, set_by_name: name, set_at: new Date().toISOString() };
  if (row) await ctx.db.TaskRequirement.update(row.id, values);
  else if (needsAnything(rules)) await ctx.db.TaskRequirement.create({ ...scopeOf(ctx, task), ...values, answers: {}, since: task.timestamp || values.set_at });
  await auditMedia(ctx, 'task_needs_changed', `${short(task.text)}: ${inWords(row?.rules)} to ${inWords(rules)}`);
  return taskState(ctx, found);
}

export async function saveTaskAnswers(ctx: MediaContext, body: any) {
  const found = await requireTask(ctx, body?.task);
  const row = await requirementOf(ctx, found.task);
  if (!row) throw mediaError('This task has nothing to fill in.', 404);
  await protectProof(ctx, found.task);
  const number = String(body?.number ?? '').trim() === '' ? null : Number(body.number);
  if (number !== null && !Number.isFinite(number)) throw mediaError('Enter a number.');
  await ctx.db.TaskRequirement.update(row.id, { answers: { note: cleanDescription(body?.note), number, by_name: me(ctx).name, at: new Date().toISOString() } });
  return taskState(ctx, found);
}

// Lets one task be finished without its proof. The reason stays on record.
export async function overrideTaskNeeds(ctx: MediaContext, body: any) {
  if (!ctx.can.override_tasks) throw mediaError('Only a manager can let a task finish without its proof.', 403);
  const found = await requireTask(ctx, body?.task);
  const reason = cleanDescription(body?.reason).slice(0, 500);
  if (reason.length < 4) throw mediaError('Say why this task can be finished without its proof.');
  const row = await requirementOf(ctx, found.task);
  if (!row) throw mediaError('This task already needs nothing.', 404);
  notFromHere(row);
  const { email, name } = me(ctx);
  await ctx.db.TaskRequirement.update(row.id, { overridden: true, override: { reason, by_email: email, by_name: name, at: new Date().toISOString() } });
  await auditMedia(ctx, 'task_needs_overridden', `${short(found.task.text)} may be finished without: ${inWords(row.rules)}. Reason: ${reason}`);
  return taskState(ctx, found);
}

// ---------- one photo and its tasks ----------

// How the marked-up copy was turned, flipped and cropped, so a pin still lands
// on the same spot of it.
async function frameOf(ctx: MediaContext, asset: any) {
  if (!asset.annotated) return null;
  const [row] = await ctx.db.MediaAnnotation.filter({ media_id: asset.id, company_id: ctx.companyId, version: asset.annotation_version }, 'created_date', 1);
  const { rotation = 0, flipped = false, crop = null, width, height } = row?.document || {};
  return width ? { rotation, flipped, crop, width, height } : null;
}

export async function photoTasks(ctx: MediaContext, body: any) {
  const asset = await requireAsset(ctx, body?.media_id);
  const links = await readAll(ctx.db.MediaTaskLink, { company_id: ctx.companyId, media_id: asset.id }, LINK_FIELDS);
  const [tasks, answers, frame] = await Promise.all([tasksBehind(ctx, links), answersOfPhotos(ctx, [asset.id]), frameOf(ctx, asset)]);
  const shown = new Map(links.filter((link) => tasks.has(taskKey(link))).map((link) => [taskKey(link), { ...tasks.get(taskKey(link)), role: link.role, pin: link.pin || null }]));
  return { tasks: [...shown.values()], answers, frame };
}

// ---------- many tasks at once ----------

// Photo counts and needs for the tasks on a board. With `covers`, also a first
// and a latest photo of each task, to see the problem and the fix together.
export async function taskMarks(ctx: MediaContext, body: any) {
  const jobs = [...(await loadJobs(ctx, idsOf(body?.work_order_ids))).keys()];
  const office = idsOf(body?.office_ids);
  const either = [
    ...(jobs.length ? [{ work_order_id: { $in: jobs } }] : []),
    ...(office.length ? [{ work_order_id: OFFICE, task_id: { $in: office } }] : []),
  ];
  if (!either.length) return { marks: {}, covers: {} };
  const scope = { company_id: ctx.companyId, $or: either };
  const [links, rows] = await Promise.all([
    readAll(ctx.db.MediaTaskLink, { ...scope, gone: { $ne: true } }, LINK_FIELDS),
    readAll(ctx.db.TaskRequirement, scope, NEED_FIELDS),
  ]);
  const marks: Record<string, any> = {};
  const markOf = (task: any) => (marks[taskKey(task)] ||= { photos: 0, lines: [], overridden: false, before: '', done: '' });
  const seen = new Set<string>();
  for (const link of links) {
    const mark = markOf(link);
    const key = `${taskKey(link)}:${link.media_id}`;
    if (!seen.has(key)) mark.photos += 1;
    seen.add(key);
    if (link.role === 'done') mark.done = link.media_id;
    else mark.before ||= link.media_id;
  }
  const results = await judgeEvidence(ctx.db, rows);
  for (const row of rows) if (results.has(taskKey(row))) Object.assign(markOf(row), { lines: results.get(taskKey(row)), overridden: row.overridden === true });
  if (body?.covers !== true) return { marks, covers: {} };
  const ids = unique(Object.values(marks).flatMap((mark: any) => [mark.before, mark.done]).filter(Boolean));
  const assets = ids.length ? await readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' }) : [];
  return { marks, covers: Object.fromEntries((await publicWithTiles(ctx, assets)).map((asset: any) => [asset.id, asset])) };
}

const PUNCH_JOBS = 100;

async function jobsWithPhotoTasks(ctx: MediaContext) {
  const groups = await Promise.all([ctx.db.MediaTaskLink, ctx.db.TaskRequirement].map((entity) => entity.aggregate({ query: { company_id: ctx.companyId }, groupBy: 'work_order_id' })));
  const ids = unique(groups.flatMap(({ rows }: any) => (rows || []).map((row: any) => String(row.work_order_id))).filter((id) => id !== OFFICE));
  if (!ids.length) return { jobs: [], more: false };
  const page = await ctx.db.WorkOrder.filter({ id: { $in: ids }, completed: { $ne: true }, deleted: { $ne: true } }, { sort: '-updated_date', limit: PUNCH_JOBS, fields: JOB_FIELDS });
  return { jobs: page.items.filter((job: any) => ours(ctx, job)), more: page.has_more === true };
}

// Every task that has photos or needs proof, on one job or on all the jobs that
// are still open, with a first and a latest photo of each.
export async function punchList(ctx: MediaContext, body: any) {
  const [id] = idsOf([body?.work_order_id]);
  const { jobs, more } = id ? { jobs: [...(await readJobs(ctx, [id])).values()], more: false } : await jobsWithPhotoTasks(ctx);
  if (id && !jobs.length) throw mediaError('That job could not be found.', 404);
  const officeIds = id ? [] : unique((await Promise.all([ctx.db.MediaTaskLink, ctx.db.TaskRequirement]
    .map((entity) => readAll(entity, { company_id: ctx.companyId, work_order_id: OFFICE }, ['task_id'])))).flat().map((row: any) => row.task_id)).slice(-100);
  const [office, { marks, covers }] = await Promise.all([
    readOfficeTasks(ctx, officeIds),
    taskMarks(ctx, { work_order_ids: jobs.map((job: any) => job.id), office_ids: officeIds, covers: true }),
  ]);
  const tasks = [
    ...jobs.flatMap((job: any) => list(job.notes).filter((task) => task?.id).map((task) => ({ ...describeTask(task, job), job: { id: job.id, ...describeJob(job) } }))),
    ...[...office.values()].map((task) => ({ ...describeTask(task, null), job: null })),
  ];
  // Filling in a checklist is followed on the checklist, not here.
  const shown = tasks.filter((task) => marks[taskKey(task)] && !marks[taskKey(task)].lines.some((line: any) => line.key === 'checklist'));
  return { tasks: shown.map((task) => ({ ...task, mark: marks[taskKey(task)] })), covers, more };
}

// ---------- photos that move or go away ----------

// Runs before photos are deleted or moved, so tasks and checklists don't quietly
// lose them. `elsewhere` limits this to the places a move takes them away from.
export async function checkPhotoUses(ctx: MediaContext, ids: string[], act: 'delete' | 'move', confirmed: boolean, elsewhere: any = {}) {
  const [links, answers] = await Promise.all([
    readAll(ctx.db.MediaTaskLink, { company_id: ctx.companyId, media_id: { $in: ids }, gone: { $ne: true }, ...elsewhere }, LINK_FIELDS),
    answersOfPhotos(ctx, ids, { gone: { $ne: true }, ...elsewhere }),
  ]);
  const tasks = await tasksBehind(ctx, links);
  const live = links.filter((link) => tasks.has(taskKey(link)));
  if (!live.length && !answers.length) return;
  if (!ctx.can.override_tasks) {
    for (const link of live) if (link.role !== 'reference') await protectProof(ctx, tasks.get(taskKey(link)));
    const proof = answers.find((answer) => answer.finished);
    if (proof) throw mediaError(`${proof.checklist} is finished, and this is part of it. A manager can change it.`, 403);
  }
  if (confirmed) return;
  const total = ids.length;
  const photos = new Set([...live, ...answers].map((use) => use.media_id)).size;
  const names = unique([...live.map((link) => short(tasks.get(taskKey(link)).text)), ...answers.map((answer) => `the ${answer.checklist} checklist`)]);
  const where = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} other places` : new Intl.ListFormat('en').format(names);
  const which = total === 1 ? 'This photo is' : photos === 1 ? 'One of these photos is' : `${photos} of these photos are`;
  const message = `${which} attached to ${where}. ${act === 'delete' ? 'Deleting' : 'Moving'} ${photos === 1 ? 'it' : 'them'} takes ${photos === 1 ? 'it' : 'them'} off.`;
  throw Object.assign(mediaError(message, 422), { code: 'attached' });
}

const usesOf = (ctx: MediaContext) => [ctx.db.MediaTaskLink, ctx.db.MediaChecklistLink];

export const dropPhotoUses = (ctx: MediaContext, ids: string[], elsewhere: any) =>
  Promise.all(usesOf(ctx).map((links) => links.deleteMany({ company_id: ctx.companyId, media_id: { $in: ids }, ...elsewhere })));

// Photos in the trash stop counting; restoring them brings them back.
export async function hidePhotoUses(ctx: MediaContext, ids: string[], gone: boolean) {
  const match = { company_id: ctx.companyId, media_id: { $in: ids }, gone: gone ? { $ne: true } : true };
  for (const links of usesOf(ctx)) {
    for (let page = await links.updateMany(match, { $set: { gone } }); page?.has_more;) page = await links.updateMany(match, { $set: { gone } });
  }
}