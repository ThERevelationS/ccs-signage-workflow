// Second copies. A copy is queued after the original is safely stored, runs on
// its own, and can fail or be retried without touching the original.
import { loadJobs, MediaContext } from './mediaContext.ts';
import { linkParts } from './mediaLinks.ts';
import { mediaError, reportAsFile } from './mediaModel.ts';
import { driveRootId, loadMediaSettings, placeFile } from './mediaSettings.ts';
import { copyIntoDrive, readDriveFile } from './mediaStorageDrive.ts';
import { queueServerCopy, serverCopyState, serverOnline } from './mediaStorageServer.ts';

const LEASE_MS = 6 * 60_000;
const MAX_ATTEMPTS = 8;
const SERVER_OFFLINE = 'Waiting for the shop server to come back online.';

export async function queueCopy(ctx: MediaContext, settings: any, job: any, asset: any, provider: string) {
  const { folder, name } = await placeFile(ctx, settings, { job, asset, provider });
  return ctx.db.MediaTransfer.create({
    company_id: ctx.companyId, kind: asset.kind === 'report' ? 'report' : 'media', media_id: asset.id, work_order_id: asset.work_order_id, file_name: asset.file_name,
    size_bytes: asset.size_bytes, provider, status: 'queued', folder, target_name: name, attempts: 0,
  });
}

const finish = (ctx: MediaContext, transfer: any, patch: any) =>
  ctx.db.MediaTransfer.update(transfer.id, { lease_until: new Date(0).toISOString(), ...patch });

async function startCopy(ctx: MediaContext, transfer: any) {
  const isReport = transfer.kind === 'report';
  const row = await ctx.db[isReport ? 'PhotoReportFile' : 'MediaAsset'].get(transfer.media_id);
  if (row?.company_id !== ctx.companyId) throw mediaError('The original no longer exists.', 404);
  const asset = isReport ? reportAsFile(row) : row;
  const link = (await linkParts(ctx, [asset], isReport ? 'report' : 'original'))[asset.id];
  if (!link) throw mediaError('The original could not be opened for copying.', 502);
  const settings = await loadMediaSettings(ctx);

  if (transfer.provider === 'google_drive') {
    const file = { rootId: await driveRootId(ctx, settings), folder: transfer.folder, name: transfer.target_name, mime: asset.mime_type, size: asset.size_bytes };
    // A copy that finished but was never recorded is found again by its id.
    const earlier = transfer.provider_key ? await readDriveFile(ctx.base44, transfer.provider_key) : null;
    const fileId = earlier ? earlier.id : await copyIntoDrive(ctx.base44, link.url, file);
    const stored = earlier || await readDriveFile(ctx.base44, fileId);
    if (stored?.checksum !== asset.checksum) throw mediaError('The Google Drive copy does not match the original.', 502);
    await finish(ctx, transfer, { status: 'verified', provider_key: fileId, verified_at: new Date().toISOString(), last_error: '' });
    return;
  }
  const command_id = await queueServerCopy(ctx.base44, ctx.sessionToken, {
    rootKey: settings.storage.server_root_key, folder: transfer.folder, name: transfer.target_name, url: link.url,
    checksum: asset.checksum, size: asset.size_bytes, customerId: asset.customer_id, requestKey: `${transfer.id}-${transfer.attempts}`,
  });
  await finish(ctx, transfer, { status: 'copying', command_id, last_error: '' });
}

// Claims the copy first, so two people opening the app never copy it twice.
export async function runTransfer(ctx: MediaContext, transfer: any) {
  if (transfer.status === 'copying' && transfer.command_id) {
    const state = await serverCopyState(ctx.db, transfer.command_id);
    if (state.status === 'verified') await finish(ctx, transfer, { status: 'verified', provider_key: state.path, verified_at: new Date().toISOString(), last_error: '' });
    if (state.status === 'failed') await finish(ctx, transfer, { status: 'failed', last_error: state.error, command_id: '' });
    return;
  }
  if (Date.parse(transfer.lease_until || '') > Date.now()) return;
  if (transfer.provider === 'shop_server' && !(await serverOnline(ctx.db))) {
    if (transfer.last_error !== SERVER_OFFLINE) await finish(ctx, transfer, { status: 'queued', last_error: SERVER_OFFLINE });
    return;
  }
  const claim = await ctx.db.MediaTransfer.updateMany(
    { id: transfer.id, updated_date: transfer.updated_date },
    { $set: { status: 'copying', command_id: '', lease_until: new Date(Date.now() + LEASE_MS).toISOString() }, $inc: { attempts: 1 } },
  );
  if (claim?.updated !== 1) return;
  await startCopy(ctx, { ...transfer, attempts: (transfer.attempts || 0) + 1 }).catch((error: any) =>
    finish(ctx, transfer, { status: 'failed', last_error: String(error?.message || 'The copy failed.').slice(0, 400) }));
}

// Runs alongside normal uploads, so a copy that waited for the shop server to
// come back online is picked up without anyone asking.
export async function advanceTransfers(ctx: MediaContext, limit = 3) {
  const open = await ctx.db.MediaTransfer.filter(
    { company_id: ctx.companyId, status: { $in: ['queued', 'copying', 'failed'] }, attempts: { $lt: MAX_ATTEMPTS } }, 'updated_date', limit,
  );
  for (const transfer of open || []) await runTransfer(ctx, transfer);
}

export async function listTransfers(ctx: MediaContext, body: any) {
  if (!ctx.can.manage_storage) throw mediaError('Only company administrators can see storage copies.', 403);
  const status = ['queued', 'copying', 'verified', 'failed'].includes(body?.status) ? body.status : { $in: ['queued', 'copying', 'failed'] };
  const page = await ctx.db.MediaTransfer.filter({ company_id: ctx.companyId, status }, { sort: '-updated_date', limit: 50, cursor: body?.cursor || null });
  const jobs = await loadJobs(ctx, page.items.map((item: any) => item.work_order_id));
  return {
    items: page.items.map((item: any) => ({
      id: item.id, media_id: item.media_id, file_name: item.file_name, size_bytes: item.size_bytes, provider: item.provider, status: item.status,
      folder: item.folder, target_name: item.target_name, attempts: item.attempts, last_error: item.last_error, updated_date: item.updated_date,
      client_name: jobs.get(item.work_order_id)?.client_name || '',
    })),
    next_cursor: page.next_cursor,
    has_more: page.has_more,
  };
}

export async function retryTransfers(ctx: MediaContext, body: any) {
  if (!ctx.can.manage_storage) throw mediaError('Only company administrators can retry storage copies.', 403);
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).slice(0, 10);
  const rows = await ctx.db.MediaTransfer.filter({ id: { $in: ids }, company_id: ctx.companyId }, '-updated_date', ids.length || 1);
  for (const transfer of rows || []) await runTransfer(ctx, transfer);
  const fresh = await ctx.db.MediaTransfer.filter({ id: { $in: ids }, company_id: ctx.companyId }, '-updated_date', ids.length || 1);
  return { items: (fresh || []).map(({ id, status, last_error, attempts }: any) => ({ id, status, last_error, attempts })) };
}