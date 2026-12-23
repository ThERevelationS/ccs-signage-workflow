// The library of checklist templates. Every save is kept as a version, and
// checklists already on jobs keep the copy they started with.
import { allItems, cleanTemplate, countParts, fitsStage, fitsType, templateProblems } from './checklistModel.ts';
import { isOperation } from './checklists.ts';
import { STARTERS } from './checklistStarters.ts';
import { keepFirst } from './checklistTasks.ts';
import { idsOf, me, ours } from './jobTasks.ts';
import { auditMedia, MediaContext } from './mediaContext.ts';
import { mediaError } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { list, readAll, unique } from './readAll.ts';

const SUMMARY = [
  'id', 'name', 'description', 'category', 'status', 'version', 'job_types', 'stages', 'auto_when', 'auto_facts', 'assign', 'due_days', 'counts', 'starter_key', 'saved_by_name', 'saved_at',
];
const JOB_FACTS_READ = [
  'id', 'company_id', 'deleted', 'current_stage', 'project_type', 'products', 'product_1', 'product_2', 'product_3', 'product_4', 'product_5', 'product_6',
];
const byName = (a: any, b: any) => String(a.name).localeCompare(String(b.name));

function mayManage(ctx: MediaContext) {
  if (!ctx.can.manage_templates) throw mediaError('Only a manager can change checklist templates.', 403);
}

async function requireTemplate(ctx: MediaContext, asked: unknown) {
  const [id] = idsOf([asked]);
  const [row] = id ? await ctx.db.ChecklistTemplate.filter({ id, company_id: ctx.companyId }, 'created_date', 1) : [];
  if (!row) throw mediaError('That template no longer exists.', 404);
  return row;
}

// The whole library for a manager. For one job, the templates that can be added
// to it, with the ones meant for that kind of job marked.
export async function listTemplates(ctx: MediaContext, body: any) {
  const [jobId] = idsOf([body?.work_order_id]);
  const active = Boolean(jobId) || !ctx.can.manage_templates;
  const rows = (await readAll(ctx.db.ChecklistTemplate, { company_id: ctx.companyId, ...(active ? { status: 'active' } : {}) }, SUMMARY)).sort(byName);
  if (!jobId) return { templates: rows, ready_made: STARTERS.filter(({ key }) => !rows.some((row) => row.starter_key === key)).map(({ template }) => template.name) };
  const [[job], here] = await Promise.all([
    ctx.db.WorkOrder.filter({ id: jobId }, 'created_date', 1, 0, JOB_FACTS_READ),
    readAll(ctx.db.JobChecklist, { company_id: ctx.companyId, work_order_id: jobId, status: 'open', deleted: { $ne: true } }, ['template_id', 'label']),
  ]);
  if (!job || job.deleted || !ours(ctx, job)) throw mediaError('That job could not be found.', 404);
  return {
    templates: rows.map((row) => ({
      ...row,
      fits: fitsType(row, job) && fitsStage(row, job),
      open_here: here.filter((one) => one.template_id === row.id).map((one) => String(one.label || '')),
    })),
  };
}

async function templateState(ctx: MediaContext, row: any) {
  const ids = unique(allItems(row.definition).flatMap((item) => list(item.examples)));
  const assets = ids.length ? await readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' }) : [];
  const { company_id: _company, operation_id: _operation, created_by: _by, created_by_id: _byId, ...template } = row;
  return { template, examples: Object.fromEntries((await publicWithTiles(ctx, assets)).map((asset: any) => [asset.id, asset])) };
}

export async function openTemplate(ctx: MediaContext, body: any) {
  mayManage(ctx);
  return templateState(ctx, await requireTemplate(ctx, body?.template_id));
}

// Reference photos have to be this company's own.
async function ownExamples(ctx: MediaContext, definition: any) {
  const asked = unique(allItems(definition).flatMap((item) => list(item.examples)));
  if (!asked.length) return definition;
  const found = new Set((await readAll(ctx.db.MediaAsset, { id: { $in: idsOf(asked, 1000) }, company_id: ctx.companyId }, ['id'])).map((asset) => asset.id));
  return { ...definition, sections: definition.sections.map((section: any) => ({ ...section, items: section.items.map((item: any) => (item.examples ? { ...item, examples: item.examples.filter((id: string) => found.has(id)) } : item)) })) };
}

async function keepVersion(ctx: MediaContext, template_id: string, version: number, content: any) {
  const { email, name } = me(ctx);
  await ctx.db.ChecklistTemplateVersion.create({ company_id: ctx.companyId, template_id, version, content, counts: countParts(content.definition), saved_by_email: email, saved_by_name: name, saved_at: new Date().toISOString() });
}

const newer = (row: any) => Object.assign(mediaError(`${row.saved_by_name || 'Someone'} saved this template while you were changing it.`, 409), { code: 'newer' });

async function createTemplate(ctx: MediaContext, operation_id: string, content: any, more: any = {}) {
  const { due_days, ...values } = content;
  const mine = { company_id: ctx.companyId, operation_id };
  const [earlier] = await ctx.db.ChecklistTemplate.filter(mine, 'created_date', 1);
  if (earlier) return earlier;
  await ctx.db.ChecklistTemplate.create({
    ...mine, ...values, ...(typeof due_days === 'number' ? { due_days } : {}), ...more, version: 1, counts: countParts(values.definition), saved_by_name: me(ctx).name, saved_at: new Date().toISOString(),
  });
  const row = (await keepFirst(ctx.db.ChecklistTemplate, mine, (one) => one.operation_id)).get(operation_id);
  await keepVersion(ctx, row.id, 1, content);
  await auditMedia(ctx, 'template_added', row.name);
  return row;
}

export async function saveTemplate(ctx: MediaContext, body: any) {
  mayManage(ctx);
  const content = cleanTemplate(body?.template);
  const status = body?.status === 'active' ? 'active' : 'draft';
  if (!content.name) throw mediaError('Give the template a name.');
  const [problem] = status === 'active' ? templateProblems(content) : [];
  if (problem) throw Object.assign(mediaError(problem.text, 422), { code: 'problems' });
  content.definition = await ownExamples(ctx, content.definition);
  if (!body?.template_id) {
    if (!isOperation(body?.operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
    return templateState(ctx, await createTemplate(ctx, String(body.operation_id), content, { status }));
  }

  const current = await requireTemplate(ctx, body.template_id);
  if (Number(body?.version) !== current.version) throw newer(current);
  const { due_days, ...values } = content;
  const version = current.version + 1;
  const timed = typeof due_days === 'number';
  const $set = { ...values, ...(timed ? { due_days } : {}), status, version, counts: countParts(values.definition), saved_by_name: me(ctx).name, saved_at: new Date().toISOString() };
  const saved = await ctx.db.ChecklistTemplate.updateMany({ id: current.id, company_id: ctx.companyId, version: current.version }, { $set, ...(timed ? {} : { $unset: { due_days: '' } }) });
  if (saved?.updated !== 1) throw newer(await requireTemplate(ctx, current.id));
  await keepVersion(ctx, current.id, version, content);
  await auditMedia(ctx, 'template_saved', `${values.name}, version ${version}${status === current.status ? '' : ` (${status})`}`);
  return templateState(ctx, await requireTemplate(ctx, current.id));
}

export async function setTemplateStatus(ctx: MediaContext, body: any) {
  mayManage(ctx);
  const row = await requireTemplate(ctx, body?.template_id);
  const status = ['draft', 'active', 'archived'].includes(body?.status) ? body.status : '';
  if (!status) throw mediaError('Choose draft, active or archived.');
  const [problem] = status === 'active' ? templateProblems(row) : [];
  if (problem) throw Object.assign(mediaError(`This template isn't ready to use. ${problem.text}`, 422), { code: 'problems' });
  await ctx.db.ChecklistTemplate.updateMany({ id: row.id, company_id: ctx.companyId }, { $set: { status } });
  await auditMedia(ctx, 'template_status', `${row.name}: ${row.status} to ${status}`);
  return { template_id: row.id, status };
}

export async function deleteTemplate(ctx: MediaContext, body: any) {
  mayManage(ctx);
  const row = await requireTemplate(ctx, body?.template_id);
  await ctx.db.ChecklistTemplate.delete(row.id);
  await ctx.db.ChecklistTemplateVersion.deleteMany({ company_id: ctx.companyId, template_id: row.id });
  await auditMedia(ctx, 'template_deleted', row.name);
  return { deleted: row.id };
}

export async function listTemplateVersions(ctx: MediaContext, body: any) {
  mayManage(ctx);
  const row = await requireTemplate(ctx, body?.template_id);
  const versions = await ctx.db.ChecklistTemplateVersion.filter({ company_id: ctx.companyId, template_id: row.id }, '-version', 100, 0, ['version', 'counts', 'saved_by_name', 'saved_at']);
  return { current: row.version, versions };
}

export async function openTemplateVersion(ctx: MediaContext, body: any) {
  mayManage(ctx);
  const row = await requireTemplate(ctx, body?.template_id);
  const [version] = await ctx.db.ChecklistTemplateVersion.filter({ company_id: ctx.companyId, template_id: row.id, version: Number(body?.version) || 0 }, 'created_date', 1);
  if (!version) throw mediaError('That version could not be found.', 404);
  return { version: version.version, content: version.content };
}

// A new draft, from another template or from a checklist that is on a job.
export async function copyTemplate(ctx: MediaContext, body: any) {
  mayManage(ctx);
  if (!isOperation(body?.operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
  let source: any;
  if (body?.checklist_id) {
    const [id] = idsOf([body.checklist_id]);
    const [row] = id ? await ctx.db.JobChecklist.filter({ id, company_id: ctx.companyId }, 'created_date', 1) : [];
    if (!row) throw mediaError('That checklist could not be found.', 404);
    source = { name: row.name, category: row.category, definition: row.definition };
  } else {
    const row = await requireTemplate(ctx, body?.template_id);
    source = { ...row, name: `Copy of ${row.name}`, auto_when: 'never' };
  }
  return templateState(ctx, await createTemplate(ctx, String(body.operation_id), cleanTemplate(source), { status: 'draft' }));
}

// Adds the ready-made templates this company doesn't have. They are ordinary
// templates from then on, and none of them adds itself to a job.
export async function addStarters(ctx: MediaContext) {
  mayManage(ctx);
  const known = new Set((await readAll(ctx.db.ChecklistTemplate, { company_id: ctx.companyId }, ['starter_key'])).map((row) => row.starter_key));
  const missing = STARTERS.filter(({ key }) => !known.has(key));
  for (const { key, template } of missing) await createTemplate(ctx, `ready_made_${key}`, cleanTemplate(template), { status: 'active', starter_key: key });
  return { added: missing.length };
}