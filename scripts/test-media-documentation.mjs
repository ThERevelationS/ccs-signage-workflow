// Timeline, evidence filters, saved filters, nearby jobs and customer galleries,
// run on the real server code against an in-memory database.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { makeDb } from './media-memory-db.mjs';

process.env.SESSION_SIGNING_SECRET = 'test';
globalThis.Deno = { env: { get: (name) => process.env[name] } };
const { outputFiles } = await build({
  stdin: { resolveDir: path.resolve('base44/shared'), contents: ['mediaActions', 'mediaContext', 'portalGalleries'].map((name) => `export * from './${name}.ts';`).join('\n') },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'documentation-')), 'server.mjs');
await writeFile(file, outputFiles[0].text);
const server = await import(pathToFileURL(file).href);

let run = 0;
const op = () => `operation-${String((run += 1)).padStart(8, '0')}`;
const refused = (promise, status) => assert.rejects(promise, (error) => { assert.equal(error.status, status, error.message); return true; });

async function world() {
  const { entities: db } = makeDb();
  const base44 = { asServiceRole: { entities: db, integrations: { Core: { CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: `https://files.test/${file_uri}` }) } } } };
  for (const [id, name, is_default] of [['company_home', 'Shop', true], ['company_other', 'Other', false]]) await db.Company.create({ id, name, is_default, status: 'active' });
  const as = async (email, role, company_id = 'company_home') => {
    const ctx = await server.createMediaContext(base44, { email, full_name: email.split('@')[0], role: 'user', company_role: role, company_id, company_name: 'Shop' });
    return (action, body = {}) => server.runMediaAction(ctx, { action, ...body });
  };
  const job = await db.WorkOrder.create({ client_name: 'Riverside Dental', title: 'Channel letters', customer_id: 'customer_one', current_stage: 'installation', notes: [], work_notes: [{ id: 1, type: 'other', text: 'Private: slow payer', timestamp: '2026-12-02T10:00:00Z' }] });
  let shots = 0;
  const shoot = (more = {}) => db.MediaAsset.create({
    company_id: 'company_home', work_order_id: job.id, kind: 'photo', status: 'ready', file_name: `IMG_${(shots += 1)}.jpg`, tags: [], captured_at: `2026-12-0${shots}T12:00:00Z`, captured_day: `2026-12-0${shots}`, stage: 'installation', uploaded_by_name: 'sam', uploaded_by_email: 'sam@shop.test', description: 'secret words',
    objects: { original: { provider: 'app', key: `full${shots}`, status: 'stored' }, preview: { provider: 'app', key: `small${shots}`, status: 'stored' }, thumb: { provider: 'app', key: `tiny${shots}`, status: 'stored' } }, ...more,
  });
  const portal = { base44, appUrl: 'https://app.test' };
  return { db, job, shoot, portal, manager: await as('pat@shop.test', 'manager'), crew: await as('sam@shop.test', 'member'), stranger: await as('eve@other.test', 'owner', 'company_other') };
}

test('a customer sees only approved galleries of their own', async () => {
  const { db, job, shoot, portal, manager, crew, stranger } = await world();
  const [one, two] = [await shoot({ annotated: true, objects: { preview: { provider: 'app', key: 'plain', status: 'stored' }, edited_preview: { provider: 'app', key: 'marked', status: 'stored' } } }), await shoot()];
  const elsewhere = await db.MediaAsset.create({ ...(await shoot()), id: 'asset_elsewhere', work_order_id: 'another_job' });
  const made = await crew('gallery_save', { operation_id: op(), work_order_id: job.id, title: 'Finished', media_ids: [one.id, two.id, elsewhere.id] });
  assert.deepEqual(made.gallery.media_ids, [one.id, two.id], 'photos of other jobs are left out');
  const seen = (who = 'customer_one') => server.portalGalleries(portal, who);
  assert.deepEqual(await seen(), []);
  const ask = { gallery_id: made.gallery.id, version: 1 };
  await refused(crew('gallery_approve', ask), 403);
  await refused(stranger('gallery_open', ask), 404);
  await refused(manager('gallery_approve', { ...ask, version: 9 }), 409);
  await manager('gallery_approve', ask);
  assert.equal((await seen()).length, 1);
  assert.deepEqual(await seen('customer_two'), []);
  assert.deepEqual(await seen(''), []);
  assert.equal(await server.portalGallery(portal, 'customer_two', made.gallery.id), null);
  const open = await server.portalGallery(portal, 'customer_one', made.gallery.id);
  assert.deepEqual(Object.keys(open.photos[0]).sort(), ['day', 'id', 'url']);
  assert.match(open.photos[0].url, /plain$/, 'never the marked-up copy');
  assert.doesNotMatch(JSON.stringify(open), /secret|sam|IMG_|full/);

  await db.MediaAsset.update(two.id, { status: 'deleted' });
  assert.equal((await server.portalGallery(portal, 'customer_one', made.gallery.id)).photos.length, 1);
  await crew('gallery_save', { ...ask, title: 'Changed', media_ids: [one.id] });
  assert.deepEqual(await seen(), [], 'a change needs a new approval');
  await manager('gallery_approve', { ...ask, version: 2 });
  await db.WorkOrder.update(job.id, { customer_id: 'customer_two' });
  assert.deepEqual([await seen(), await seen('customer_two')], [[], []], 'a job that changed hands shows nobody the old gallery');
});

test('a gallery needs a customer, and an estimate of that customer', async () => {
  const { db, job, crew } = await world();
  await db.AllInOneEstimate.create({ id: 'estimate_theirs', customer_id: 'customer_two', project_name: 'X' });
  await db.AllInOneEstimate.create({ id: 'estimate_mine', customer_id: 'customer_one', project_name: 'Y', estimate_number: 'E-1' });
  assert.deepEqual((await crew('gallery_open', { work_order_id: job.id })).estimates.map(({ id }) => id), ['estimate_mine']);
  await refused(crew('gallery_save', { operation_id: op(), work_order_id: job.id, title: 'T', media_ids: [], estimate_id: 'estimate_theirs' }), 422);
  await db.WorkOrder.update(job.id, { customer_id: '' });
  await refused(crew('gallery_open', { work_order_id: job.id }), 422);
});

test('the timeline puts everything in order and filters it', async () => {
  const { db, job, shoot, crew, stranger } = await world();
  await shoot();
  await db.ActivityLog.create({ work_order_id: job.id, action_type: 'stage_changed', previous_value: 'design', new_value: 'installation', performed_by_name: 'pat', created_date: '2026-12-03T09:00:00.123000' });
  await db.JobChecklist.create({ company_id: 'company_home', work_order_id: job.id, name: 'Survey', added_at: '2026-12-04T09:00:00Z', added_by_name: 'pat', definition: { sections: [{ id: 'main', items: [{ id: 'lit1', kind: 'yes_no', title: 'Lit?' }] }], rules: [] }, answers: { lit1: { value: 'yes', by_name: 'sam', at: '2026-12-05T09:00:00Z' } } });
  const all = await crew('timeline', { work_order_id: job.id });
  assert.deepEqual(all.entries.map(({ kind }) => kind), ['checklist', 'checklist', 'task', 'note', 'photo']);
  assert.deepEqual([all.entries[0].title, all.entries[0].text], ['Lit?', 'Yes']);
  assert.equal(all.entries[3].stage, 'design', 'a note from before the move belongs to the earlier department');
  assert.deepEqual((await crew('timeline', { work_order_id: job.id, people: ['sam'] })).entries.map(({ kind }) => kind), ['checklist', 'photo']);
  assert.deepEqual((await crew('timeline', { work_order_id: job.id, stages: ['design'] })).entries.map(({ kind }) => kind), ['note']);
  await refused(stranger('timeline', { work_order_id: job.id }), 404);
});

test('photos are found by what they prove', async () => {
  const { db, job, shoot, crew } = await world();
  const [before, answer, loose] = [await shoot(), await shoot(), await shoot()];
  await db.MediaTaskLink.create({ company_id: 'company_home', media_id: before.id, work_order_id: job.id, task_id: 'task_one', role: 'before' });
  await db.MediaChecklistLink.create({ company_id: 'company_home', media_id: answer.id, work_order_id: job.id, checklist_id: 'c', item_id: 'i' });
  const find = async (...evidence) => (await crew('list', { filters: { evidence } })).items.map(({ id }) => id);
  assert.deepEqual(await find('before'), [before.id]);
  assert.deepEqual(await find('done'), []);
  assert.deepEqual(await find('checklist'), [answer.id]);
  assert.deepEqual(await find('none'), [loose.id]);
  assert.deepEqual(await find('none', 'before'), [loose.id, before.id]);
});

test('saved filters are personal, and saving again replaces', async () => {
  const { crew, manager } = await world();
  await crew('view_save', { name: 'Missing install', address: 'view=evidence&show=waiting&stages=installation&token=abc' });
  const { views } = await crew('view_save', { name: 'missing install', address: 'view=evidence&show=waiting' });
  assert.deepEqual(views.map(({ name, address }) => [name, address]), [['missing install', 'view=evidence&show=waiting']]);
  assert.deepEqual((await manager('views')).views, []);
  await manager('view_delete', { view_id: views[0].id });
  assert.equal((await crew('views')).views.length, 1, 'nobody deletes someone else\'s');
  await refused(crew('view_save', { name: 'Empty', address: 'view=evidence' }), 400);
});

test('jobs are suggested by where their earlier photos were taken', async () => {
  const { job, shoot, crew, stranger } = await world();
  await shoot({ gps_lat: 39.1, gps_lng: -84.5 });
  assert.deepEqual((await crew('nearby_jobs', { lat: 39.1005, lng: -84.5 })).jobs.map(({ id, away_m }) => [id, away_m]), [[job.id, 56]]);
  assert.deepEqual((await crew('nearby_jobs', { lat: 39.2, lng: -84.5 })).jobs, []);
  assert.deepEqual((await stranger('nearby_jobs', { lat: 39.1, lng: -84.5 })).jobs, []);
  await refused(crew('nearby_jobs', { lat: null, lng: null }), 400);
});