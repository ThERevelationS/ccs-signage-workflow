// The tasks a checklist puts on its job: one for filling it in, plus any its
// template asks for. From then on they are ordinary tasks of that job.
import { allItems, checklistTitle, COVER, JOB_ROLES, JOB_STAGES, needsFilling } from './checklistModel.ts';
import { standingsOf, taskIdFor } from './checklistStanding.ts';
import { companyStaff, findPerson, Person } from './companyStaff.ts';
import { changeTasks, me } from './jobTasks.ts';
import type { MediaContext } from './mediaContext.ts';
import { list, readAll } from './readAll.ts';
import { needsAnything } from './taskEvidence.ts';

export type Given = { people: string[]; stage?: string; gap?: string };

const shopDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
export function dayAfter(days: number) {
  const day = new Date(`${shopDay.format(new Date())}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// Two requests at the same moment can both create a row. Each of them keeps the
// oldest, so only one is ever left.
export async function keepFirst(entity: any, query: any, keyOf: (row: any) => string) {
  const rows = (await readAll(entity, query)).sort((a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)));
  const kept = new Map<string, any>();
  for (const row of rows) {
    if (!kept.has(keyOf(row))) kept.set(keyOf(row), row);
    else await entity.delete(row.id).catch((error: any) => { if (error?.status !== 404) throw error; });
  }
  return kept;
}

// ---------- who gets it ----------

export const staffFor = (ctx: MediaContext, assigns: any[]) =>
  (assigns.some((assign) => ['person', 'role'].includes(assign?.to)) ? companyStaff(ctx.db, ctx.companyId, ctx.defaultCompanyId) : Promise.resolve([] as Person[]));

// Turns "the surveyor" into a person on this job. When there is nobody to give
// it to, it says why, so that can be shown instead of quietly skipped.
export function assignTo(assign: any, { job, staff, adder, lead }: { job: any; staff: Person[]; adder: string; lead?: Given }): Given {
  switch (assign?.to) {
    case 'adder': return adder ? { people: [adder] } : { people: [], gap: 'It was added by itself, so there was nobody to give it to.' };
    case 'lead': return { people: lead?.people || [], ...(lead?.stage ? { stage: lead.stage } : {}), ...(lead?.gap ? { gap: lead.gap } : {}) };
    case 'stage': return { people: [], stage: assign.who };
    case 'person': {
      const person = findPerson(staff, assign.who);
      return person ? { people: [person.name] } : { people: [], gap: 'The person this is meant for no longer has an account.' };
    }
    case 'role': {
      const named = String(job?.[assign.who] || '').trim();
      const person = findPerson(staff, named);
      if (person) return { people: [person.name] };
      return { people: [], gap: named ? `${named} is this job's ${JOB_ROLES[assign.who]}, but has no account.` : `This job has no ${JOB_ROLES[assign.who]}.` };
    }
    default: return { people: [] };
  }
}

// ---------- keeping the job's tasks in step ----------

type Plan = { key: string; id: string; text: string; steps: string[]; due: string; rules: any; given: (job: any) => Given };

// What each task needs is stored before the task itself, so there is never a
// moment when it could be ticked without its proof.
async function addNeeds(ctx: MediaContext, row: any, plans: Plan[]) {
  const asking = plans.filter((plan) => needsAnything(plan.rules));
  if (!asking.length) return;
  const mine = { company_id: ctx.companyId, work_order_id: row.work_order_id, task_id: { $in: asking.map((plan) => plan.id) } };
  const held = new Set((await readAll(ctx.db.TaskRequirement, mine, ['task_id'])).map((one) => one.task_id));
  const fresh = asking.filter((plan) => !held.has(plan.id));
  if (!fresh.length) return;
  const { email, name } = me(ctx);
  const now = new Date().toISOString();
  await ctx.db.TaskRequirement.bulkCreate(fresh.map((plan) => ({
    company_id: ctx.companyId, work_order_id: row.work_order_id, task_id: plan.id, rules: plan.rules, answers: {}, since: now, overridden: false, set_by_email: email, set_by_name: name, set_at: now,
  })));
  await keepFirst(ctx.db.TaskRequirement, mine, (one) => one.task_id);
}

function buildTask(row: any, plan: Plan, given: Given, job: any, by: string) {
  const stage = given.stage || job.current_stage;
  return {
    id: plan.id, text: plan.text, timestamp: new Date().toISOString(), created_by: by, completed: false,
    assigned_to: given.people[0] || '', additional_assignees: given.people.slice(1), checklist_context: checklistTitle(row),
    sub_tasks: plan.steps.map((text) => ({ text, completed: false })),
    ...(JOB_STAGES.includes(stage) ? { stage } : {}), ...(plan.due ? { due_date: plan.due } : {}),
  };
}

export const isStarted = (task: any) => task.completed === true || Number(task.actual_hours) > 0 || list(task.sub_tasks).some((step) => step?.completed === true);

export async function tasksWithPhotos(ctx: MediaContext, jobId: string, taskIds: string[]) {
  if (!taskIds.length) return new Set<string>();
  const links = await readAll(ctx.db.MediaTaskLink, { company_id: ctx.companyId, work_order_id: jobId, task_id: { $in: taskIds } }, ['task_id']);
  return new Set<string>(links.map((link) => link.task_id));
}

export const dropNeeds = (ctx: MediaContext, jobId: string, taskIds: string[]) =>
  (taskIds.length ? ctx.db.TaskRequirement.deleteMany({ company_id: ctx.companyId, work_order_id: jobId, task_id: { $in: taskIds } }) : undefined);

// Adds the tasks that belong to the answers given so far, and takes back the
// ones that no longer do, unless someone has already started on them. Every
// task has an id of its own, so repeating this never adds one twice and an
// interrupted request carries on where it stopped.
export async function settleTasks(ctx: MediaContext, row: any, job?: any) {
  if (row.deleted || row.status === 'done') return row;
  const items = allItems(row.definition).filter((item) => item.kind === 'task');
  const known: Record<string, string> = row.task_ids || {};
  const lacksCover = needsFilling(row.definition) && !known[COVER];
  if (!items.length && !lacksCover) return row;
  const view = (await standingsOf(ctx.db, [row], job ? new Map([[job.id, job]]) : undefined)).get(row.id);
  const wanted = items.filter((item) => view.items[item.id].active && !known[item.id]);
  const spare = items.filter((item) => !view.items[item.id].active && known[item.id]);
  if (!lacksCover && !wanted.length && !spare.length) return row;

  const staff = await staffFor(ctx, wanted.map((item) => item.assign));
  const adder = row.added_by_email ? row.added_by_name : '';
  const plans: Plan[] = [
    ...(lacksCover ? [{ key: COVER, text: `Fill in ${checklistTitle(row)}`, steps: [], due: row.due_date || '', rules: { checklist: row.id }, given: () => row.lead || { people: [] } }] : []),
    ...wanted.map((item) => ({
      key: item.id, text: item.title, steps: list(item.steps), due: typeof item.due_days === 'number' ? dayAfter(item.due_days) : '', rules: item.needs,
      given: (current: any) => assignTo(item.assign, { job: current, staff, adder, lead: row.lead }),
    })),
  ].map((plan) => ({ ...plan, id: taskIdFor(row.id, plan.key) }));
  const [photographed] = await Promise.all([tasksWithPhotos(ctx, row.work_order_id, spare.map((item) => known[item.id])), addNeeds(ctx, row, plans)]);

  let gaps: Record<string, string> = {};
  let taken: string[] = [];
  await changeTasks(ctx, row.work_order_id, (tasks, current) => {
    const here = new Map(tasks.map((task) => [String(task?.id || ''), task]));
    gaps = {};
    taken = spare.filter((item) => !here.has(known[item.id]) || (!isStarted(here.get(known[item.id])) && !photographed.has(known[item.id]))).map((item) => item.id);
    const added = plans.filter((plan) => !here.has(plan.id)).map((plan) => {
      const given = plan.given(current);
      if (given.gap) gaps[plan.key] = given.gap;
      return buildTask(row, plan, given, current, me(ctx).name || 'Automation');
    });
    const gone = new Set(taken.map((id) => known[id]));
    const kept = tasks.filter((task) => !gone.has(String(task?.id || '')));
    return added.length || kept.length < tasks.length ? [...kept, ...added] : null;
  });
  await dropNeeds(ctx, row.work_order_id, taken.map((id) => known[id]));

  const added = Object.fromEntries(plans.map((plan) => [plan.key, plan.id]));
  const under = (field: string, values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [`${field}.${key}`, value]));
  const blank = Object.fromEntries(taken.map((id) => [id, '']));
  const change: any = {};
  if (plans.length) change.$set = { ...under('task_ids', added), ...under('gaps', gaps) };
  if (taken.length) change.$unset = { ...under('task_ids', blank), ...under('gaps', blank) };
  if (Object.keys(change).length) await ctx.db.JobChecklist.updateMany({ id: row.id, company_id: ctx.companyId }, change);
  const without = (values: any) => Object.fromEntries(Object.entries(values || {}).filter(([key]) => !taken.includes(key)));
  return { ...row, task_ids: { ...without(known), ...added }, gaps: { ...without(row.gaps), ...gaps } };
}