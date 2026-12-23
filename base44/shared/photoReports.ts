// Reports about one job: its photos, checklists and proof of finished work. What
// goes into a report is kept here and can change at any time. The PDF is drawn
// on the person's own device, and every one they save is kept as a version.
import { checklistTitle } from './checklistModel.ts';
import { isOperation, summarize, tasksOnJob } from './checklists.ts';
import { standingsOf } from './checklistStanding.ts';
import { keepFirst } from './checklistTasks.ts';
import { describeTask, idsOf, me, readJobs } from './jobTasks.ts';
import { auditMedia, loadJobs, MediaContext } from './mediaContext.ts';
import { linkParts } from './mediaLinks.ts';
import { cleanDescription, describeJob, isDay, MEDIA_LIMITS, mediaError, publicAsset, reportAsFile } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { loadMediaSettings, routeFor } from './mediaSettings.ts';
import { deleteDriveFile } from './mediaStorageDrive.ts';
import { taskMarks } from './mediaTasks.ts';
import { queueCopy, runTransfer } from './mediaTransfers.ts';
import { confirmParts, openParts } from './mediaUploads.ts';
import { list, readAll, unique } from './readAll.ts';
import { judgeEvidence, NEED_FIELDS, taskKey } from './taskEvidence.ts';

const MOST = { sections: 40, photos: 200, pictures: 300 };
const KINDS = ['photos', 'compare', 'checklist', 'tasks', 'text'];
const SWITCHES = ['branding', 'job_info', 'descriptions', 'dates', 'names'];
const line = (value: unknown, most: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const refs = (values: unknown) => unique(list(values).filter(Boolean).map((value) => line(value, 100))).slice(0, 200);

// ---------- what a report may hold ----------

const cleanLook = (raw: any) => ({
  orientation: raw?.orientation === 'landscape' ? 'landscape' : 'portrait',
  per_page: [1, 2, 4, 6].includes(raw?.per_page) ? raw.per_page : 2,
  ...Object.fromEntries(SWITCHES.map((key) => [key, raw?.[key] !== false])),
});

function cleanSection(raw: any) {
  const kind = KINDS.includes(raw?.kind) ? raw.kind : 'text';
  const section = { id: line(raw?.id, 40) || crypto.randomUUID(), kind, title: line(raw?.title, 120), note: cleanDescription(raw?.note) };
  if (kind === 'photos' || kind === 'compare') {
    const photos = new Map(list(raw?.photos).filter((photo) => idsOf([photo?.id]).length).map((photo) => [photo.id, { id: photo.id, marked: photo.marked !== false, caption: line(photo.caption, 500) }]));
    return { ...section, photos: [...photos.values()].slice(0, kind === 'compare' ? 2 : MOST.photos) };
  }
  if (kind === 'checklist') {
    const show = ['done', 'open'].includes(raw?.show) ? raw.show : 'all';
    return { ...section, checklist_id: idsOf([raw?.checklist_id])[0] || '', show, skip: refs(raw?.skip), with_photos: raw?.with_photos !== false, marked: raw?.marked !== false };
  }
  return kind === 'tasks' ? { ...section, task_ids: refs(raw?.task_ids), marked: raw?.marked !== false } : section;
}

const cleanSections = (raw: unknown): any[] => list(raw).slice(0, MOST.sections).map(cleanSection);
const chosenPhotos = (sections: any[]) => unique(sections.flatMap((section) => list(section.photos).map((photo) => photo.id)));

// ---------- finding things ----------

async function requireOne(ctx: MediaContext, entity: any, asked: unknown, gone: string) {
  const [id] = idsOf([asked]);
  const [row] = id ? await entity.filter({ id, company_id: ctx.companyId }, 'created_date', 1) : [];
  if (!row) throw mediaError(gone, 404);
  return row;
}
const requireReport = (ctx: MediaContext, id: unknown) => requireOne(ctx, ctx.db.PhotoReport, id, 'That report no longer exists.');
const requireFile = (ctx: MediaContext, id: unknown) => requireOne(ctx, ctx.db.PhotoReportFile, id, 'That PDF no longer exists.');

async function reportJob(ctx: MediaContext, asked: unknown) {
  const [id] = idsOf([asked]);
  const job = id && (await readJobs(ctx, [id])).get(id);
  if (!job) throw mediaError('That job could not be found.', 404);
  return job;
}

const readPictures = (ctx: MediaContext, jobId: string, ids: string[]) =>
  (ids.length ? readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, work_order_id: jobId, status: 'ready' }) : Promise.resolve([] as any[]));

// Quote settings belong to the company this app was first set up for.
async function letterhead(ctx: MediaContext) {
  const [row] = ctx.companyId === ctx.defaultCompanyId ? await ctx.db.QuoteDefaults.list('-created_date', 1) : [];
  const detail = (key: string) => line(row?.[key], 300);
  return {
    name: detail('company_name') || ctx.companyName, logo_url: detail('company_logo_url'), accent: detail('quote_accent_color'), address: detail('company_address'),
    phone: detail('company_phone'), email: detail('company_email'), website: detail('company_website'), license: detail('company_license'),
  };
}

const mine = (ctx: MediaContext, email: string) => ctx.can.manage_templates || (Boolean(email) && email === me(ctx).email);
const describeFile = (ctx: MediaContext, { id, version, title, pages, size_bytes, made_by_name, made_at, made_by_email }: any) =>
  ({ id, version, title, pages, size_bytes, made_by_name, made_at, removable: mine(ctx, made_by_email) });
const describeReport = ({ id, title, look, sections, revision, saved_by_name, saved_at }: any) =>
  ({ id, title, look: cleanLook(look), sections: list(sections), revision, saved_by_name, saved_at });

// ---------- putting one together ----------

const LISTED = ['id', 'work_order_id', 'title', 'last_file', 'saved_by_name', 'saved_at'];

export async function listReports(ctx: MediaContext, body: any) {
  const [jobId] = idsOf([body?.work_order_id]);
  const query = { company_id: ctx.companyId, ...(jobId ? { work_order_id: jobId } : {}) };
  const page = await ctx.db.PhotoReport.filter(query, { sort: '-saved_at', limit: 50, cursor: body?.cursor || null, fields: LISTED });
  const jobs = await loadJobs(ctx, page.items.map((row: any) => row.work_order_id));
  return {
    reports: page.items.filter((row: any) => jobs.has(row.work_order_id) && !jobs.get(row.work_order_id).deleted).map((row: any) => {
      const { id, title, last_file, saved_by_name, saved_at } = row;
      return { id, title, last_file: last_file || null, saved_by_name, saved_at, job: { id: row.work_order_id, ...describeJob(jobs.get(row.work_order_id)) } };
    }),
    next_cursor: page.has_more ? page.next_cursor : null,
  };
}

// A report that was saved, or what is needed to start one: the photos already
// picked for it, and the checklists and tasks on the job that could go in.
export async function openReport(ctx: MediaContext, body: any) {
  const row = body?.report_id ? await requireReport(ctx, body.report_id) : null;
  const job = await reportJob(ctx, row ? row.work_order_id : body?.work_order_id);
  const report = row ? describeReport(row) : { title: '', look: cleanLook(null), sections: cleanSections(body?.sections) };
  const [assets, checklists, { marks }, files, company] = await Promise.all([
    readPictures(ctx, job.id, chosenPhotos(report.sections)),
    readAll(ctx.db.JobChecklist, { company_id: ctx.companyId, work_order_id: job.id, deleted: { $ne: true } }),
    taskMarks(ctx, { work_order_ids: [job.id] }) as Promise<{ marks: Record<string, any> }>,
    row ? ctx.db.PhotoReportFile.filter({ company_id: ctx.companyId, report_id: row.id, status: 'ready' }, '-version', 200) : [],
    letterhead(ctx),
  ]);
  const standings = await standingsOf(ctx.db, checklists, new Map([[job.id, job]]));
  // Filling in a checklist is shown by the checklist itself.
  const proven = list(job.notes).filter((task) => task?.id).map((task) => describeTask(task, job))
    .filter((task) => marks[taskKey(task)] && !marks[taskKey(task)].lines.some((need: any) => need.key === 'checklist'));
  return {
    report,
    job: { id: job.id, ...describeJob(job) },
    company,
    photos: await publicWithTiles(ctx, assets),
    checklists: checklists.map((one) => {
      const view = standings.get(one.id);
      const { id, status, done, total } = summarize(one, job, view);
      const parts = list(one.definition?.sections).filter((part) => view.sections[part.id]?.active).map((part) => ({ id: part.id, title: part.title || 'Untitled' }));
      return { id, title: checklistTitle(one), status, done, total, parts };
    }),
    tasks: proven.map((task) => ({ task_id: task.task_id, text: task.text, completed: task.completed, photos: marks[taskKey(task)].photos })),
    files: files.map((file: any) => describeFile(ctx, file)),
    can: { remove: !row || mine(ctx, row.added_by_email) },
  };
}

async function checklistParts(ctx: MediaContext, job: any, ids: string[]) {
  if (!ids.length) return {};
  const [rows, links] = await Promise.all([
    readAll(ctx.db.JobChecklist, { id: { $in: ids }, company_id: ctx.companyId, work_order_id: job.id, deleted: { $ne: true } }),
    readAll(ctx.db.MediaChecklistLink, { company_id: ctx.companyId, checklist_id: { $in: ids }, gone: { $ne: true } }, ['media_id', 'checklist_id', 'item_id']),
  ]);
  const standings = await standingsOf(ctx.db, rows, new Map([[job.id, job]]));
  return Object.fromEntries(rows.map((row) => {
    const photos: Record<string, string[]> = {};
    for (const link of links) if (link.checklist_id === row.id) photos[link.item_id] = unique([...(photos[link.item_id] || []), link.media_id]);
    const { definition, answers, finished_at, finished_by_name } = row;
    return [row.id, {
      title: checklistTitle(row), status: summarize(row, job, standings.get(row.id)).status, finished_at, finished_by_name, definition, answers: answers || {}, photos, tasks: tasksOnJob(row, job),
    }];
  }));
}

async function taskParts(ctx: MediaContext, job: any, ids: string[]) {
  const tasks = list(job.notes).filter((task) => ids.includes(String(task?.id || ''))).map((task) => describeTask(task, job));
  if (!tasks.length) return [];
  const scope = { company_id: ctx.companyId, work_order_id: job.id, task_id: { $in: tasks.map((task) => task.task_id) } };
  const [links, needs] = await Promise.all([
    readAll(ctx.db.MediaTaskLink, { ...scope, role: { $in: ['before', 'done'] }, gone: { $ne: true } }, ['media_id', 'task_id', 'role']),
    readAll(ctx.db.TaskRequirement, scope, NEED_FIELDS),
  ]);
  const judged = await judgeEvidence(ctx.db, needs);
  return tasks.map((task) => {
    const need = needs.find((row) => row.task_id === task.task_id);
    const { number } = need?.rules || {};
    const { task_id, text, completed, assigned_to, due_date } = task;
    return {
      task_id, text, completed, assigned_to, due_date,
      note: String(need?.answers?.note || ''),
      reading: number && Number.isFinite(need.answers?.number) ? { label: number.label, value: [need.answers.number, number.unit].filter((part) => part !== '' && part !== undefined).join(' ') } : null,
      missing: need && !need.overridden ? (judged.get(taskKey(task)) || []).filter((one) => !one.met).map((one) => one.label) : [],
      photos: ['before', 'done'].flatMap((role) => unique(links.filter((link) => link.task_id === task_id && link.role === role).map((link) => link.media_id)).map((id) => ({ id, role }))),
    };
  });
}

// Everything the PDF needs, as it is on the job right now. The sections come
// from the screen, so a preview shows changes that aren't saved yet.
export async function reportParts(ctx: MediaContext, body: any) {
  const job = await reportJob(ctx, body?.work_order_id);
  const sections = cleanSections(body?.sections);
  const [checklists, tasks, company] = await Promise.all([
    checklistParts(ctx, job, unique(sections.map((section) => section.checklist_id).filter(Boolean))),
    taskParts(ctx, job, unique(sections.flatMap((section) => section.task_ids || []))),
    letterhead(ctx),
  ]);
  const shown = sections.filter((section) => section.with_photos).flatMap((section) => Object.values(checklists[section.checklist_id]?.photos || {}).flat());
  const ids = unique([...chosenPhotos(sections), ...shown, ...tasks.flatMap((task) => task.photos.map((photo) => photo.id))]);
  if (ids.length > MOST.pictures) throw mediaError(`This report has ${ids.length} photos in it. One PDF can hold ${MOST.pictures}, so leave some out or split it in two.`, 413);
  const assets = await readPictures(ctx, job.id, ids);
  return { job: { id: job.id, ...describeJob(job) }, company, checklists, tasks, photos: Object.fromEntries(assets.map((asset) => [asset.id, publicAsset(asset)])) };
}

export async function saveReport(ctx: MediaContext, body: any) {
  const known = body?.report_id ? await requireReport(ctx, body.report_id) : null;
  const job = await reportJob(ctx, known ? known.work_order_id : body?.work_order_id);
  const title = line(body?.title, 120);
  if (!title) throw mediaError('Give the report a title.');
  const { email, name } = me(ctx);
  const values = { title, look: cleanLook(body?.look), sections: cleanSections(body?.sections), saved_by_name: name, saved_at: new Date().toISOString() };
  if (known) {
    const saved = await ctx.db.PhotoReport.updateMany({ id: known.id, company_id: ctx.companyId, revision: Number(body?.revision) || 0 }, { $set: { ...values, revision: known.revision + 1 } });
    if (saved?.updated !== 1) throw mediaError(`${known.saved_by_name || 'Someone'} changed this report while you were working on it. Open it again.`, 409);
    return { report: describeReport(await requireReport(ctx, known.id)) };
  }
  const operation_id = String(body?.operation_id || '');
  if (!isOperation(operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
  const same = { company_id: ctx.companyId, operation_id };
  if (!(await ctx.db.PhotoReport.filter(same, 'created_date', 1)).length) {
    await ctx.db.PhotoReport.create({ ...same, work_order_id: job.id, ...values, revision: 1, made: 0, added_by_email: email, added_by_name: name });
    await auditMedia(ctx, 'report_added', `${title} for ${describeJob(job).client_name}`);
  }
  return { report: describeReport((await keepFirst(ctx.db.PhotoReport, same, (row) => row.operation_id)).get(operation_id)) };
}

export async function deleteReport(ctx: MediaContext, body: any) {
  const row = await requireReport(ctx, body?.report_id);
  if (!mine(ctx, row.added_by_email)) throw mediaError(`Only a manager or ${row.added_by_name || 'the person who made it'} can delete this report.`, 403);
  const files = await readAll(ctx.db.PhotoReportFile, { company_id: ctx.companyId, report_id: row.id });
  await ctx.db.PhotoReport.delete(row.id);
  await dropFiles(ctx, files);
  await auditMedia(ctx, 'report_deleted', `${row.title}, with ${files.length} saved PDFs (${row.work_order_id})`);
  return { deleted: row.id };
}

// ---------- the PDFs saved from it ----------

async function dropFiles(ctx: MediaContext, files: any[]) {
  if (!files.length) return;
  const ids = files.map((file) => file.id);
  await ctx.db.PhotoReportFile.deleteMany({ id: { $in: ids }, company_id: ctx.companyId });
  await ctx.db.MediaTransfer.deleteMany({ media_id: { $in: ids }, company_id: ctx.companyId, status: { $ne: 'verified' } });
  const inDrive = files.map((file) => file.objects?.original).filter((object) => object?.provider === 'google_drive' && object.key);
  if (inDrive.length) ctx.defer(Promise.all(inDrive.map((object) => deleteDriveFile(ctx.base44, object.key))));
}

const DAY_MS = 86_400_000;
const MB = 1024 * 1024;

// The browser sends the PDF straight to storage, like a photo. Repeating this
// with the same id continues the same save.
export async function beginReportFile(ctx: MediaContext, body: any) {
  const operation_id = String(body?.operation_id || '');
  if (!isOperation(operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
  const report = await requireReport(ctx, body?.report_id);
  const job = await reportJob(ctx, report.work_order_id);
  const size_bytes = Math.floor(Number(body?.size) || 0);
  const checksum = String(body?.checksum || '').toLowerCase();
  if (size_bytes <= 0 || !/^[0-9a-f]{64}$/.test(checksum)) throw mediaError('The PDF could not be checked before saving. Try again.');
  if (size_bytes > MEDIA_LIMITS.report_bytes) throw mediaError(`This PDF is ${Math.ceil(size_bytes / MB)} MB, and the most that can be saved is ${MEDIA_LIMITS.report_bytes / MB} MB. Leave out some photos or put more on each page.`, 413);
  const same = { company_id: ctx.companyId, operation_id };
  if (!(await ctx.db.PhotoReportFile.filter(same, 'created_date', 1)).length) {
    // Saves that were cut off never became a version, so they are cleared here.
    const before = new Date(Date.now() - DAY_MS).toISOString();
    await dropFiles(ctx, await ctx.db.PhotoReportFile.filter({ company_id: ctx.companyId, report_id: report.id, status: 'uploading', created_date: { $lt: before } }, 'created_date', 20));
    const { email, name } = me(ctx);
    const made_at = new Date().toISOString();
    await ctx.db.PhotoReportFile.create({
      ...same, report_id: report.id, work_order_id: job.id, customer_id: String(job.customer_id || ''), title: report.title, status: 'uploading', pages: Math.max(1, Math.floor(Number(body?.pages) || 1)),
      size_bytes, checksum, objects: {}, made_by_email: email, made_by_name: name, made_at, made_day: isDay(body?.day) ? String(body.day) : made_at.slice(0, 10),
    });
  }
  const row = (await keepFirst(ctx.db.PhotoReportFile, same, (one) => one.operation_id)).get(operation_id);
  if (row.status === 'ready') return { file: describeFile(ctx, row) };
  const targets = await openParts(ctx, await loadMediaSettings(ctx), job, reportAsFile(row), ['original'], ctx.db.PhotoReportFile);
  return { file_id: row.id, target: targets.original };
}

async function nextVersion(ctx: MediaContext, reportId: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { made } = await requireReport(ctx, reportId);
    const taken = await ctx.db.PhotoReport.updateMany({ id: reportId, company_id: ctx.companyId, made }, { $set: { made: made + 1 } });
    if (taken?.updated === 1) return made + 1;
  }
  throw mediaError('Someone else is saving this report too. Try again.', 409);
}

// The list of reports shows the newest PDF of each without reading them all.
async function noteNewest(ctx: MediaContext, reportId: string) {
  const [file] = await ctx.db.PhotoReportFile.filter({ company_id: ctx.companyId, report_id: reportId, status: 'ready' }, '-version', 1);
  const change = file ? { $set: { last_file: { id: file.id, version: file.version, at: file.made_at, by: file.made_by_name } } } : { $unset: { last_file: '' } };
  await ctx.db.PhotoReport.updateMany({ id: reportId, company_id: ctx.companyId }, change);
}

async function copyElsewhere(ctx: MediaContext, file: any) {
  const [settings, job] = await Promise.all([loadMediaSettings(ctx), reportJob(ctx, file.work_order_id)]);
  const { copy_to } = routeFor(ctx, settings, job, 'report');
  if (copy_to) await runTransfer(ctx, await queueCopy(ctx, settings, job, reportAsFile(file), copy_to));
}

export async function finishReportFile(ctx: MediaContext, body: any) {
  const row = await requireFile(ctx, body?.file_id);
  if (row.status === 'ready') return { file: describeFile(ctx, row) };
  const { objects, problems } = await confirmParts(ctx, reportAsFile(row), { original: body?.part }, ['original']);
  if (!objects.original) throw problems.original || mediaError('The PDF has not arrived in storage yet.', 409);
  const version = await nextVersion(ctx, row.report_id);
  const saved = await ctx.db.PhotoReportFile.updateMany({ id: row.id, company_id: ctx.companyId, status: 'uploading' }, { $set: { 'objects.original': objects.original, status: 'ready', version } });
  const file = await requireFile(ctx, row.id);
  if (saved?.updated === 1) {
    await noteNewest(ctx, row.report_id);
    await auditMedia(ctx, 'report_pdf_saved', `${row.title}, version ${version}, ${row.pages} pages (${row.work_order_id})`);
    ctx.defer(copyElsewhere(ctx, file));
  }
  return { file: describeFile(ctx, file) };
}

export async function openReportFile(ctx: MediaContext, body: any) {
  const row = await requireFile(ctx, body?.file_id);
  const link = (await linkParts(ctx, [reportAsFile(row)], 'report'))[row.id];
  if (!link) throw mediaError('This PDF is not available right now.', 502);
  return { url: link.url, file: describeFile(ctx, row) };
}

export async function deleteReportFile(ctx: MediaContext, body: any) {
  const row = await requireFile(ctx, body?.file_id);
  if (!mine(ctx, row.made_by_email)) throw mediaError(`Only a manager or ${row.made_by_name || 'the person who saved it'} can delete this PDF.`, 403);
  await dropFiles(ctx, [row]);
  await noteNewest(ctx, row.report_id);
  await auditMedia(ctx, 'report_pdf_deleted', `${row.title}, version ${row.version} (${row.work_order_id})`);
  return { deleted: row.id };
}