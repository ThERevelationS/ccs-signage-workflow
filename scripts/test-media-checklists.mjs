// Runs the real checklist server code against an in-memory database.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { makeDb } from './media-memory-db.mjs';

const shared = path.resolve('base44/shared');
const { outputFiles } = await build({
  stdin: {
    resolveDir: shared,
    contents: ['mediaActions', 'checklistAuto', 'taskEvidence', 'mediaContext', 'checklistModel', 'checklistStarters'].map((name) => `export * from './${name}.ts';`).join('\n'),
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'checklists-')), 'server.mjs');
await writeFile(file, outputFiles[0].text);
const server = await import(pathToFileURL(file).href);

const MANAGER = { email: 'pat@shop.test', full_name: 'Pat Manager', role: 'admin', company_role: 'owner' };
const CREW = { email: 'sam@shop.test', full_name: 'Sam Installer', role: 'user', company_role: 'member' };
const STRANGER = { email: 'eve@other.test', full_name: 'Eve Other', role: 'admin', company_role: 'owner' };
let run = 0;
const op = () => `operation-${String((run += 1)).padStart(8, '0')}`;

async function world(jobs = {}) {
  const { entities: db, faults } = makeDb();
  const base44 = { asServiceRole: { entities: db, integrations: { Core: { CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: `https://files.test/${file_uri}` }) } } } };
  const home = (await db.Company.rows[0]) || await db.Company.create({ name: 'Shop', is_default: true, status: 'active' });
  // Companies are remembered for a while between requests, so every world uses
  // the same two.
  home.id = db.Company.rows[0].id = 'company_home';
  await db.Company.create({ name: 'Other', status: 'active' });
  db.Company.rows[1].id = 'company_other';
  for (const { email, full_name } of [MANAGER, CREW]) await db.AuthorizedEmail.create({ email, full_name });
  const job = await db.WorkOrder.create({ client_name: 'Riverside Dental', title: 'Channel letters', current_stage: 'estimating', notes: [{ id: 'task_old', text: 'Older task', completed: false }], ...jobs });
  const as = async (user, company_id = 'company_home') => {
    const ctx = await server.createMediaContext(base44, { ...user, company_id, company_name: 'Shop' });
    return (action, body = {}) => server.runMediaAction(ctx, { action, ...body });
  };
  const jobNow = () => db.WorkOrder.rows.find((row) => row.id === job.id);
  const tasks = () => jobNow().notes;
  let shots = 0;
  const shoot = (more = {}) => db.MediaAsset.create({
    company_id: 'company_home', work_order_id: job.id, kind: 'photo', status: 'ready', file_name: `IMG_${(shots += 1)}.jpg`, tags: [], captured_at: new Date(Date.now() + 60_000).toISOString(), captured_source: 'camera',
    uploaded_by_email: CREW.email, objects: { thumb: { provider: 'app', key: `k${shots}`, status: 'stored' } }, ...more,
  });
  return { db, base44, faults, job, jobNow, tasks, shoot, manager: await as(MANAGER), crew: await as(CREW), stranger: await as(STRANGER, 'company_other') };
}

const item = (id, kind, title, more = {}) => ({ id, kind, title, required: true, ...more });
const SURVEY = {
  name: 'Survey', assign: { to: 'role', who: 'surveyor' }, due_days: 3,
  definition: {
    sections: [
      { id: 'sec_main', title: 'Main', items: [
        item('lit_up', 'yes_no', 'Is it illuminated?'),
        item('volts', 'choice', 'Voltage', { options: ['120 V', '277 V'], na: true }),
        item('front', 'photo', 'The front', { count: 2, tags: ['Site Survey'] }),
        item('width', 'measure', 'Width', { required: false }),
      ] },
      { id: 'sec_harm', title: 'Damage', items: [
        item('harmed', 'yes_no', 'Damage?', { required: false }),
        item('repair', 'task', 'Repair the wall', { steps: ['Patch', 'Paint'], assign: { to: 'adder' }, due_days: 1, needs: { photos: 1 } }),
      ] },
    ],
    rules: [
      { id: 'rule_lit', match: 'all', when: [{ item: 'lit_up', is: 'is', value: 'yes' }], then: 'show', targets: ['volts'] },
      { id: 'rule_harm', match: 'all', when: [{ item: 'harmed', is: 'is', value: 'yes' }], then: 'show', targets: ['repair'] },
    ],
  },
};
const makeTemplate = async (manager, template = SURVEY, status = 'active') => (await manager('template_save', { operation_id: op(), template, status })).template;
const refused = (promise, status, words) => assert.rejects(promise, (error) => { assert.equal(error.status, status, error.message); if (words) assert.match(error.message, words); return true; });

test('every ready-made template is complete and keeps all of its parts', () => {
  assert.equal(server.STARTERS.length, 7);
  for (const { key, template } of server.STARTERS) {
    const clean = server.cleanTemplate(template);
    assert.deepEqual(server.templateProblems(clean), [], key);
    assert.deepEqual(server.allItems(clean.definition).map(({ id }) => id), server.allItems(template.definition).map(({ id }) => id), key);
    for (const rule of template.definition.rules) assert.deepEqual(clean.definition.rules.find(({ id }) => id === rule.id).targets, rule.targets, `${key} ${rule.id}`);
    const kinds = server.allItems(clean.definition);
    assert.ok(kinds.every((one) => one.kind !== 'choice' || one.options.length > 1), key);
    assert.equal(clean.auto_when, 'never', 'nothing adds itself to existing jobs');
  }
  const survey = server.cleanTemplate(server.STARTERS[0].template).definition;
  const lit = (value) => server.evaluate(survey, { site_lit: { value } }).items.power_photo.active;
  assert.deepEqual([lit('yes'), lit('no')], [true, false]);
});

test('adding one puts a single task on the job, with its proof and its owner', async () => {
  const { manager, crew, db, tasks, job } = await world({ surveyor: 'Sam' });
  const template = await makeTemplate(manager);
  const state = await crew('checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() });
  assert.equal(tasks().length, 2);
  const cover = tasks()[1];
  assert.equal(cover.text, 'Fill in Survey');
  assert.equal(cover.assigned_to, 'Sam Installer', 'a first name on the job finds the person');
  assert.match(cover.due_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(state.tasks.cover.task_id, cover.id);
  assert.deepEqual(db.TaskRequirement.rows.map((row) => row.rules), [{ checklist: state.checklist.id }]);
  assert.equal(state.checklist.template_version, 1);
  assert.equal(db.JobChecklist.rows[0].company_id, 'company_home');
});

test('a role nobody has is flagged instead of skipped', async () => {
  const { manager, crew, job } = await world();
  const template = await makeTemplate(manager);
  const state = await crew('checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() });
  assert.equal(state.checklist.gaps.cover, 'This job has no surveyor.');
  assert.deepEqual(state.tasks.cover.assigned_to, []);
  assert.equal((await crew('checklists', { work_order_id: job.id })).checklists[0].gap, 'This job has no surveyor.');
});

test('double clicks, retries and two people at once never add it twice', async () => {
  const { manager, crew, db, tasks, job } = await world();
  const template = await makeTemplate(manager);
  const operation_id = op();
  const ask = { work_order_id: job.id, template_id: template.id, operation_id };
  const answers = await Promise.all([crew('checklist_add', ask), crew('checklist_add', ask), crew('checklist_add', ask)]);
  await crew('checklist_add', ask);
  assert.equal(new Set(answers.map(({ checklist }) => checklist.id)).size, 1);
  assert.equal(db.JobChecklist.rows.length, 1);
  assert.equal(tasks().length, 2);
  assert.equal(db.TaskRequirement.rows.length, 1);
  await refused(manager('checklist_add', { ...ask, operation_id: op() }), 409, /already has Survey open/);
  await crew('checklist_add', { ...ask, operation_id: op(), label: 'North building' });
  const both = await Promise.allSettled([op(), op()].map((id) => crew('checklist_add', { ...ask, operation_id: id, label: 'South' })));
  assert.deepEqual(both.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  assert.deepEqual(db.JobChecklist.rows.map((row) => row.label), ['', 'North building', 'South']);
  assert.equal(tasks().length, 4);
});

test('an interrupted add finishes the next time it is opened', async () => {
  const { manager, crew, db, faults, tasks, job } = await world();
  const template = await makeTemplate(manager);
  const ask = { work_order_id: job.id, template_id: template.id, operation_id: op() };
  faults.push({ entity: 'WorkOrder', act: 'updateMany' });
  await refused(crew('checklist_add', ask), 503);
  assert.equal(tasks().length, 1);
  assert.equal(db.JobChecklist.rows.length, 1);
  const state = await crew('checklist_add', ask);
  assert.equal(tasks().length, 2);
  assert.ok(state.tasks.cover.task_id);
  // Lost after the task was added but before the checklist knew about it.
  db.JobChecklist.rows[0].task_ids = {};
  await crew('checklist_open', { checklist_id: state.checklist.id });
  assert.equal(tasks().length, 2);
  assert.equal(db.TaskRequirement.rows.length, 1);
});

async function begun(more) {
  const here = await world(more);
  const template = await makeTemplate(here.manager);
  const state = await here.crew('checklist_add', { work_order_id: here.job.id, template_id: template.id, operation_id: op() });
  const checklist_id = state.checklist.id;
  const answer = (item_id, value, extra = {}) => here.crew('checklist_answer', { checklist_id, item_id, value, ...extra });
  const view = async () => (await here.crew('checklists', { work_order_id: here.job.id })).checklists[0];
  return { ...here, template, checklist_id, answer, view };
}

test('answers are checked, kept when not applicable, and change what is in play', async () => {
  const { crew, answer, view, checklist_id } = await begun();
  assert.deepEqual([(await view()).done, (await view()).total], [0, 2], 'voltage is not asked yet');
  await answer('lit_up', 'yes');
  assert.equal((await view()).total, 3);
  await refused(answer('volts', '999 V'), 400, /Choose one/);
  await answer('volts', '277 V');
  const { checklist } = await answer('volts', '277 V', { na: true });
  assert.deepEqual([checklist.answers.volts.value, checklist.answers.volts.na, checklist.answers.volts.by_name], ['277 V', true, 'Sam Installer']);
  await answer('lit_up', 'no');
  assert.equal((await crew('checklist_open', { checklist_id })).checklist.answers.volts.value, '277 V', 'an answer out of play is kept');
  assert.deepEqual([(await view()).done, (await view()).total, (await view()).percent], [1, 2, 50]);
  await answer('lit_up', null);
  assert.equal((await crew('checklist_open', { checklist_id })).checklist.answers.lit_up, undefined);
  await refused(answer('width', { text: 'wide', inches: null }), 400, /measurement/);
  await Promise.all([answer('lit_up', 'yes'), answer('width', { text: '48"', inches: 48 }), answer('harmed', 'no')]);
  const all = (await crew('checklist_open', { checklist_id })).checklist.answers;
  assert.deepEqual([all.lit_up.value, all.width.value.inches, all.harmed.value], ['yes', 48, 'no'], 'answers given together are all kept');
});

test('a condition adds a real task, and takes it back only while nobody has touched it', async () => {
  const { answer, tasks, db, shoot, crew, job } = await begun();
  const repair = () => tasks().find((task) => task.text === 'Repair the wall');
  const { tasks: after } = await answer('harmed', 'yes');
  assert.equal(repair().assigned_to, 'Sam Installer');
  assert.deepEqual(repair().sub_tasks.map(({ text }) => text), ['Patch', 'Paint']);
  assert.equal(repair().checklist_context, 'Survey');
  assert.equal(after.repair.open_steps, 2);
  assert.equal(db.TaskRequirement.rows.find((row) => row.task_id === repair().id).rules.photos, 1);
  await answer('harmed', 'no');
  assert.equal(repair(), undefined);
  assert.equal(db.TaskRequirement.rows.length, 1);
  await answer('harmed', 'yes');
  assert.ok(repair());
  const photo = await shoot();
  await crew('task_attach', { task: { work_order_id: job.id, task_id: repair().id, text: repair().text }, ids: [photo.id], role: 'done' });
  await answer('harmed', 'no');
  assert.ok(repair(), 'a task with photos stays on the job');
});

test('photos answer an item, get its tags, and must fit it', async () => {
  const { crew, manager, view, shoot, db, checklist_id, answer, job } = await begun();
  await answer('lit_up', 'no');
  const [one, two, clip, away] = [await shoot(), await shoot(), await shoot({ kind: 'video' }), await shoot({ work_order_id: 'another_job' })];
  const put = (ids) => crew('checklist_attach', { checklist_id, item_id: 'front', ids });
  const held = async () => ((await crew('checklist_open', { checklist_id })).photos.front || []).length;
  await put([one.id]);
  await put([one.id]);
  assert.deepEqual([await held(), (await view()).done], [1, 1], 'one photo twice is still one photo, and not enough');
  assert.deepEqual(db.MediaAsset.rows[0].tags, ['Site Survey']);
  await refused(put([clip.id]), 422, /not a video/);
  await refused(put([away.id]), 422, /different job/);
  await put([one.id, two.id]);
  assert.equal((await view()).done, 2);
  assert.equal((await crew('list', { filters: { work_order_id: job.id } })).items.find(({ id }) => id === one.id).checklist_links, 1);
  assert.deepEqual((await crew('photo_tasks', { media_id: one.id })).answers.map(({ title, checklist }) => [title, checklist]), [['The front', 'Survey']]);

  await refused(crew('delete', { ids: [two.id] }), 422, /attached to the Survey checklist/);
  await crew('delete', { ids: [two.id], confirmed: true });
  assert.equal((await view()).done, 1);
  await crew('restore', { ids: [two.id] });
  assert.equal((await view()).done, 2);
  const other = await db.WorkOrder.create({ client_name: 'Oak & Iron', notes: [] });
  await refused(manager('move', { ids: [two.id], work_order_id: other.id }), 422, /Moving it takes it off/);
  await manager('move', { ids: [two.id], work_order_id: other.id, confirmed: true });
  assert.equal((await view()).done, 1);
  await crew('checklist_detach', { checklist_id, item_id: 'front', ids: [one.id] });
  assert.equal(await held(), 0);
});

test('only new photos count where that is asked for', async () => {
  const { manager, crew, shoot, job } = await world();
  const template = await makeTemplate(manager, { name: 'New only', definition: { sections: [{ id: 'sec_only', items: [item('fresh_one', 'photo', 'Now', { fresh: true })] }] } });
  const { checklist } = await crew('checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() });
  const old = await shoot({ captured_at: '2020-01-01T00:00:00Z' });
  const picked = await shoot({ captured_source: 'exif' });
  for (const photo of [old, picked]) await refused(crew('checklist_attach', { checklist_id: checklist.id, item_id: 'fresh_one', ids: [photo.id] }), 422, /new photo/);
  const fresh = await shoot();
  assert.deepEqual((await crew('checklist_attach', { checklist_id: checklist.id, item_id: 'fresh_one', ids: [fresh.id] })).attached, [fresh.id]);
});

test('finishing needs everything, or a manager and a reason', async () => {
  const { crew, manager, answer, shoot, tasks, db, checklist_id } = await begun();
  const cover = () => tasks()[1];
  await refused(crew('checklist_finish', { checklist_id }), 422, /2 things are still missing/);
  await refused(crew('checklist_finish', { checklist_id, reason: 'The site is closed' }), 403);
  const short = await manager('checklist_finish', { checklist_id, reason: 'The site is closed' });
  assert.equal(short.checklist.status, 'done');
  assert.deepEqual(short.checklist.exception.missing, ['Is it illuminated?', 'The front']);
  assert.equal(cover().completed, true);
  await refused(answer('lit_up', 'no'), 409, /Reopen/);
  const again = await crew('checklist_reopen', { checklist_id });
  assert.deepEqual([again.checklist.status, again.checklist.exception, cover().completed], ['open', undefined, false]);
  await answer('lit_up', 'no');
  const photos = [await shoot(), await shoot()];
  await crew('checklist_attach', { checklist_id, item_id: 'front', ids: photos.map(({ id }) => id) });
  const done = await crew('checklist_finish', { checklist_id });
  assert.deepEqual([done.checklist.status, done.checklist.finished_by_name, cover().completed], ['done', 'Sam Installer', true]);
  await refused(crew('delete', { ids: [photos[0].id], confirmed: true }), 403, /finished/);
  assert.ok(db.AdminAuditLog.rows.some((row) => row.action === 'media.checklist_finished' && /Reason: The site is closed/.test(row.detail)));
});

test('its task cannot be ticked on a board before the checklist is filled in', async () => {
  const { db, jobNow, answer, shoot, crew, checklist_id, view } = await begun();
  const tick = (completed) => ({ notes: jobNow().notes.map((task) => (task.text === 'Fill in Survey' ? { ...task, completed } : task)) });
  const save = async (patch) => { await server.guardTaskCompletion(db, 'WorkOrder', jobNow(), patch, CREW); Object.assign(jobNow(), patch); };
  await refused(save(tick(true)), 422, /2 things on its checklist/);
  await answer('lit_up', 'no');
  await crew('checklist_attach', { checklist_id, item_id: 'front', ids: [(await shoot()).id, (await shoot()).id] });
  await save(tick(true));
  assert.deepEqual([(await view()).status, db.JobChecklist.rows[0].status, db.JobChecklist.rows[0].finished_by_name], ['done', 'done', 'Sam Installer']);
  await save(tick(false));
  assert.equal((await crew('checklist_open', { checklist_id })).checklist.status, 'open');
});

test('removing takes untouched tasks along, keeps photos, and can be undone', async () => {
  const { crew, manager, tasks, answer, shoot, db, checklist_id, job } = await begun();
  await answer('harmed', 'yes');
  const photo = await shoot();
  await crew('checklist_attach', { checklist_id, item_id: 'front', ids: [photo.id] });
  await crew('checklist_remove', { checklist_id });
  assert.deepEqual(tasks().map(({ text }) => text), ['Older task']);
  assert.equal(db.TaskRequirement.rows.length, 0);
  assert.equal(db.MediaAsset.rows[0].status, 'ready');
  await refused(crew('checklist_open', { checklist_id }), 404);
  const back = await crew('checklist_restore', { checklist_id });
  assert.deepEqual(tasks().map(({ text }) => text), ['Older task', 'Fill in Survey', 'Repair the wall']);
  assert.equal(back.photos.front.length, 1);
  const template = await makeTemplate(manager, { ...SURVEY, name: 'Other' });
  const { checklist } = await manager('checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() });
  await refused(crew('checklist_remove', { checklist_id: checklist.id }), 403, /Pat Manager/);
});

test('a template adds itself once: at a stage or for a new job, when the facts fit', async () => {
  const { manager, base44, db, jobNow, tasks, job, crew } = await world({ products: [{ product_type: 'Channel Letters' }], fulfillment_method: 'installation' });
  const start = (events, actor = CREW) => server.startChecklists(base44, jobNow(), events, actor);
  await makeTemplate(manager, { ...SURVEY, name: 'At install', assign: { to: 'adder' }, stages: ['installation'], auto_when: 'stage', job_types: ['channel'], auto_facts: [{ field: 'fulfillment_method', value: 'installation' }] });
  await makeTemplate(manager, { ...SURVEY, name: 'Wrong type', stages: ['installation'], auto_when: 'stage', job_types: ['Monument'] });
  await makeTemplate(manager, { ...SURVEY, name: 'Not in use', stages: ['installation'], auto_when: 'stage' }, 'draft');
  assert.equal(await start(['stage']), false, 'not at this stage');
  jobNow().current_stage = 'installation';
  assert.deepEqual(await Promise.all([start(['stage']), start(['stage'])]).then((all) => all.includes(true)), true);
  assert.deepEqual(db.JobChecklist.rows.map(({ name, source, added_by_name }) => [name, source, added_by_name]), [['At install', 'stage', 'Sam Installer']]);
  assert.equal(tasks().length, 2);
  assert.equal(await start(['stage']), false, 'coming back to the stage adds nothing');
  await manager('checklist_remove', { checklist_id: db.JobChecklist.rows[0].id });
  assert.equal(await start(['stage']), false, 'a removed one stays removed');
  await makeTemplate(manager, { ...SURVEY, name: 'For new jobs', assign: { to: 'adder' }, auto_when: 'new' });
  assert.equal(await start(['new'], null), true);
  const [mine] = (await crew('checklists', { work_order_id: job.id })).checklists;
  assert.deepEqual([mine.name, mine.added_by_name, mine.gap], ['For new jobs', 'Automation', 'It was added by itself, so there was nobody to give it to.']);
});

test('a failure while adding by itself never reaches the save it follows', async () => {
  const { manager, base44, jobNow, faults } = await world();
  await makeTemplate(manager, { ...SURVEY, auto_when: 'new' });
  faults.push({ entity: 'JobChecklist', act: 'create' });
  const quiet = console.error;
  console.error = () => {};
  try { assert.equal(await server.startChecklists(base44, jobNow(), ['new'], CREW), false); } finally { console.error = quiet; }
});

test('templates keep every version, and jobs keep the one they started with', async () => {
  const { manager, crew, db, job } = await world();
  const template = await makeTemplate(manager);
  const { checklist } = await crew('checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() });
  const changed = { ...SURVEY, name: 'Survey, longer', due_days: null, definition: { sections: SURVEY.definition.sections.slice(0, 1), rules: SURVEY.definition.rules.slice(0, 1) } };
  const { template: second } = await manager('template_save', { template_id: template.id, version: 1, template: changed, status: 'active' });
  assert.deepEqual([second.version, second.name, second.due_days], [2, 'Survey, longer', undefined]);
  await refused(manager('template_save', { template_id: template.id, version: 1, template: SURVEY, status: 'active' }), 409, /Pat Manager saved this template/);
  const same = (await crew('checklist_open', { checklist_id: checklist.id })).checklist;
  assert.deepEqual([same.name, same.template_version, same.definition.sections.length], ['Survey', 1, 2]);
  assert.deepEqual((await manager('template_versions', { template_id: template.id })).versions.map(({ version }) => version), [2, 1]);
  assert.equal((await manager('template_version', { template_id: template.id, version: 1 })).content.name, 'Survey');

  const { template: copy } = await manager('template_copy', { template_id: template.id, operation_id: op() });
  assert.deepEqual([copy.name, copy.status, copy.version], ['Copy of Survey, longer', 'draft', 1]);
  const { template: fromJob } = await manager('template_copy', { checklist_id: checklist.id, operation_id: op() });
  assert.deepEqual([fromJob.name, fromJob.definition.sections.length], ['Survey', 2]);
  await manager('template_delete', { template_id: template.id });
  assert.equal(db.ChecklistTemplateVersion.rows.filter((row) => row.template_id === template.id).length, 0);
  assert.equal((await crew('checklist_open', { checklist_id: checklist.id })).checklist.name, 'Survey');
});

test('a template with problems can be saved as a draft but not used', async () => {
  const { manager, crew, job } = await world();
  const loop = { name: 'Loop', definition: { sections: [{ id: 'sec_loop', title: 'S', items: [item('first', 'yes_no', 'First'), item('second', 'yes_no', 'Second')] }], rules: [
    { id: 'rule_one', when: [{ item: 'second', is: 'is', value: 'yes' }], then: 'show', targets: ['first'] }, { id: 'rule_two', when: [{ item: 'first', is: 'is', value: 'yes' }], then: 'show', targets: ['second'] }] } };
  await refused(manager('template_save', { operation_id: op(), template: loop, status: 'active' }), 422, /wait for each other/);
  const draft = await makeTemplate(manager, loop, 'draft');
  await refused(manager('template_status', { template_id: draft.id, status: 'active' }), 422, /isn't ready/);
  await refused(crew('checklist_add', { work_order_id: job.id, template_id: draft.id, operation_id: op() }), 409);
});

test('ready-made templates are added once and brought back when missing', async () => {
  const { manager, crew, db } = await world();
  await Promise.all([manager('template_starters'), manager('template_starters')]);
  assert.equal(db.ChecklistTemplate.rows.length, 7);
  assert.equal((await manager('templates')).ready_made.length, 0);
  await manager('template_delete', { template_id: db.ChecklistTemplate.rows[0].id });
  assert.deepEqual((await manager('templates')).ready_made, ['Site survey']);
  assert.equal((await manager('template_starters')).added, 1);
  await refused(crew('template_starters'), 403);
  await refused(crew('template_open', { template_id: db.ChecklistTemplate.rows[0].id }), 403);
});

test('another company can neither see nor change any of it', async () => {
  const { stranger, checklist_id, template, job, db } = await begun();
  assert.deepEqual((await stranger('checklists')).checklists, []);
  assert.deepEqual((await stranger('templates')).templates, []);
  for (const [action, body] of [
    ['checklist_open', { checklist_id }], ['checklist_answer', { checklist_id, item_id: 'lit_up', value: 'yes' }], ['checklist_finish', { checklist_id, reason: 'because' }], ['checklist_remove', { checklist_id }],
    ['checklist_restore', { checklist_id }], ['template_open', { template_id: template.id }], ['template_delete', { template_id: template.id }], ['template_copy', { checklist_id, operation_id: op() }],
    ['checklist_add', { work_order_id: job.id, template_id: template.id, operation_id: op() }], ['templates', { work_order_id: job.id }],
  ]) await refused(stranger(action, body), 404);
  assert.equal(db.JobChecklist.rows[0].answers.lit_up, undefined);
});