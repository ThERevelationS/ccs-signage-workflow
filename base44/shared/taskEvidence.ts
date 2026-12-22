// What a task needs before it can be marked complete, and the one check that
// every save of a task goes through. Needs are stored apart from the task, so an
// ordinary edit can neither drop nor fake them. Uses only positional reads,
// because the gateways that call this run different SDK versions.

// Stands in for the job id on tasks that don't belong to a job.
export const OFFICE = 'office';

const PAGE = 500;
const PHOTO_FACTS = ['id', 'kind', 'status', 'tags', 'annotated', 'annotation_version', 'captured_source', 'captured_at'];
export const NEED_FIELDS = ['id', 'work_order_id', 'task_id', 'rules', 'answers', 'since', 'overridden'];

export const list = (value: any): any[] => (Array.isArray(value) ? value : []);
export const taskKey = (task: any) => `${task.work_order_id}:${task.task_id}`;
const unique = (values: any[]) => [...new Set(values)];
const time = (value: any) => Date.parse(String(value || '')) || 0;

export async function readAll(entity: any, query: any, fields?: string[]) {
  const rows: any[] = [];
  for (;;) {
    const page = await entity.filter(query, 'created_date', PAGE, rows.length, fields);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

export const needsAnything = (rules: any) => Boolean(
  rules && (rules.photos || rules.videos || rules.before || list(rules.tags).length || rules.marked_up || rules.measured || rules.note || rules.number),
);

// One line per need, with how much of it is there. `photos` are the photos
// attached to the task, each with the role it was attached in.
export function checkEvidence(row: any, photos: any[]) {
  const rules = row?.rules || {};
  const answers = row?.answers || {};
  // A photo counts once however often it was attached, and only once it's stored.
  const proof = [...new Map(photos.filter((photo) => photo.status === 'ready' && photo.role !== 'reference').map((photo) => [photo.id, photo])).values()];
  const isNew = (photo: any) => !rules.fresh || (photo.captured_source === 'camera' && time(photo.captured_at) >= time(row?.since));
  const before = proof.filter((photo) => photo.role === 'before' && photo.kind !== 'video');
  const done = proof.filter((photo) => photo.role === 'done' && isNew(photo));
  const finished = done.filter((photo) => photo.kind !== 'video');
  const pictures = [...before, ...finished];

  const lines: any[] = [];
  const need = (key: string, label: string, have: number, want = 1) => lines.push({ key, label, have: Math.min(have, want), want, met: have >= want });
  const fresh = rules.fresh ? 'new ' : '';
  if (rules.before) need('before', 'A photo from before the work', before.length);
  if (rules.photos) need('photos', rules.photos === 1 ? `A ${fresh}photo of the finished work` : `${rules.photos} ${fresh}photos of the finished work`, finished.length, rules.photos);
  if (rules.videos) need('videos', rules.videos === 1 ? `A ${fresh}video` : `${rules.videos} ${fresh}videos`, done.length - finished.length, rules.videos);
  for (const tag of list(rules.tags)) need(`tag:${tag}`, `A photo tagged ${tag}`, pictures.filter((photo) => list(photo.tags).includes(tag)).length);
  if (rules.marked_up) need('marked_up', 'A photo with markup', pictures.filter((photo) => photo.annotated).length);
  if (rules.measured) need('measured', 'A photo with a measurement', pictures.filter((photo) => photo.measured).length);
  if (rules.note) need('note', 'A written explanation', answers.note ? 1 : 0);
  if (rules.number) need('number', `${rules.number.label}${rules.number.unit ? ` (${rules.number.unit})` : ''}`, Number.isFinite(answers.number) ? 1 : 0);
  return lines;
}

function stillMissing(lines: any[]) {
  const parts = lines.filter((line) => !line.met).map(({ key, label, have, want }) => {
    const left = want - have;
    if (key === 'photos' && have) return `${left} more ${left === 1 ? 'photo' : 'photos'} of the finished work`;
    if (key === 'videos' && have) return `${left} more ${left === 1 ? 'video' : 'videos'}`;
    return key === 'number' ? `the ${label} reading` : label[0].toLowerCase() + label.slice(1);
  });
  return new Intl.ListFormat('en').format(parts);
}

// Whether a photo's current markup holds a measurement someone typed in. An
// estimate worked out from the photo's scale doesn't count.
const hasMeasurement = (document: any) => list(document?.objects).some((mark) => mark?.type === 'dimension' && mark.text && Number.isFinite(mark.inches));

async function findMeasured(db: any, photos: any[]) {
  for (let start = 0; start < photos.length; start += 50) {
    const batch = photos.slice(start, start + 50);
    const rows = await db.MediaAnnotation.filter({ $or: batch.map((photo) => ({ media_id: photo.id, version: photo.annotation_version })) }, '-version', 100, 0, ['media_id', 'document']);
    for (const photo of batch) photo.measured = rows.some((row: any) => row.media_id === photo.id && hasMeasurement(row.document));
  }
}

// Works out what is still missing for each of these requirement rows.
export async function judgeEvidence(db: any, rows: any[]): Promise<Map<string, any[]>> {
  const asking = rows.filter((row) => needsAnything(row.rules));
  if (!asking.length) return new Map();
  const links = await readAll(
    db.MediaTaskLink,
    { work_order_id: { $in: unique(asking.map((row) => row.work_order_id)) }, task_id: { $in: unique(asking.map((row) => row.task_id)) }, role: { $in: ['before', 'done'] } },
    ['media_id', 'work_order_id', 'task_id', 'role'],
  );
  const photos = new Map<string, any>();
  const ids = unique(links.map((link) => link.media_id));
  for (let start = 0; start < ids.length; start += 200) {
    const page = await db.MediaAsset.filter({ id: { $in: ids.slice(start, start + 200) } }, 'created_date', 200, 0, PHOTO_FACTS);
    for (const photo of page) photos.set(photo.id, photo);
  }
  if (asking.some((row) => row.rules.measured)) await findMeasured(db, [...photos.values()].filter((photo) => photo.annotated));
  return new Map(asking.map((row) => [
    taskKey(row),
    checkEvidence(row, links.filter((link) => taskKey(link) === taskKey(row)).map((link) => ({ ...photos.get(link.media_id), role: link.role }))),
  ]));
}

// Which tasks a save would tick, and which it would reopen.
function completionChanges(entity: string, record: any, patch: any) {
  const finished: any[] = [];
  const reopened: any[] = [];
  const compare = (was: any, completed: boolean) => {
    if (completed && was.completed !== true) finished.push(was);
    if (!completed && was.completed === true) reopened.push(was);
  };
  if (entity === 'GeneralTask' && typeof patch?.completed === 'boolean') compare(record, patch.completed);
  if (entity === 'WorkOrder' && Array.isArray(patch?.notes)) {
    const known = list(record?.notes).filter((task) => task?.id);
    const kept = new Set(patch.notes.map((task: any) => String(task?.id || '')));
    for (const task of patch.notes) {
      // A task that lost its id on the way is still the same task.
      const was = known.find(({ id }) => String(id) === String(task?.id || '')) || known.find(({ id, text }) => !kept.has(String(id)) && text === task?.text);
      if (was) compare(was, task.completed === true);
    }
  }
  return { finished, reopened };
}

// Called by every gateway that saves tasks, just before it writes. Tasks that
// need nothing are never held up.
export async function guardTaskCompletion(db: any, entity: string, record: any, patch: any) {
  const { finished, reopened } = completionChanges(entity, record, patch);
  const job = entity === 'GeneralTask' ? OFFICE : record?.id;
  const rowsFor = (tasks: any[]) => ({ work_order_id: job, task_id: { $in: tasks.map(({ id }) => String(id)) } });
  // Permission to finish without proof is used up once the task is reopened.
  if (reopened.length) await db.TaskRequirement.updateMany({ ...rowsFor(reopened), overridden: true }, { $set: { overridden: false } });
  if (!finished.length) return;
  const rows = await readAll(db.TaskRequirement, rowsFor(finished), NEED_FIELDS);
  const results = await judgeEvidence(db, rows.filter((row) => !row.overridden));
  const short = finished.filter((task) => results.get(`${job}:${task.id}`)?.some((line) => !line.met));
  if (!short.length) return;
  const [first] = short;
  const others = short.length > 1 ? ` ${short.length - 1} more ${short.length === 2 ? 'task needs' : 'tasks need'} proof too.` : '';
  const message = `"${String(first.text || 'This task').slice(0, 80)}" still needs ${stillMissing(results.get(`${job}:${first.id}`)!)}.${others}`;
  throw Object.assign(new Error(message), { status: 422, code: 'evidence' });
}