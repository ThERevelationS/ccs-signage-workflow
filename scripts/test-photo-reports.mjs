// Photo reports: the real server code against an in-memory database.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { companyRoute, setCompanyRoute } from '../src/components/media/settings/storageRules.js';
import { makeDb } from './media-memory-db.mjs';

process.env.SESSION_SIGNING_SECRET = 'test';
globalThis.Deno = { env: { get: (name) => process.env[name] } };
const { outputFiles } = await build({
  stdin: { resolveDir: path.resolve('base44/shared'), contents: ['mediaActions', 'mediaContext', 'mediaModel'].map((name) => `export * from './${name}.ts';`).join('\n') },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'reports-')), 'server.mjs');
await writeFile(file, outputFiles[0].text);
const server = await import(pathToFileURL(file).href);

// What private storage would answer for each file.
const stored = new Map();
globalThis.fetch = async (url) => {
  const bytes = stored.get(String(url).replace('https://files.test/', ''));
  return bytes ? new Response(bytes.slice(0, 32), { status: 206, headers: { 'content-range': `bytes 0-31/${bytes.length}` } }) : new Response('', { status: 404 });
};
const PDF = new TextEncoder().encode(`%PDF-1.3\n${'x'.repeat(500)}`);

let run = 0;
const op = () => `operation-${String((run += 1)).padStart(8, '0')}`;
const refused = (promise, status) => assert.rejects(promise, (error) => { assert.equal(error.status, status, error.message); return true; });

async function world() {
  const { entities: db } = makeDb();
  const base44 = { asServiceRole: { entities: db, integrations: { Core: { CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: `https://files.test/${file_uri}` }) } } } };
  for (const [id, name, is_default] of [['company_home', 'Shop', true], ['company_other', 'Other', false]]) await db.Company.create({ id, name, is_default, status: 'active' });
  const later = [];
  const as = async (email, role, company_id = 'company_home') => {
    const user = { email, full_name: email.split('@')[0], role: 'user', company_role: role, company_id, company_name: 'Shop' };
    const ctx = await server.createMediaContext(base44, user, { defer: (work) => later.push(work) });
    return (action, body = {}) => server.runMediaAction(ctx, { action, ...body });
  };
  const job = await db.WorkOrder.create({
    client_name: 'Riverside Dental', title: 'Channel letters', customer_id: 'customer_one', current_stage: 'installation',
    notes: [{ id: 'task_install', text: 'Hang the letters', completed: true, assigned_to: 'Sam' }, { id: 'task_other', text: 'Private chore', completed: false }],
  });
  let shots = 0;
  const shoot = (more = {}) => db.MediaAsset.create({
    company_id: 'company_home', work_order_id: job.id, kind: 'photo', status: 'ready', file_name: `IMG_${(shots += 1)}.jpg`, tags: [], captured_at: `2026-12-0${shots}T12:00:00Z`, captured_day: `2026-12-0${shots}`, uploaded_by_name: 'sam', uploaded_by_email: 'sam@shop.test',
    objects: { preview: { provider: 'app', key: `small${shots}`, status: 'stored', width: 2048, height: 1536 }, thumb: { provider: 'app', key: `tiny${shots}`, status: 'stored' } }, ...more,
  });
  const people = { manager: await as('pat@shop.test', 'manager'), crew: await as('sam@shop.test', 'member'), mate: await as('lee@shop.test', 'member'), stranger: await as('eve@other.test', 'owner', 'company_other') };
  const make = async (who = people.crew, more = {}) => (await who('report_save', { operation_id: op(), work_order_id: job.id, title: 'Completion report', sections: [], ...more })).report;
  const keep = async (who, report_id, { bytes = PDF, operation_id = op(), key = `pdf-${operation_id}` } = {}) => {
    const begun = await who('report_file_begin', { report_id, operation_id, size: bytes.length, checksum: 'a'.repeat(64), pages: 3, day: '2026-12-23' });
    if (begun.file) return begun.file;
    stored.set(key, bytes);
    return (await who('report_file_finish', { file_id: begun.file_id, part: { method: begun.target.method, key, size: bytes.length } })).file;
  };
  return { db, job, shoot, later, make, keep, ...people };
}

test('a report is saved once, and two people cannot overwrite each other', async () => {
  const { db, job, crew, mate, make, shoot } = await world();
  const operation_id = op();
  const saves = await Promise.all([1, 2, 3].map(() => crew('report_save', { operation_id, work_order_id: job.id, title: 'Completion report', sections: [] })));
  assert.equal(new Set(saves.map(({ report }) => report.id)).size, 1);
  assert.equal(db.PhotoReport.rows.length, 1);
  await refused(crew('report_save', { operation_id: op(), work_order_id: job.id, title: '  ' }), 400);

  const photo = await shoot();
  const report = await make();
  const change = (who, title, revision) => who('report_save', { report_id: report.id, revision, title, look: { orientation: 'landscape', per_page: 3, dates: false }, sections: [{ kind: 'photos', photos: [{ id: photo.id }, { id: photo.id, caption: 'Twice' }, { id: 'x' }] }, { kind: 'odd', note: 'Kept as text' }] });
  const { report: saved } = await change(crew, 'First', 1);
  assert.deepEqual([saved.title, saved.revision, saved.look.orientation, saved.look.per_page, saved.look.dates, saved.look.names], ['First', 2, 'landscape', 2, false, true]);
  assert.deepEqual(saved.sections.map(({ kind }) => kind), ['photos', 'text']);
  assert.deepEqual(saved.sections[0].photos, [{ id: photo.id, marked: true, caption: 'Twice' }]);
  await refused(change(mate, 'Second', 1), 409);
  assert.equal(db.PhotoReport.rows.find((row) => row.id === report.id).title, 'First');
});

test('the parts come from the job as it is now, and only from that job', async () => {
  const { db, job, shoot, crew } = await world();
  const [before, after, loose, elsewhere, trashed] = [await shoot(), await shoot({ annotated: true }), await shoot(), await shoot({ work_order_id: 'another_job' }), await shoot({ status: 'deleted' })];
  for (const [photo, role] of [[before, 'before'], [after, 'done'], [loose, 'reference']]) await db.MediaTaskLink.create({ company_id: 'company_home', media_id: photo.id, work_order_id: job.id, task_id: 'task_install', role, gone: false });
  await db.TaskRequirement.create({ company_id: 'company_home', work_order_id: job.id, task_id: 'task_install', rules: { photos: 1, number: { label: 'Amp draw', unit: 'A' } }, answers: { note: 'All lit', number: 4.5 } });
  const list = await db.JobChecklist.create({
    company_id: 'company_home', work_order_id: job.id, name: 'Install', label: 'North', status: 'open', task_ids: {}, answers: { lit1: { value: 'yes', by_name: 'Sam', at: '2026-12-03T15:00:00Z' } },
    definition: { sections: [{ id: 'main', title: 'Main', items: [{ id: 'lit1', kind: 'yes_no', title: 'Does it light?', required: true }, { id: 'shot', kind: 'photo', title: 'The sign lit', required: true, count: 1 }] }], rules: [] },
  });
  await db.MediaChecklistLink.create({ company_id: 'company_home', media_id: after.id, work_order_id: job.id, checklist_id: list.id, item_id: 'shot', gone: false });

  const open = await crew('report_open', { work_order_id: job.id, sections: [{ kind: 'photos', photos: [loose, elsewhere, trashed].map(({ id }) => ({ id })) }] });
  assert.deepEqual(open.photos.map(({ id }) => id), [loose.id]);
  assert.deepEqual(open.checklists.map(({ title, done, total, parts }) => [title, done, total, parts.length]), [['Install: North', 2, 2, 1]]);
  assert.deepEqual(open.tasks.map(({ task_id, photos }) => [task_id, photos]), [['task_install', 3]], 'tasks without any proof are not offered');

  const parts = await crew('report_parts', { work_order_id: job.id, sections: [
    { kind: 'photos', photos: [loose, elsewhere, trashed].map(({ id }) => ({ id })) }, { kind: 'checklist', checklist_id: list.id }, { kind: 'tasks', task_ids: ['task_install', 'task_gone'] },
  ] });
  assert.deepEqual(Object.keys(parts.photos).sort(), [before.id, after.id, loose.id].sort());
  assert.deepEqual(parts.photos[loose.id].parts.preview, { provider: 'app', size: 0, width: 2048, height: 1536 });
  assert.equal(parts.photos[loose.id].objects, undefined);
  assert.deepEqual(parts.checklists[list.id].photos, { shot: [after.id] });
  assert.deepEqual(parts.tasks.map(({ photos, note, reading }) => [photos.map(({ role }) => role), note, reading]), [[['before', 'done'], 'All lit', 'Amp draw: 4.5 A']]);
  assert.equal(parts.by, 'sam');
  assert.doesNotMatch(JSON.stringify(parts), /Private chore/);

  const bare = await crew('report_parts', { work_order_id: job.id, sections: [{ kind: 'checklist', checklist_id: list.id, with_photos: false }] });
  assert.deepEqual(bare.photos, {}, 'photos that will not be shown are not collected');
});

test('each saved PDF is its own version, and a number is never used twice', async () => {
  const { db, crew, manager, make, keep, later } = await world();
  const report = await make();
  const operation_id = op();
  const first = await keep(crew, report.id, { operation_id });
  assert.deepEqual([first.version, first.pages, first.removable], [1, 3, true]);
  assert.equal((await keep(crew, report.id, { operation_id })).id, first.id, 'saving the same PDF again changes nothing');
  assert.deepEqual((await Promise.all([keep(crew, report.id), keep(manager, report.id)])).map(({ version }) => version).sort(), [2, 3]);
  const open = async () => (await crew('report_open', { report_id: report.id })).files.map(({ version, removable }) => [version, removable]);
  assert.deepEqual((await open()).map(([version]) => version), [3, 2, 1]);

  const newest = db.PhotoReportFile.rows.find((row) => row.version === 3);
  await manager('report_file_delete', { file_id: newest.id });
  assert.equal((await crew('reports')).reports[0].last_file.version, 2);
  assert.equal((await keep(crew, report.id)).version, 4);
  const { url } = await crew('report_file_open', { file_id: first.id });
  assert.equal(url, `https://files.test/pdf-${operation_id}`);
  await Promise.all(later);
  assert.equal(db.MediaTransfer.rows.length, 0, 'no second copy unless the rules ask for one');
});

test('only a finished PDF of its own is accepted', async () => {
  const { db, crew, make, keep } = await world();
  const report = await make();
  await refused(keep(crew, report.id, { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }), 415);
  await refused(crew('report_file_begin', { report_id: report.id, operation_id: op(), size: 51 * 1024 * 1024, checksum: 'a'.repeat(64) }), 413);
  const begun = await crew('report_file_begin', { report_id: report.id, operation_id: op(), size: PDF.length, checksum: 'a'.repeat(64) });
  // The made-up database's clock is weeks behind, which would make this look abandoned.
  db.PhotoReportFile.rows.find((row) => row.id === begun.file_id).created_date = new Date().toISOString();
  await refused(crew('report_file_finish', { file_id: begun.file_id, part: { method: 'app', key: 'never-arrived' } }), 409);
  stored.set('cut-short', PDF.slice(0, 100));
  await refused(crew('report_file_finish', { file_id: begun.file_id, part: { method: 'app', key: 'cut-short' } }), 409);
  await keep(crew, report.id, { key: 'renamed-by-storage' });
  await refused(crew('report_file_finish', { file_id: begun.file_id, part: { method: 'app', key: 'renamed-by-storage' } }), 409);
  assert.deepEqual((await crew('report_open', { report_id: report.id })).files.map(({ version }) => version), [1], 'unfinished ones are not listed');
  assert.equal(db.PhotoReport.rows[0].made, 1);
});

test('people delete their own, managers any, and the PDFs go with the report', async () => {
  const { db, crew, mate, manager, make, keep } = await world();
  const report = await make();
  const pdf = await keep(crew, report.id);
  await refused(mate('report_file_delete', { file_id: pdf.id }), 403);
  await refused(mate('report_delete', { report_id: report.id }), 403);
  assert.equal((await mate('report_open', { report_id: report.id })).can.remove, false);
  await manager('report_delete', { report_id: report.id });
  assert.deepEqual([db.PhotoReport.rows.length, db.PhotoReportFile.rows.length], [0, 0]);
});

test('another company can neither see nor change any of it', async () => {
  const { job, crew, stranger, make, keep } = await world();
  const report = await make();
  const pdf = await keep(crew, report.id);
  assert.deepEqual((await stranger('reports')).reports, []);
  assert.deepEqual((await stranger('reports', { work_order_id: job.id })).reports, []);
  for (const [action, body] of [
    ['report_open', { report_id: report.id }], ['report_open', { work_order_id: job.id }], ['report_parts', { work_order_id: job.id, sections: [] }],
    ['report_save', { report_id: report.id, revision: 1, title: 'Mine' }], ['report_save', { operation_id: op(), work_order_id: job.id, title: 'Mine' }], ['report_delete', { report_id: report.id }],
    ['report_file_begin', { report_id: report.id, operation_id: op(), size: 10, checksum: 'a'.repeat(64) }], ['report_file_open', { file_id: pdf.id }], ['report_file_finish', { file_id: pdf.id }], ['report_file_delete', { file_id: pdf.id }],
  ]) await refused(stranger(action, body), 404);
});

test('PDFs follow the storage rules, and the photo rules until they have their own', () => {
  const rule = (scope, category, provider, copy_to = '', scope_id = '') => ({ scope, scope_id, category, provider, copy_to });
  const route = (...rules) => { const { provider, copy_to } = server.resolveStorageRoute(rules, { work_order_id: 'job1', category: 'report' }); return [provider, copy_to]; };
  assert.deepEqual(route(), ['app', '']);
  assert.deepEqual(route(rule('company', 'photo_original', 'google_drive', 'shop_server')), ['google_drive', 'shop_server']);
  assert.deepEqual(route(rule('company', 'photo_original', 'google_drive'), rule('company', 'report', 'app')), ['app', '']);
  assert.deepEqual(route(rule('company', 'report', 'app'), rule('job', '*', 'google_drive', '', 'job1')), ['google_drive', '']);
  assert.deepEqual(route(rule('company', 'report', 'app'), rule('job', 'photo_original', 'google_drive', '', 'job1')), ['app', ''], 'an exception for photos is not one for reports');

  // The settings screen has to agree, and keep reports following the photos.
  const moved = setCompanyRoute([], 'photo_original', { provider: 'google_drive' });
  assert.deepEqual([companyRoute(moved, 'report').provider, moved.some((one) => one.category === 'report')], ['google_drive', false]);
  const apart = setCompanyRoute(setCompanyRoute(moved, 'report', { provider: 'app' }), 'photo_original', { copy_to: 'shop_server' });
  assert.deepEqual([companyRoute(apart, 'report'), companyRoute(apart, 'photo_original')], [{ provider: 'app', copy_to: '' }, { provider: 'google_drive', copy_to: 'shop_server' }]);
  assert.deepEqual(route(...apart), ['app', '']);
  const values = server.namingValues({ company: 'Shop', job: { client_name: 'Riverside Dental', est_inv_at: '4051' }, asset: server.reportAsFile({ title: 'Completion: north/south', made_day: '2026-12-23' }), category: 'report' });
  assert.equal(server.renderFolder(server.DEFAULT_FOLDER_TEMPLATE, values), 'Customers/Riverside Dental/4051/Reports');
  assert.match(server.renderFileName(server.REPORT_FILE_TEMPLATE, values, 'abcd1234', 'pdf'), /^2026-12-23 Completion.*north.*south abcd1234\.pdf$/);
});

test('a second copy of a PDF waits for the shop server like one of a photo', async () => {
  const { db, crew, manager, make, keep, later } = await world();
  await db.MediaSettings.create({ company_id: 'company_home', revision: 1, storage: { rules: [{ scope: 'company', category: '*', provider: 'app', copy_to: 'shop_server' }], server_root_key: 'jobs' } });
  // Settings are remembered for a minute. Checking storage health reads them again.
  await manager('storage_health');
  const report = await make();
  const pdf = await keep(crew, report.id);
  await Promise.all(later);
  assert.deepEqual(db.MediaTransfer.rows.map(({ kind, media_id, status, provider }) => [kind, media_id, status, provider]), [['report', pdf.id, 'queued', 'shop_server']]);
  assert.match(db.MediaTransfer.rows[0].target_name, /^2026-12-23 Completion report .*\.pdf$/);
  assert.equal(db.MediaTransfer.rows[0].folder.split('/').at(-1), 'Reports');
  assert.deepEqual((await manager('storage_health')).stored, [{ kind: 'report', count: 1, bytes: 0 }]);
  await crew('report_file_delete', { file_id: pdf.id });
  assert.equal(db.MediaTransfer.rows.length, 0, 'a copy that has not started is called off');
});