// How far along checklists are, worked out from what is on the job right now:
// the answers, the photos attached, and the state of the tasks they added.
import { evaluate } from './checklistModel.ts';
import { list, readAll, unique } from './readAll.ts';

export const taskIdFor = (checklistId: string, itemId: string) => `check_${checklistId}_${itemId}`;

// `jobs` holds jobs the caller already has, including one about to be saved.
export async function standingsOf(db: any, checklists: any[], jobs = new Map<string, any>()): Promise<Map<string, any>> {
  if (!checklists.length) return new Map();
  const unread = unique(checklists.filter((row) => Object.keys(row.task_ids || {}).length && !jobs.has(row.work_order_id)).map((row) => row.work_order_id));
  const [links, found] = await Promise.all([
    readAll(db.MediaChecklistLink, { checklist_id: { $in: checklists.map((row) => row.id) }, gone: { $ne: true } }, ['media_id', 'checklist_id', 'item_id']),
    unread.length ? readAll(db.WorkOrder, { id: { $in: unread } }, ['id', 'notes']) : [],
  ]);
  const known = new Map<string, any>([...jobs, ...found.map((job: any): [string, any] => [job.id, job])]);
  return new Map(checklists.map((row) => {
    const held: Record<string, Set<string>> = {};
    for (const link of links) if (link.checklist_id === row.id) (held[link.item_id] ||= new Set()).add(link.media_id);
    const notes = list(known.get(row.work_order_id)?.notes);
    const tasks = Object.fromEntries(Object.entries(row.task_ids || {}).map(([item, id]) => {
      const task = notes.find((one) => String(one?.id) === id);
      return [item, task ? { completed: task.completed === true } : { removed: true }];
    }));
    // A photo attached twice still counts once.
    const photos = Object.fromEntries(Object.entries(held).map(([item, ids]) => [item, ids.size]));
    return [row.id, evaluate(row.definition, row.answers, { photos, tasks })];
  }));
}