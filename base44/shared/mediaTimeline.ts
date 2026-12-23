// Everything recorded about one job, newest first: photos, videos, checklist
// answers, task updates and notes, each from where it already lives.
import { allItems, checklistTitle } from './checklistModel.ts';
import { idsOf, ours } from './jobTasks.ts';
import { loadJobs, MediaContext } from './mediaContext.ts';
import { describeJob, mediaError, STAGES } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { list, readAll, unique } from './readAll.ts';

const KINDS = ['photo', 'video', 'checklist', 'task', 'note'];
const TASK_ACTIONS: Record<string, string> = {
  task_added: 'Task added', task_completed: 'Task done', task_uncompleted: 'Task reopened', task_deleted: 'Task deleted', task_edited: 'Task changed', stage_changed: 'Moved to another department',
};
const PAGE = 40;
// Stored times differ in how they are written, so they are compared as moments.
const moment = (value: unknown) => {
  const text = String(value || '');
  const parsed = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) || !text.includes('T') ? text : `${text}Z`);
  return Number.isFinite(parsed) ? parsed : 0;
};

function answerText(item: any, answer: any) {
  if (answer.na) return 'Doesn\'t apply';
  const { value } = answer;
  if (value === true) return 'Checked';
  if (item.kind === 'yes_no') return value === 'yes' ? 'Yes' : 'No';
  if (item.kind === 'measure') return String(value?.text || '');
  if (item.kind === 'rating') return `${value} out of 5`;
  return [Array.isArray(value) ? value.join(', ') : String(value ?? ''), item.unit].filter(Boolean).join(' ');
}

function checklistEntries(row: any) {
  const name = checklistTitle(row);
  const items = new Map(allItems(row.definition).map((item) => [item.id, item]));
  const entry = (key: string, at: string, by: string, title: string, text = '') => ({ id: `${row.id}:${key}`, kind: 'checklist', at, by, title, text, checklist_id: row.id });
  return [
    entry('added', row.added_at, row.added_by_name, `${name} added`),
    ...Object.entries(row.answers || {}).filter(([id, answer]: any) => items.has(id) && answer?.at).map(([id, answer]: any) => entry(id, answer.at, answer.by_name, items.get(id).title, answerText(items.get(id), answer))),
    ...(row.finished_at ? [entry('finished', row.finished_at, row.finished_by_name, `${name} finished`)] : []),
  ];
}

export async function jobTimeline(ctx: MediaContext, body: any) {
  const [id] = idsOf([body?.work_order_id]);
  const job = id && (await loadJobs(ctx, [id])).get(id);
  if (!job || job.deleted || !ours(ctx, job)) throw mediaError('That job could not be found.', 404);
  const [photos, checklists, activity, [notes]] = await Promise.all([
    readAll(ctx.db.MediaAsset, { company_id: ctx.companyId, work_order_id: id, status: 'ready' }, ['id', 'kind', 'captured_at', 'uploaded_by_name', 'stage']),
    readAll(ctx.db.JobChecklist, { company_id: ctx.companyId, work_order_id: id, deleted: { $ne: true } }),
    readAll(ctx.db.ActivityLog, { work_order_id: id, action_type: { $in: Object.keys(TASK_ACTIONS) } }),
    ctx.db.WorkOrder.filter({ id }, 'created_date', 1, 0, ['id', 'work_notes']),
  ]);

  // Which department the job was in at any moment, from its recorded moves.
  const moves = activity.filter((row) => row.action_type === 'stage_changed').map((row) => ({ at: moment(row.created_date), from: row.previous_value, to: row.new_value })).sort((a, b) => a.at - b.at);
  const stageAt = (at: number) => {
    const past = moves.filter((move) => move.at <= at).pop();
    const stage = past ? past.to : moves[0]?.from || job.current_stage;
    return STAGES.includes(stage) ? stage : '';
  };

  const all = [
    ...photos.map((photo) => ({ id: photo.id, kind: photo.kind, at: photo.captured_at, by: photo.uploaded_by_name, stage: photo.stage, media_id: photo.id })),
    ...checklists.flatMap(checklistEntries),
    ...activity.map((row) => ({ id: row.id, kind: 'task', at: row.created_date, by: row.performed_by_name, title: TASK_ACTIONS[row.action_type], text: String(row.action_details || '') })),
    ...list(notes?.work_notes).filter((note) => note?.text).map((note, place) => ({ id: `note:${note.id ?? place}`, kind: 'note', at: note.timestamp, by: '', title: 'Note', text: String(note.text) })),
  ].map((entry: any) => ({ ...entry, when: moment(entry.at), by: String(entry.by || '') })).filter((entry) => entry.when)
    .map((entry) => ({ ...entry, at: new Date(entry.when).toISOString(), stage: entry.stage || stageAt(entry.when) }))
    .sort((a, b) => b.when - a.when || a.id.localeCompare(b.id));

  const [kinds, stages, people] = [body?.kinds, body?.stages, body?.people].map((values) => list(values).map(String));
  const chosen = all.filter((entry) => (!kinds.length || kinds.includes(entry.kind)) && (!stages.length || stages.includes(entry.stage)) && (!people.length || people.includes(entry.by)));
  const from = Math.max(0, Math.floor(Number(body?.from) || 0));
  const page = chosen.slice(from, from + PAGE);
  const ids = page.flatMap((entry) => (entry.media_id ? [entry.media_id] : []));
  const assets = ids.length ? await publicWithTiles(ctx, await readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' })) : [];
  const shown = new Map(assets.map((asset: any) => [asset.id, asset]));
  return {
    job: { id: job.id, ...describeJob(job) },
    entries: page.filter((entry) => !entry.media_id || shown.has(entry.media_id)).map(({ when: _when, media_id, ...entry }) => ({ ...entry, ...(media_id ? { photo: shown.get(media_id) } : {}) })),
    total: chosen.length,
    next: from + PAGE < chosen.length ? from + PAGE : null,
    people: unique(all.map((entry) => entry.by).filter(Boolean)).sort(),
    kinds: KINDS.filter((kind) => all.some((entry) => entry.kind === kind)),
  };
}