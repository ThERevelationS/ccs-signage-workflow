// Reading and changing the tasks people already have: on their job, or as
// office tasks. Tasks stay there. Photos and checklists only refer to them.
import { JOB_ROLES } from './checklistModel.ts';
import { trackedConditionalSave } from './fieldAudit.ts';
import type { MediaContext } from './mediaContext.ts';
import { mediaError } from './mediaModel.ts';
import { list, unique } from './readAll.ts';
import { OFFICE, taskKey } from './taskEvidence.ts';

export const JOB_FIELDS = [
  'id', 'title', 'client_name', 'customer_id', 'est_inv_at', 'corbridge_invoice_number', 'install_location', 'current_stage', 'deleted',
  'company_id', 'notes', 'created_date', 'updated_date', ...Object.keys(JOB_ROLES),
];

export const idsOf = (values: unknown, most = 100) =>
  unique((Array.isArray(values) ? values : []).filter(Boolean).map(String).filter((id) => /^[\w-]{6,64}$/.test(id))).slice(0, most);
export const ours = (ctx: MediaContext, row: any) => String(row?.company_id || ctx.defaultCompanyId) === ctx.companyId;
export const me = (ctx: MediaContext) => ({ email: String(ctx.user.email || '').toLowerCase(), name: String(ctx.user.full_name || ctx.user.email || '') });
export const short = (text: string) => `"${text.length > 60 ? `${text.slice(0, 57)}...` : text}"`;

export async function readJobs(ctx: MediaContext, ids: string[], fields = JOB_FIELDS) {
  if (!ids.length) return new Map<string, any>();
  const jobs = await ctx.db.WorkOrder.filter({ id: { $in: ids } }, 'created_date', ids.length, 0, fields);
  return new Map<string, any>(jobs.filter((job: any) => ours(ctx, job) && !job.deleted).map((job: any) => [job.id, job]));
}

export async function readOfficeTasks(ctx: MediaContext, ids: string[]) {
  if (!ids.length) return new Map<string, any>();
  const tasks = await ctx.db.GeneralTask.filter({ id: { $in: ids } }, 'created_date', ids.length);
  return new Map<string, any>(tasks.filter((task: any) => ours(ctx, task)).map((task: any) => [task.id, task]));
}

export function describeTask(task: any, job: any) {
  const waitsFor = list(task.depends_on).map(String);
  return {
    work_order_id: job?.id || OFFICE,
    task_id: String(task.id || ''),
    text: String(task.text || ''),
    timestamp: String(task.timestamp || task.created_date || ''),
    completed: task.completed === true,
    assigned_to: unique([task.assigned_to, task.additional_assignees].flat().map((name) => String(name || '').trim()).filter(Boolean)),
    due_date: String(task.due_date || ''),
    stage: String(task.stage || job?.current_stage || ''),
    blocked: task.blocked === true || list(job?.notes).some((other) => waitsFor.includes(String(other?.id)) && other.completed !== true),
    open_steps: list(task.sub_tasks).filter((step) => step?.completed !== true).length,
  };
}

// The tasks behind these links. One that was deleted since is simply left out.
export async function tasksBehind(ctx: MediaContext, links: any[]) {
  const [jobs, office] = await Promise.all([
    readJobs(ctx, unique(links.map((link) => link.work_order_id).filter((id) => id !== OFFICE))),
    readOfficeTasks(ctx, unique(links.filter((link) => link.work_order_id === OFFICE).map((link) => link.task_id))),
  ]);
  const found = new Map<string, any>();
  for (const link of links) {
    const job = jobs.get(link.work_order_id);
    const task = job ? list(job.notes).find((one) => String(one?.id) === link.task_id) : office.get(link.task_id);
    if (task) found.set(taskKey(link), describeTask(task, job));
  }
  return found;
}

// Very old jobs keep their notes as one piece of text.
const tasksOf = (job: any) => (typeof job.notes === 'string' && job.notes.trim()
  ? [{ text: job.notes, timestamp: job.created_date, created_by: 'Unknown', completed: false, sub_tasks: [] }] : list(job.notes));

// Changes a job's task list, starting over when someone else saved the job in
// between. `change` gets the tasks and returns the new list, or null to leave
// it. Returns the job as it stands afterwards.
export async function changeTasks(ctx: MediaContext, jobId: string, change: (tasks: any[], job: any) => any[] | null | Promise<any[] | null>) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const job = (await readJobs(ctx, [jobId])).get(jobId);
    if (!job) throw mediaError('That job could not be found.', 404);
    const notes = await change(tasksOf(job), job);
    if (!notes) return job;
    const saved = await trackedConditionalSave(ctx.base44, 'WorkOrder', job, { notes }, ctx.user).catch((error: any) => {
      if (error?.status !== 409) throw error;
    });
    if (saved) return saved;
  }
  throw mediaError('Someone else is changing this job. Try again.', 409);
}

// Finds the task a person is working on. Tasks added by some older screens have
// no id; `assign` gives such a task one, so photos have something to hold on to.
export async function requireTask(ctx: MediaContext, ref: any, assign = false) {
  const jobId = String(ref?.work_order_id || '');
  const taskId = String(ref?.task_id || '');
  if (!idsOf([jobId === OFFICE ? taskId : jobId]).length) throw mediaError('That task no longer exists.', 404);
  if (jobId === OFFICE) {
    const task = (await readOfficeTasks(ctx, [taskId])).get(taskId);
    if (!task) throw mediaError('That task no longer exists.', 404);
    return { task: describeTask(task, null), job: null };
  }
  // A screen that opened the task before it had an id can still find it after.
  const alike = (task: any) => task?.text === ref?.text && String(task?.timestamp || '') === String(ref?.timestamp || '');
  const pick = (tasks: any[]) => (taskId ? tasks.find((task) => String(task?.id) === taskId) : tasks.find((task) => !task?.id && alike(task)) || tasks.find(alike));
  const naming = `task_${crypto.randomUUID()}`;
  const job = assign && !taskId
    ? await changeTasks(ctx, jobId, (tasks) => {
      const task = pick(tasks);
      return task && !task.id ? tasks.map((one) => (one === task ? { ...task, id: naming } : one)) : null;
    })
    : (await readJobs(ctx, [jobId])).get(jobId);
  if (!job) throw mediaError('That job could not be found.', 404);
  const task = pick(list(job.notes));
  if (!task) throw mediaError('That task is no longer on this job.', 404);
  return { task: describeTask(task, job), job };
}