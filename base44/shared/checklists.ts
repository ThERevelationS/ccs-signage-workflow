// Checklists on jobs: adding one, filling it in, finishing it. A checklist keeps
// its own copy of the template it came from, so later edits there never reach it.
import { allItems, checklistTitle, cleanAnswer, COVER, holdsMedia, isQuestion, needsFilling, presetAnswers } from './checklistModel.ts';
import { standingsOf } from './checklistStanding.ts';
import { assignTo, dayAfter, dropNeeds, Given, isStarted, keepFirst, settleTasks, staffFor, tasksWithPhotos } from './checklistTasks.ts';
import { changeTasks, describeTask, idsOf, me, readJobs } from './jobTasks.ts';
import { auditMedia, jobStamp, MediaContext } from './mediaContext.ts';
import { cleanDescription, describeJob, mediaError } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { list, readAll, unique } from './readAll.ts';

const NO_FINISH = { finished_at: '', finished_by_name: '', exception: '' };
const line = (value: unknown, most: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const lower = (value: unknown) => line(value, 200).toLowerCase();
export const isOperation = (value: unknown) => /^[\w-]{12,80}$/.test(String(value || ''));

// ---------- reading one ----------

async function requireChecklist(ctx: MediaContext, asked: unknown, changing = false) {
  const [id] = idsOf([asked]);
  const [row] = id ? await ctx.db.JobChecklist.filter({ id, company_id: ctx.companyId, deleted: { $ne: true } }, 'created_date', 1) : [];
  if (!row) throw mediaError('This checklist is no longer on the job.', 404);
  if (changing && row.status === 'done') throw mediaError('This checklist is finished. Reopen it to change something.', 409);
  return row;
}

async function jobOf(ctx: MediaContext, row: any) {
  const job = (await readJobs(ctx, [row.work_order_id])).get(row.work_order_id);
  if (!job) throw mediaError('The job this checklist is on was deleted.', 404);
  return job;
}

const coverOn = (row: any, job: any) => list(job.notes).find((task) => String(task?.id) === row.task_ids?.[COVER]);

// The checklist and the task for filling it in are finished together. If only
// one of the two was saved, the task on the job is what counts.
async function matchCover(ctx: MediaContext, row: any, job: any) {
  const cover = coverOn(row, job);
  if (!cover || (cover.completed === true) === (row.status === 'done')) return row;
  const values = cover.completed ? { status: 'done', finished_at: new Date().toISOString() } : { status: 'open' };
  await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId }, { $set: values, ...(cover.completed ? {} : { $unset: NO_FINISH }) });
  return { ...row, ...(cover.completed ? {} : { finished_at: undefined, finished_by_name: undefined, exception: undefined }), ...values };
}

// Opening one also finishes whatever an interrupted request left undone.
async function loadChecklist(ctx: MediaContext, asked: unknown, changing = false) {
  const found = await requireChecklist(ctx, asked);
  const job = await jobOf(ctx, found);
  const matched = await matchCover(ctx, found, job);
  if (changing && matched.status === 'done') throw mediaError('This checklist is finished. Reopen it to change something.', 409);
  const row = await settleTasks(ctx, matched, job);
  return { row, job: row === matched ? job : await jobOf(ctx, row) };
}

const mayRemove = (ctx: MediaContext, row: any) => ctx.can.manage_templates || (Boolean(row.added_by_email) && row.added_by_email === me(ctx).email);

const SHOWN = [
  'id', 'work_order_id', 'template_id', 'template_version', 'name', 'label', 'category', 'status', 'answers', 'gaps', 'due_date', 'source',
  'added_by_name', 'added_at', 'last_activity_at', 'finished_at', 'finished_by_name', 'exception',
];
const brief = (row: any) => Object.fromEntries(SHOWN.filter((field) => row[field] !== undefined && row[field] !== null).map((field) => [field, row[field]]));

export const tasksOnJob = (row: any, job: any) => Object.fromEntries(Object.entries(row.task_ids || {}).map(([item, id]) => {
  const task = list(job.notes).find((one) => String(one?.id) === id);
  return [item, task ? describeTask(task, job) : { removed: true }];
}));

async function checklistState(ctx: MediaContext, row: any, job: any) {
  const links = await readAll(ctx.db.MediaChecklistLink, { company_id: ctx.companyId, checklist_id: row.id, gone: { $ne: true } }, ['media_id', 'item_id', 'linked_at', 'created_date']);
  const examples = unique(allItems(row.definition).flatMap((item) => list(item.examples)));
  const ids = unique([...links.map((link) => link.media_id), ...examples]);
  const assets = ids.length ? await readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' }) : [];
  const shown = new Map((await publicWithTiles(ctx, assets)).map((asset: any) => [asset.id, asset]));
  const photos: Record<string, any[]> = {};
  for (const { item_id, media_id } of links) {
    const held = (photos[item_id] ||= []);
    if (shown.has(media_id) && !held.some((asset) => asset.id === media_id)) held.push(shown.get(media_id));
  }
  return {
    checklist: { ...brief(row), definition: row.definition },
    job: { id: job.id, ...describeJob(job) },
    photos,
    tasks: tasksOnJob(row, job),
    examples: Object.fromEntries(examples.filter((id) => shown.has(id)).map((id) => [id, shown.get(id)])),
    can: { finish_short: ctx.can.override_tasks, remove: mayRemove(ctx, row), save_template: ctx.can.manage_templates },
  };
}

export async function openChecklist(ctx: MediaContext, body: any) {
  const { row, job } = await loadChecklist(ctx, body?.checklist_id);
  return checklistState(ctx, row, job);
}

// What may have changed after one answer. Small enough to send every time.
async function progress(ctx: MediaContext, id: string) {
  const row = await requireChecklist(ctx, id);
  if (!allItems(row.definition).some((item) => item.kind === 'task')) return { checklist: brief(row) };
  const settled = await settleTasks(ctx, row);
  return { checklist: brief(settled), tasks: tasksOnJob(settled, await jobOf(ctx, settled)) };
}

// ---------- adding one to a job ----------

async function place(ctx: MediaContext, { template, job, operation_id, label = '', lead, due_date, source }: { template: any; job: any; operation_id: string; label?: string; lead: Given; due_date: string; source: string }) {
  const { email, name } = me(ctx);
  const now = new Date().toISOString();
  const { stage: _stage, ...stamp } = jobStamp(job);
  await ctx.db.JobChecklist.create({
    ...stamp, company_id: ctx.companyId, operation_id, template_id: template.id, template_version: template.version, name: template.name, label, category: template.category || '',
    status: 'open', definition: template.definition, answers: presetAnswers(template.definition), task_ids: {}, gaps: {}, lead, ...(due_date ? { due_date } : {}),
    source, added_by_email: email, added_by_name: name || 'Automation', added_at: now, last_activity_at: now, deleted: false,
  });
  const row = (await keepFirst(ctx.db.JobChecklist, { company_id: ctx.companyId, operation_id }, (one) => one.operation_id)).get(operation_id);
  return settleTasks(ctx, row);
}

const dueFor = (template: any) => (typeof template.due_days === 'number' ? dayAfter(template.due_days) : '');

// The same checklist can be on a job several times, for separate buildings say,
// as long as each has a name of its own.
async function openTwin(ctx: MediaContext, jobId: string, templateId: string, label: string) {
  const rows = await readAll(ctx.db.JobChecklist, { company_id: ctx.companyId, work_order_id: jobId, template_id: templateId, status: 'open', deleted: { $ne: true } }, ['id', 'label', 'created_date']);
  return rows.sort((a, b) => String(a.created_date).localeCompare(String(b.created_date))).find((row) => lower(row.label) === lower(label));
}
const twinError = (template: any, label: string) =>
  Object.assign(mediaError(`This job already has ${checklistTitle({ name: template.name, label })} open. Give this one a different name to tell them apart.`, 409), { code: 'same' });

// `operation_id` is chosen once by the screen that asks, so a double click or a
// retry answers with the checklist that is already there.
export async function addChecklist(ctx: MediaContext, body: any) {
  const operation_id = String(body?.operation_id || '');
  if (!isOperation(operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
  const [earlier] = await ctx.db.JobChecklist.filter({ company_id: ctx.companyId, operation_id }, 'created_date', 1);
  if (earlier) return openChecklist(ctx, { checklist_id: earlier.id });

  const [jobId, templateId] = [idsOf([body?.work_order_id])[0], idsOf([body?.template_id])[0]];
  const [jobs, [template]] = await Promise.all([
    readJobs(ctx, jobId ? [jobId] : []),
    templateId ? ctx.db.ChecklistTemplate.filter({ id: templateId, company_id: ctx.companyId }, 'created_date', 1) : [],
  ]);
  const job = jobs.get(jobId);
  if (!job) throw mediaError('That job could not be found.', 404);
  if (template?.status !== 'active') throw mediaError('That template is no longer in use. Choose another one.', 409);
  const label = line(body?.label, 80);
  if (await openTwin(ctx, job.id, template.id, label)) throw twinError(template, label);

  const chosen = unique(list(body?.people).map((name) => line(name, 120)).filter(Boolean)).slice(0, 20);
  const staff = chosen.length ? [] : await staffFor(ctx, [template.assign]);
  const lead = chosen.length ? { people: chosen } : assignTo(template.assign, { job, staff, adder: me(ctx).name });
  const due_date = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.due_date || '')) ? String(body.due_date) : body?.due_date === '' ? '' : dueFor(template);
  const row = await place(ctx, { template, job, operation_id, label, lead, due_date, source: 'person' });
  // Someone else may have added the same one at this very moment.
  const first = await openTwin(ctx, job.id, template.id, label);
  if (first && first.id !== row.id) {
    await takeOff(ctx, row, true);
    throw twinError(template, label);
  }
  await auditMedia(ctx, 'checklist_added', `${checklistTitle(row)} to ${describeJob(job).client_name} (${job.id})`);
  return checklistState(ctx, row, await jobOf(ctx, row));
}

// Added by the job itself. Each template does this once per job at most: not
// again when the job comes back to a stage, and not after someone removed it.
export async function addBySelf(ctx: MediaContext, template: any, job: any, source: string) {
  const operation_id = `auto_${template.id}_${job.id}`;
  const known = await ctx.db.JobChecklist.count({ company_id: ctx.companyId, $or: [{ operation_id }, { work_order_id: job.id, template_id: template.id, deleted: { $ne: true } }] });
  if (known) return false;
  const lead = assignTo(template.assign, { job, staff: await staffFor(ctx, [template.assign]), adder: ctx.user.email ? me(ctx).name : '' });
  const row = await place(ctx, { template, job, operation_id, lead, due_date: dueFor(template), source });
  await auditMedia(ctx, 'checklist_added', `${checklistTitle(row)} added itself to ${describeJob(job).client_name} (${job.id})`);
  return true;
}

// ---------- filling it in ----------

function itemOf(row: any, asked: unknown) {
  const item = allItems(row.definition).find((one) => one.id === String(asked || ''));
  if (!isQuestion(item)) throw mediaError('That question is not on this checklist.', 404);
  return item;
}

// Each answer is saved on its own, so two people can fill in one checklist
// together. "Not applicable" keeps what was answered before.
export async function saveAnswer(ctx: MediaContext, body: any) {
  const row = await requireChecklist(ctx, body?.checklist_id, true);
  const item = itemOf(row, body?.item_id);
  const na = item.na === true && body?.na === true;
  const value = holdsMedia(item) ? null : cleanAnswer(item, body?.value);
  const at = new Date().toISOString();
  const path = `answers.${item.id}`;
  const change: any = { $set: { last_activity_at: at } };
  if (na || value !== null) change.$set[path] = { ...(value !== null ? { value } : {}), ...(na ? { na } : {}), by_name: me(ctx).name, at };
  else change.$unset = { [path]: '' };
  const saved = await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId, status: 'open', deleted: { $ne: true } }, change);
  if (saved?.updated !== 1) throw mediaError('This checklist was just finished or taken off the job, so that was not saved.', 409);
  return progress(ctx, row.id);
}

const touch = (ctx: MediaContext, id: string) => ctx.db.JobChecklist.updateMany({ id, company_id: ctx.companyId }, { $set: { last_activity_at: new Date().toISOString() } });

function photoProblem(item: any, row: any, asset: any) {
  if (asset.work_order_id !== row.work_order_id) return 'That photo is on a different job.';
  if (item.kind === 'photo' && asset.kind === 'video') return 'This one needs a photo, not a video.';
  if (item.kind === 'video' && asset.kind !== 'video') return 'This one needs a video.';
  const isNew = asset.captured_source === 'camera' && Date.parse(asset.captured_at) >= Date.parse(row.added_at);
  return item.fresh && !isNew ? 'This one needs a new photo, taken with the camera in this app.' : '';
}

export async function attachToItem(ctx: MediaContext, body: any) {
  const ids = idsOf(body?.ids);
  if (!ids.length) throw mediaError('Choose at least one photo.');
  const row = await requireChecklist(ctx, body?.checklist_id, true);
  const item = itemOf(row, body?.item_id);
  if (!holdsMedia(item)) throw mediaError('This question does not take photos.');
  const [assets, links] = await Promise.all([
    ctx.db.MediaAsset.filter({ id: { $in: ids }, company_id: ctx.companyId, status: 'ready' }, 'created_date', ids.length, 0, ['id', 'work_order_id', 'kind', 'file_name', 'captured_source', 'captured_at']),
    readAll(ctx.db.MediaChecklistLink, { company_id: ctx.companyId, checklist_id: row.id, item_id: item.id, media_id: { $in: ids } }, ['media_id']),
  ]);
  const usable = assets.filter((asset: any) => !photoProblem(item, row, asset));
  if (!usable.length) throw mediaError(assets.length ? photoProblem(item, row, assets[0]) : 'Those photos are not available.', 422);
  const present = new Set(links.map((link) => link.media_id));
  const fresh = usable.filter((asset: any) => !present.has(asset.id));
  if (fresh.length) {
    const { email, name } = me(ctx);
    const chosen = fresh.map((asset: any) => asset.id);
    await ctx.db.MediaChecklistLink.bulkCreate(chosen.map((media_id: string) => ({
      company_id: ctx.companyId, media_id, work_order_id: row.work_order_id, checklist_id: row.id, item_id: item.id, gone: false, linked_by_email: email, linked_by_name: name, linked_at: new Date().toISOString(),
    })));
    for (const tag of list(item.tags)) await ctx.db.MediaAsset.updateMany({ id: { $in: chosen }, company_id: ctx.companyId }, { $addToSet: { tags: tag } });
    await touch(ctx, row.id);
    await auditMedia(ctx, 'attached_to_checklist', `${checklistTitle(row)}, ${item.title}: ${fresh.map((asset: any) => asset.file_name).slice(0, 20).join(', ')}`);
  }
  return { ...await progress(ctx, row.id), attached: usable.map((asset: any) => asset.id), skipped: ids.length - usable.length };
}

export async function detachFromItem(ctx: MediaContext, body: any) {
  const ids = idsOf(body?.ids);
  if (!ids.length) throw mediaError('Choose at least one photo.');
  const row = await requireChecklist(ctx, body?.checklist_id, true);
  const item = itemOf(row, body?.item_id);
  await ctx.db.MediaChecklistLink.deleteMany({ company_id: ctx.companyId, checklist_id: row.id, item_id: item.id, media_id: { $in: ids } });
  await touch(ctx, row.id);
  await auditMedia(ctx, 'detached_from_checklist', `${checklistTitle(row)}, ${item.title}: ${ids.slice(0, 40).join(', ')}`);
  return progress(ctx, row.id);
}

// ---------- finishing, reopening, removing ----------

const tickCover = (ctx: MediaContext, row: any, completed: boolean) => changeTasks(ctx, row.work_order_id, (tasks) => {
  const mine = (task: any) => String(task?.id) === row.task_ids?.[COVER];
  return tasks.some((task) => mine(task) && (task.completed === true) !== completed) ? tasks.map((task) => (mine(task) ? { ...task, completed } : task)) : null;
});

// A manager can finish one with things missing, for a reason that stays on it.
export async function finishChecklist(ctx: MediaContext, body: any) {
  const { row, job } = await loadChecklist(ctx, body?.checklist_id, true);
  const { missing } = (await standingsOf(ctx.db, [row], new Map([[job.id, job]]))).get(row.id);
  const at = new Date().toISOString();
  const { name } = me(ctx);
  let exception: any = null;
  if (missing.length) {
    const reason = cleanDescription(body?.reason).slice(0, 500);
    if (!reason) throw Object.assign(mediaError(`${missing.length === 1 ? '1 thing is' : `${missing.length} things are`} still missing on this checklist.`, 422), { code: 'evidence' });
    if (!ctx.can.override_tasks) throw mediaError('Only a manager can finish a checklist with things missing.', 403);
    if (reason.length < 4) throw mediaError('Say why it can be finished like this.');
    const titles = new Map(allItems(row.definition).map((item) => [item.id, item.title]));
    exception = { reason, missing: missing.map((id: string) => titles.get(id)), by_name: name, at };
  }
  await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId }, { $set: { status: 'done', finished_at: at, finished_by_name: name, last_activity_at: at, ...(exception ? { exception } : {}) } });
  await tickCover(ctx, row, true);
  await auditMedia(ctx, 'checklist_finished', `${checklistTitle(row)} for ${row.client_name}${exception ? `, without: ${exception.missing.join(', ')}. Reason: ${exception.reason}` : ''}`);
  return openChecklist(ctx, { checklist_id: row.id });
}

export async function reopenChecklist(ctx: MediaContext, body: any) {
  const row = await requireChecklist(ctx, body?.checklist_id);
  await tickCover(ctx, row, false);
  await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId }, { $set: { status: 'open', last_activity_at: new Date().toISOString() }, $unset: NO_FINISH });
  await auditMedia(ctx, 'checklist_reopened', `${checklistTitle(row)} for ${row.client_name}`);
  return openChecklist(ctx, { checklist_id: row.id });
}

// Takes its open tasks along. Finished ones, and ones someone has started on,
// stay behind as ordinary tasks. Its photos always stay with the job.
async function takeOff(ctx: MediaContext, row: any, forGood = false) {
  const ids: Record<string, string> = row.task_ids || {};
  const photographed = await tasksWithPhotos(ctx, row.work_order_id, Object.values(ids));
  let taken: string[] = [];
  await changeTasks(ctx, row.work_order_id, (tasks) => {
    const here = new Map(tasks.map((task) => [String(task?.id || ''), task]));
    const goes = (key: string) => {
      const task = here.get(ids[key]);
      return !task || (key === COVER ? task.completed !== true : !isStarted(task) && !photographed.has(ids[key]));
    };
    taken = Object.keys(ids).filter(goes);
    const gone = new Set(taken.map((key) => ids[key]));
    const kept = tasks.filter((task) => !gone.has(String(task?.id || '')));
    return kept.length < tasks.length ? kept : null;
  });
  await dropNeeds(ctx, row.work_order_id, taken.map((key) => ids[key]));
  if (forGood) {
    await ctx.db.JobChecklist.delete(row.id);
    return;
  }
  const $unset = Object.fromEntries(taken.flatMap((key) => [[`task_ids.${key}`, ''], [`gaps.${key}`, '']]));
  await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId }, {
    $set: { deleted: true, deleted_at: new Date().toISOString(), deleted_by: me(ctx).name }, ...(taken.length ? { $unset } : {}),
  });
}

export async function removeChecklist(ctx: MediaContext, body: any) {
  const row = await requireChecklist(ctx, body?.checklist_id);
  if (!mayRemove(ctx, row)) throw mediaError(`Only a manager or ${row.added_by_name || 'the person who added it'} can take this off the job.`, 403);
  await jobOf(ctx, row);
  await takeOff(ctx, row);
  await auditMedia(ctx, 'checklist_removed', `${checklistTitle(row)} from ${row.client_name} (${row.work_order_id})`);
  return { removed: row.id, work_order_id: row.work_order_id };
}

export async function restoreChecklist(ctx: MediaContext, body: any) {
  const [id] = idsOf([body?.checklist_id]);
  const [row] = id ? await ctx.db.JobChecklist.filter({ id, company_id: ctx.companyId, deleted: true }, 'created_date', 1) : [];
  if (!row || !mayRemove(ctx, row)) throw mediaError('That checklist could not be brought back.', 404);
  await ctx.db.JobChecklist.updateMany({ id, company_id: ctx.companyId }, { $set: { deleted: false }, $unset: { deleted_at: '', deleted_by: '' } });
  await auditMedia(ctx, 'checklist_restored', `${checklistTitle(row)} on ${row.client_name} (${row.work_order_id})`);
  return openChecklist(ctx, { checklist_id: id });
}

// ---------- many at once ----------

export function summarize(row: any, job: any, view: any) {
  const cover = coverOn(row, job);
  const tasks = Object.values(tasksOnJob(row, job)).filter((task: any) => !task.removed && !task.completed) as any[];
  // One that only adds tasks is finished as soon as they are.
  const finished = cover ? cover.completed === true : row.status === 'done' || (!needsFilling(row.definition) && view.total > 0 && !view.missing.length);
  const unassigned = Object.entries(row.gaps || {}).find(([key]) => tasks.some((task) => task.task_id === row.task_ids?.[key] && !task.assigned_to.length));
  return {
    ...brief({ ...row, answers: undefined, gaps: undefined }), status: finished ? 'done' : 'open', done: view.done, total: view.total, percent: view.percent, left: finished ? 0 : view.missing.length,
    missing: finished ? [] : allItems(row.definition).filter((item) => view.missing.includes(item.id)).slice(0, 5).map((item) => item.title),
    assigned_to: cover ? describeTask(cover, job).assigned_to : [], due_date: String(cover ? cover.due_date || '' : row.due_date || ''),
    blocked: tasks.some((task) => task.blocked), gap: finished ? '' : String(unassigned?.[1] || ''), job: { id: job.id, ...describeJob(job) },
  };
}

const PAGE = 100;

// One job's checklists, or the open ones of every job and those just finished.
export async function listChecklists(ctx: MediaContext, body: any) {
  const [jobId] = idsOf([body?.work_order_id]);
  const scope = { company_id: ctx.companyId, deleted: { $ne: true }, ...(jobId ? { work_order_id: jobId } : {}) };
  const [open, done] = await Promise.all([
    ctx.db.JobChecklist.filter({ ...scope, status: 'open' }, '-last_activity_at', PAGE + 1),
    ctx.db.JobChecklist.filter({ ...scope, status: 'done' }, '-finished_at', jobId ? PAGE : 40),
  ]);
  const found = [...open.slice(0, PAGE), ...done];
  const jobs = await readJobs(ctx, unique(found.map((row: any) => row.work_order_id)));
  const rows = found.filter((row: any) => jobs.has(row.work_order_id));
  const standings = await standingsOf(ctx.db, rows, jobs);
  return { checklists: rows.map((row: any) => summarize(row, jobs.get(row.work_order_id), standings.get(row.id))), more: open.length > PAGE };
}

// ---------- photos and what they answer ----------

export async function answersOfPhotos(ctx: MediaContext, ids: string[], extra: any = {}) {
  const links = await readAll(ctx.db.MediaChecklistLink, { company_id: ctx.companyId, media_id: { $in: ids }, ...extra }, ['media_id', 'checklist_id', 'item_id']);
  if (!links.length) return [];
  const rows = await readAll(ctx.db.JobChecklist, { id: { $in: unique(links.map((link) => link.checklist_id)) }, company_id: ctx.companyId, deleted: { $ne: true } }, ['id', 'name', 'label', 'status', 'definition']);
  const known = new Map(rows.map((row) => [row.id, row]));
  return links.flatMap(({ media_id, checklist_id, item_id }) => {
    const row = known.get(checklist_id);
    const item = row && allItems(row.definition).find((one) => one.id === item_id);
    return item ? [{ media_id, checklist_id, item_id, title: item.title, checklist: checklistTitle(row), finished: row.status === 'done' }] : [];
  });
}