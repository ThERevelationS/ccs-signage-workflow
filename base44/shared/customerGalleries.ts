// Galleries staff put together for a customer. A customer only ever gets an
// approved one, so any change takes it back to draft until it's approved again.
import { isOperation } from './checklists.ts';
import { keepFirst } from './checklistTasks.ts';
import { idsOf, me, readJobs } from './jobTasks.ts';
import { auditMedia, MediaContext } from './mediaContext.ts';
import { describeJob, mediaError } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { readAll, unique } from './readAll.ts';

const MOST = 100;
const line = (value: unknown, most: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const FACTS = ['id', 'work_order_id', 'customer_id', 'estimate_id', 'client_name', 'title', 'message', 'media_ids', 'status', 'version', 'saved_by_name', 'saved_at', 'approved_by_name', 'approved_at'];
const brief = (row: any) => Object.fromEntries(FACTS.map((field) => [field, row[field] ?? '']));

async function requireGallery(ctx: MediaContext, asked: unknown) {
  const [id] = idsOf([asked]);
  const [row] = id ? await ctx.db.CustomerGallery.filter({ id, company_id: ctx.companyId }, 'created_date', 1) : [];
  if (!row) throw mediaError('That gallery no longer exists.', 404);
  return row;
}

async function customerJob(ctx: MediaContext, asked: unknown) {
  const [id] = idsOf([asked]);
  const job = id && (await readJobs(ctx, [id])).get(id);
  if (!job) throw mediaError('That job could not be found.', 404);
  if (!job.customer_id) throw mediaError('This job is not linked to a customer yet. Link it on the job first, so the right person sees the photos.', 422);
  return job;
}

const estimatesOf = (ctx: MediaContext, job: any) => readAll(ctx.db.AllInOneEstimate, { customer_id: job.customer_id }, ['id', 'estimate_number', 'project_name', 'work_order_id', 'deleted']);

// Customers get the small copy of a photo without markup, so one without it
// can't be shared: its original may carry details like where it was taken.
const sharable = (asset: any) => asset.kind === 'photo' && asset.objects?.preview?.status === 'stored';
const readPhotos = (ctx: MediaContext, jobId: string, ids: string[]) =>
  (ids.length ? readAll(ctx.db.MediaAsset, { id: { $in: ids }, company_id: ctx.companyId, work_order_id: jobId, status: 'ready' }) : Promise.resolve([] as any[]));

export async function listGalleries(ctx: MediaContext, body: any) {
  const [jobId] = idsOf([body?.work_order_id]);
  const rows = await ctx.db.CustomerGallery.filter({ company_id: ctx.companyId, ...(jobId ? { work_order_id: jobId } : {}) }, '-saved_at', 200);
  const covers = unique(rows.map((row: any) => row.media_ids?.[0]).filter(Boolean)) as string[];
  const assets = covers.length ? await readAll(ctx.db.MediaAsset, { id: { $in: covers }, company_id: ctx.companyId, status: 'ready' }) : [];
  return { galleries: rows.map(brief), covers: Object.fromEntries((await publicWithTiles(ctx, assets)).map((asset: any) => [asset.id, asset])) };
}

async function galleryState(ctx: MediaContext, row: any, job: any) {
  const [assets, estimates] = await Promise.all([readPhotos(ctx, job.id, row.media_ids || []), estimatesOf(ctx, job)]);
  const shown = new Map((await publicWithTiles(ctx, assets.filter(sharable))).map((asset: any) => [asset.id, asset]));
  return {
    gallery: brief(row),
    photos: (row.media_ids || []).map((id: string) => shown.get(id)).filter(Boolean),
    job: { id: job.id, customer_id: job.customer_id, ...describeJob(job) },
    estimates: estimates.filter((estimate) => !estimate.deleted).map((estimate) => ({ id: estimate.id, number: String(estimate.estimate_number || ''), name: String(estimate.project_name || ''), on_job: estimate.work_order_id === job.id })),
    can: { approve: ctx.can.manage_templates },
  };
}

// An existing gallery, or what is needed to start one for a job.
export async function openGallery(ctx: MediaContext, body: any) {
  if (body?.gallery_id) {
    const row = await requireGallery(ctx, body.gallery_id);
    return galleryState(ctx, row, await customerJob(ctx, row.work_order_id));
  }
  const job = await customerJob(ctx, body?.work_order_id);
  return galleryState(ctx, { media_ids: idsOf(body?.ids, MOST) }, job);
}

export async function saveGallery(ctx: MediaContext, body: any) {
  const known = body?.gallery_id ? await requireGallery(ctx, body.gallery_id) : null;
  const job = await customerJob(ctx, known ? known.work_order_id : body?.work_order_id);
  const title = line(body?.title, 120);
  if (!title) throw mediaError('Give the gallery a title.');
  const ids = idsOf(body?.media_ids, MOST);
  const [assets, estimates] = await Promise.all([readPhotos(ctx, job.id, ids), body?.estimate_id ? estimatesOf(ctx, job) : []]);
  const usable = new Set(assets.filter(sharable).map((asset) => asset.id));
  const estimate_id = estimates.some((estimate) => estimate.id === body?.estimate_id && !estimate.deleted) ? String(body.estimate_id) : '';
  if (body?.estimate_id && !estimate_id) throw mediaError('That estimate belongs to a different customer.', 422);
  const values = {
    customer_id: job.customer_id, estimate_id, client_name: describeJob(job).client_name, title, message: String(body?.message ?? '').trim().slice(0, 1000), media_ids: ids.filter((id) => usable.has(id)),
    status: 'draft', saved_by_name: me(ctx).name, saved_at: new Date().toISOString(),
  };
  if (known) {
    const saved = await ctx.db.CustomerGallery.updateMany({ id: known.id, company_id: ctx.companyId, version: Number(body?.version) || 0 }, { $set: { ...values, version: known.version + 1 }, $unset: { approved_by_name: '', approved_by_email: '', approved_at: '' } });
    if (saved?.updated !== 1) throw mediaError(`${known.saved_by_name || 'Someone'} changed this gallery while you were working on it. Open it again.`, 409);
    await auditMedia(ctx, 'gallery_saved', `${title} for ${values.client_name}${known.status === 'approved' ? ' (no longer shared until approved)' : ''}`);
    return galleryState(ctx, await requireGallery(ctx, known.id), job);
  }
  const operation_id = String(body?.operation_id || '');
  if (!isOperation(operation_id)) throw mediaError('This request is missing its id. Reload the page and try again.');
  const mine = { company_id: ctx.companyId, operation_id };
  if (!(await ctx.db.CustomerGallery.filter(mine, 'created_date', 1)).length) {
    await ctx.db.CustomerGallery.create({ ...mine, work_order_id: job.id, ...values, version: 1 });
    await auditMedia(ctx, 'gallery_added', `${title} for ${values.client_name}`);
  }
  const row = (await keepFirst(ctx.db.CustomerGallery, mine, (one) => one.operation_id)).get(operation_id);
  return galleryState(ctx, row, job);
}

// Approval counts for exactly the version that was on screen.
export async function approveGallery(ctx: MediaContext, body: any) {
  if (!ctx.can.manage_templates) throw mediaError('Only a manager can approve a gallery for the customer.', 403);
  const row = await requireGallery(ctx, body?.gallery_id);
  const job = await customerJob(ctx, row.work_order_id);
  if (job.customer_id !== row.customer_id) throw mediaError('This job now belongs to another customer. Save the gallery again and check it.', 409);
  if (!(await readPhotos(ctx, job.id, row.media_ids || [])).some(sharable)) throw mediaError('Add at least one photo first.', 422);
  const { email, name } = me(ctx);
  const saved = await ctx.db.CustomerGallery.updateMany({ id: row.id, company_id: ctx.companyId, version: Number(body?.version) || 0 }, { $set: { status: 'approved', approved_by_email: email, approved_by_name: name, approved_at: new Date().toISOString() } });
  if (saved?.updated !== 1) throw mediaError('This gallery was changed since you opened it. Open it again and check it.', 409);
  await auditMedia(ctx, 'gallery_approved', `${row.title} for ${row.client_name}, ${row.media_ids.length} photos`);
  return galleryState(ctx, await requireGallery(ctx, row.id), job);
}

export async function hideGallery(ctx: MediaContext, body: any) {
  const row = await requireGallery(ctx, body?.gallery_id);
  await ctx.db.CustomerGallery.updateMany({ id: row.id, company_id: ctx.companyId }, { $set: { status: 'draft' }, $unset: { approved_by_name: '', approved_by_email: '', approved_at: '' } });
  await auditMedia(ctx, 'gallery_hidden', `${row.title} for ${row.client_name}`);
  return galleryState(ctx, await requireGallery(ctx, row.id), await customerJob(ctx, row.work_order_id));
}

export async function deleteGallery(ctx: MediaContext, body: any) {
  const row = await requireGallery(ctx, body?.gallery_id);
  if (row.status === 'approved' && !ctx.can.manage_templates) throw mediaError('Only a manager can delete a gallery the customer can see.', 403);
  await ctx.db.CustomerGallery.delete(row.id);
  await auditMedia(ctx, 'gallery_deleted', `${row.title} for ${row.client_name}`);
  return { deleted: row.id };
}